import { describe, expect, it } from 'vitest';
import { evaluateHand, handTypeLabel } from '../server/engine/hand';
import {
  addBot,
  applyAction,
  botAction,
  buildState,
  createRoom,
  findPlayer,
  findRoom,
  getResult,
  joinRoom,
  leaveRoom,
  nextRound,
  removePlayer,
  setConfig,
  startGame,
} from '../server/rooms';

function add(roomId: string, name: string) {
  const r = joinRoom(roomId, name);
  if ('error' in r) throw new Error(r.error);
  return r.player;
}

describe('退出房间', () => {
  it('房主退出后由剩下的人接任房主', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    add(room.id, 'C');

    expect(leaveRoom(room, host.id).ok).toBe(true);
    expect(room.hostId).toBe(b.id);
    expect(findPlayer(room, host.id)).toBeUndefined();
    expect(buildState(room, b.id, 'leave').canStart).toBe(true);
  });

  it('对局中退出：说话的人换成下家，已过的人退出退回过牌数', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    const d = add(room.id, 'D');
    startGame(room, host.id);
    expect(room.currentPlayerId).toBe(b.id);

    applyAction(room, b.id, 'pass'); // 过牌数 1，轮到 C
    expect(leaveRoom(room, b.id)).toEqual({ ok: true, roomGone: false, ended: false });
    expect(room.passStreak).toBe(0);
    expect(room.currentPlayerId).toBe(c.id);

    applyAction(room, c.id, 'pass'); // 过牌数 1，轮到 D
    expect(leaveRoom(room, d.id).ok).toBe(true);
    expect(room.currentPlayerId).toBe(host.id);
    expect(room.passStreak).toBe(1);
  });

  it('最后一人退出后房间销毁', () => {
    const { room, player } = createRoom('独狼');
    expect(leaveRoom(room, player.id)).toEqual({ ok: true, roomGone: true, ended: false });
    expect(findRoom(room.id)).toBeUndefined();
  });
});

describe('机器人', () => {
  it('建房后由房主逐个加入，机器人占座、会轮到过牌、结算计入', () => {
    const { room, player: host } = createRoom('A');
    const human = add(room.id, 'B');
    expect(addBot(room, human.id).ok).toBe(false); // 只有房主能加

    expect(addBot(room, host.id).ok).toBe(true);
    expect(addBot(room, host.id).ok).toBe(true);
    expect(room.players).toHaveLength(4);
    expect(room.players.filter((p) => p.isBot)).toHaveLength(2);
    expect(buildState(room, host.id, 'joined').canStart).toBe(true);

    expect(startGame(room, host.id).ok).toBe(true);
    expect(addBot(room, host.id).ok).toBe(false); // 开局后不能再加
    expect(room.currentPlayerId).toBe(human.id);
    expect(applyAction(room, human.id, 'pass').ok).toBe(true);
    const bot = room.players.find((p) => p.isBot)!;
    expect(room.currentPlayerId).toBe(bot.id);
    expect(applyAction(room, bot.id, 'pass')).toEqual({ ok: true, ended: false });
    expect(getResult(room).rows).toHaveLength(4);
  });

  it('房主转给真人，最后一个真人离开后房间销毁', () => {
    const { room, player: host } = createRoom('A');
    addBot(room, host.id);
    addBot(room, host.id);
    const human = add(room.id, 'B');
    expect(leaveRoom(room, host.id).ok).toBe(true);
    expect(room.hostId).toBe(human.id);
    expect(leaveRoom(room, human.id)).toEqual({ ok: true, roomGone: true, ended: false });
    expect(findRoom(room.id)).toBeUndefined();
  });
});

describe('中途加入观战', () => {
  it('本局已开始加入观战，下局发牌正常入座', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);

    const r = joinRoom(room.id, 'C');
    if ('error' in r) throw new Error(r.error);
    const late = r.player;
    const state = buildState(room, late.id, 'joined');
    expect(state.spectating).toBe(true);
    expect(state.myHand).toBeNull();
    expect(state.players.find((p) => p.id === late.id)?.spectating).toBe(true);
    expect(getResult(room).rows.map((row) => row.playerId)).not.toContain(late.id);

    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass'); // 2 名在场玩家全过 → 开牌
    expect(room.phase).toBe('result');
    expect(buildState(room, late.id, 'pass').spectating).toBe(true);

    expect(nextRound(room, host.id).ok).toBe(true);
    const next = buildState(room, late.id, 'next');
    expect(next.spectating).toBe(false);
    expect(next.myHand).not.toBeNull();
    expect(getResult(room).rows.map((row) => row.playerId)).toContain(late.id);
  });

  it('结算阶段加入也先观战，下局入座', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);
    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass');
    expect(room.phase).toBe('result');

    const r = joinRoom(room.id, 'C');
    if ('error' in r) throw new Error(r.error);
    expect(r.player.spectating).toBe(true);
    expect(getResult(room).rows).toHaveLength(2);
    expect(nextRound(room, host.id).ok).toBe(true);
    expect(buildState(room, r.player.id, 'next').spectating).toBe(false);
  });
});

describe('下一局发牌人', () => {
  it('固定由房主发牌，上一轮喝酒的人不能发', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);
    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass');

    expect(room.phase).toBe('result');
    expect(getResult(room).nextDealerId).toBe(host.id);
    expect(nextRound(room, b.id).ok).toBe(false);
    expect(nextRound(room, host.id).ok).toBe(true);
    expect(room.dealerId).toBe(host.id);
    expect(room.phase).toBe('playing');
  });
});

describe('换牌记录', () => {
  it('底牌记录全场可见，手牌记录只发给本人', () => {
    const { room, player: a } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, a.id);

    applyAction(room, b.id, 'swapCommunity');
    applyAction(room, b.id, 'pass');
    applyAction(room, a.id, 'swapHand');
    applyAction(room, a.id, 'swapHandAccept');

    const forA = buildState(room, a.id, 'swapHand').swapLog;
    const forB = buildState(room, b.id, 'swapHand').swapLog;

    expect(forA.map((e) => [e.playerId, e.type])).toEqual([
      [b.id, 'swapCommunity'],
      [a.id, 'swapHand'],
    ]);
    expect(forB.map((e) => [e.playerId, e.type])).toEqual([[b.id, 'swapCommunity']]);
    expect(forA[0].after).toEqual(room.communityCard);
    expect(forA[0].before).not.toEqual(forA[0].after);
    expect(forA[1].after).toEqual(a.holeCard);
  });
});

describe('换手牌两步：抽候选牌 → 收下/放弃', () => {
  it('确认换手只抽候选牌，不换手牌、不罚酒、不记记录、不让步；候选牌只发给本人', () => {
    const { room, player: a } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, a.id);
    const original = b.holeCard;

    expect(applyAction(room, b.id, 'swapHand')).toEqual({ ok: true, ended: false });

    expect(b.holeCard).toEqual(original);
    expect(b.drinks).toBe(0);
    expect(b.swapHandCount).toBe(0);
    expect(room.swapLog).toHaveLength(0);
    expect(room.currentPlayerId).toBe(b.id);
    expect(room.passStreak).toBe(0);
    expect(buildState(room, b.id, 'swapHandOffer').offeredCard).not.toBeNull();
    expect(buildState(room, a.id, 'swapHandOffer').offeredCard).toBeNull();
  });

  it('候选牌未处理时只能收下，不能过、再抽或换底牌', () => {
    const { room, player: a } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, a.id);
    expect(applyAction(room, b.id, 'swapHand').ok).toBe(true);

    expect(applyAction(room, b.id, 'pass').ok).toBe(false);
    expect(applyAction(room, b.id, 'swapHand').ok).toBe(false);
    expect(applyAction(room, b.id, 'swapCommunity').ok).toBe(false);
  });

  it('收下候选牌才真正换牌、罚酒、记记录，且不重置一圈进度', () => {
    const { room, player: a } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    const d = add(room.id, 'D');
    startGame(room, a.id); // 发牌者 A，从 B 开始说话

    applyAction(room, b.id, 'pass');
    applyAction(room, c.id, 'pass');
    // D 换底牌会重置进度，再各自过一轮，回到 B 且已过 2 人
    applyAction(room, d.id, 'swapCommunity');
    applyAction(room, d.id, 'pass');
    applyAction(room, a.id, 'pass');
    expect(room.currentPlayerId).toBe(b.id);
    expect(room.passStreak).toBe(2);

    const original = b.holeCard;
    expect(applyAction(room, b.id, 'swapHand').ok).toBe(true);
    const offer = buildState(room, b.id, 'swapHandOffer').offeredCard!;
    expect(applyAction(room, b.id, 'swapHandAccept')).toEqual({ ok: true, ended: false });

    expect(b.holeCard).toEqual(offer);
    expect(b.holeCard).not.toEqual(original);
    expect(b.drinks).toBe(room.config.base);
    expect(b.swapHandCount).toBe(1);
    expect(room.swapLog).toHaveLength(2);
    expect(room.swapLog[1]).toMatchObject({
      playerId: b.id,
      type: 'swapHand',
      before: original,
      after: offer,
    });
    expect(room.passStreak).toBe(2);
    expect(room.currentPlayerId).toBe(b.id);
    expect(buildState(room, b.id, 'swapHand').offeredCard).toBeNull();

    // 换手牌不重置进度：B 过完只剩 C，C 过完立刻开牌
    expect(applyAction(room, b.id, 'pass')).toEqual({ ok: true, ended: false });
    expect(applyAction(room, c.id, 'pass')).toEqual({ ok: true, ended: true });
  });

  it('没有候选牌时不能直接收下', () => {
    const { room, player: a } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, a.id);
    expect(applyAction(room, b.id, 'swapHandAccept').ok).toBe(false);
  });
});

describe('机器人增删与移出玩家', () => {
  it('减一个只减机器人，减完再加不会重名', () => {
    const { room, player: host } = createRoom('A');
    expect(addBot(room, host.id).ok).toBe(true);
    expect(addBot(room, host.id).ok).toBe(true);
    expect(room.players.map((p) => p.name)).toEqual(['A', 'Bot1', 'Bot2']);

    const res = removePlayer(room, host.id);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.removed.name).toBe('Bot2');
    expect(room.players.map((p) => p.name)).toEqual(['A', 'Bot1']);

    expect(addBot(room, host.id).ok).toBe(true);
    expect(room.players.map((p) => p.name)).toEqual(['A', 'Bot1', 'Bot2']);
    expect(new Set(room.players.map((p) => p.name)).size).toBe(3);
  });

  it('没有机器人时减一个会报错', () => {
    const { room, player: host } = createRoom('A');
    const res = removePlayer(room, host.id);
    expect(res).toMatchObject({ ok: false });
  });

  it('房主可以按 id 移出真人，剩下的人看到的状态里没有他', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');

    const res = removePlayer(room, host.id, b.id);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.removed.id).toBe(b.id);
    expect(findPlayer(room, b.id)).toBeUndefined();
    expect(buildState(room, c.id, 'joined').players.map((p) => p.name)).toEqual(['A', 'C']);
  });

  it('只有房主能移出，且不能移出自己、开局后不能再移', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');

    expect(removePlayer(room, b.id, c.id).ok).toBe(false);
    expect(removePlayer(room, host.id, host.id).ok).toBe(false);
    expect(removePlayer(room, host.id, 'not-exist').ok).toBe(false);

    startGame(room, host.id);
    expect(removePlayer(room, host.id, b.id).ok).toBe(false);
    expect(findPlayer(room, b.id)).toBeDefined();
  });
});

describe('同桌重名', () => {
  it('同名玩家自动追加 ·2 ·3，一桌不会出现两个分不清的名字', () => {
    const { room } = createRoom('阿伟');
    expect(add(room.id, '阿伟').name).toBe('阿伟·2');
    expect(add(room.id, '阿伟').name).toBe('阿伟·3');
    expect(add(room.id, '阿伟·2').name).toBe('阿伟·2·2');
  });
});

describe('房主设置', () => {
  it('可开启倒计时，旧客户端不传时默认关闭', () => {
    const { room, player: host } = createRoom('A', undefined);
    expect(room.config.countdown).toBe(false);
    expect(setConfig(room, host.id, { base: 1, multipliers: [6], countdown: true }).ok).toBe(true);
    expect(buildState(room, host.id, 'created').config.countdown).toBe(true);
    expect(setConfig(room, host.id, { base: 1, multipliers: [6] }).ok).toBe(true);
    expect(room.config.countdown).toBe(false);
  });

  it('换牌罚酒按房主设置的份数结算，并随结算下发', () => {
    const { room, player: host } = createRoom('A', undefined);
    const b = add(room.id, 'B');
    const ok = setConfig(room, host.id, {
      base: 2,
      multipliers: [6],
      swapHandUnits: 3,
      swapCommunityUnits: 5,
    });
    expect(ok.ok).toBe(true);
    startGame(room, host.id); // 从 B 开始

    applyAction(room, b.id, 'swapHand');
    applyAction(room, b.id, 'swapHandAccept');
    expect(b.drinks).toBe(6);
    applyAction(room, b.id, 'swapCommunity');
    expect(b.drinks).toBe(16);

    const result = getResult(room);
    expect(result.swapHandUnits).toBe(3);
    expect(result.swapCommunityUnits).toBe(5);
  });
});

describe('机器人决策与局号', () => {
  it('弱对子更愿意换手牌，强牌只小额诈唬，有候选牌先收下', () => {
    const { room, player: host } = createRoom('A');
    addBot(room, host.id);
    const bot = room.players.find((p) => p.isBot)!;

    room.communityCard = { r: 9, s: 'h' };
    bot.holeCard = { r: 5, s: 's' }; // 对子 9，弱牌 70%
    expect(botAction(room, bot.id, 0.1)).toBe('swapHand');
    expect(botAction(room, bot.id, 0.5)).toBe('swapHand');
    expect(botAction(room, bot.id, 0.8)).toBe('pass');

    bot.holeCard = { r: 12, s: 's' }; // 对子 Q，中等牌 45%
    expect(botAction(room, bot.id, 0.4)).toBe('swapHand');
    expect(botAction(room, bot.id, 0.5)).toBe('pass');

    bot.holeCard = { r: 9, s: 's' }; // 豹子 9，强牌 5% 诈唬
    expect(botAction(room, bot.id, 0.01)).toBe('swapHand');
    expect(botAction(room, bot.id, 0.5)).toBe('pass');

    room.pendingSwap = { playerId: bot.id, card: { r: 2, s: 'd' } };
    expect(botAction(room, bot.id, 0.99)).toBe('swapHandAccept');
    room.pendingSwap = null;
  });

  it('每发一局局号 +1，看牌时只给本人下发最优幻想', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);
    expect(room.round).toBe(1);
    expect(getResult(room).round).toBe(1);

    const state = buildState(room, b.id, 'start');
    const best = evaluateHand(b.holeCard!, room.communityCard!);
    expect(state.myBest).toEqual({ label: handTypeLabel(best), fantasy: best.fantasy });

    const late = joinRoom(room.id, 'C');
    if ('error' in late) throw new Error(late.error);
    expect(buildState(room, late.player.id, 'joined').myBest).toBeNull();

    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass');
    expect(room.phase).toBe('result');
    expect(nextRound(room, host.id).ok).toBe(true);
    expect(room.round).toBe(2);
  });
});
