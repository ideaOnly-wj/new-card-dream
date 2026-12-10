import { describe, expect, it, vi } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import { evaluateHand, handTypeLabel } from '../server/engine/hand';

// 结算会写 SQLite，测试用独立临时库，避免污染真实 data/admin.db
vi.stubEnv('ADMIN_DB_PATH', path.join(os.tmpdir(), `card-dream-rooms-${process.pid}.db`));

const {
  addBot,
  addChat,
  adminSnapshot,
  applyAction,
  botAction,
  buildState,
  CHAT_MAX,
  closeRoom,
  createRoom,
  findPlayer,
  findRoom,
  getResult,
  hostSwapSeats,
  joinRoom,
  leaveRoom,
  backToLobby,
  markLooked,
  nextRound,
  removePlayer,
  requestSeatSwap,
  resolveSeatSwap,
  setConfig,
  startGame,
  transferHost,
  updateProfile,
} = await import('../server/rooms');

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

    expect(backToLobby(room, host.id).ok).toBe(true);
    expect(startGame(room, host.id).ok).toBe(true);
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
    expect(backToLobby(room, host.id).ok).toBe(true);
    expect(startGame(room, host.id).ok).toBe(true);
    expect(buildState(room, r.player.id, 'next').spectating).toBe(false);
  });
});

describe('下一局发牌人', () => {
  it('首局房主发牌从其下家开始；结算后由本局最小的玩家发牌，从其下家开始', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    startGame(room, host.id);
    expect(room.dealerId).toBe(host.id);
    expect(room.currentPlayerId).toBe(b.id); // 顺时针第一个拿到牌的是房主下家

    // 固定牌面：B 最小对、C 中等对、A 豹子
    room.communityCard = { r: 5, s: 'h' };
    b.holeCard = { r: 2, s: 'd' };
    c.holeCard = { r: 9, s: 'd' };
    host.holeCard = { r: 5, s: 's' };

    applyAction(room, b.id, 'pass');
    applyAction(room, c.id, 'pass');
    applyAction(room, host.id, 'pass');

    expect(room.phase).toBe('result');
    expect(getResult(room).nextDealerId).toBe(b.id); // 本局最小的玩家
    expect(backToLobby(room, b.id).ok).toBe(false); // 按钮仍由房主点
    expect(backToLobby(room, host.id).ok).toBe(true);
    expect(room.phase).toBe('lobby'); // 结算后先回大厅，可换座/改设置
    expect(room.dealerId).toBe(b.id);
    expect(startGame(room, host.id).ok).toBe(true);
    expect(room.dealerId).toBe(b.id); // 发牌者顺延，不退回房主
    expect(room.currentPlayerId).toBe(c.id); // 从最小者的顺时针下家开始发牌
    expect(room.phase).toBe('playing');
  });

  it('结算页也可由房主直接发下一局', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);
    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass');
    expect(room.phase).toBe('result');

    const nextDealer = getResult(room).nextDealerId;
    expect(nextRound(room, b.id).ok).toBe(false); // 仍由房主点
    expect(nextRound(room, host.id).ok).toBe(true);
    expect(room.phase).toBe('playing');
    expect(room.round).toBe(2);
    expect(room.dealerId).toBe(nextDealer);
    expect(room.currentPlayerId).toBe(room.players[(room.players.findIndex((p) => p.id === nextDealer) + 1) % room.players.length].id);
  });
});

describe('座位号', () => {
  it('房主是 1 号；有人走了别人的号不变，空出的号给下一个进来的人', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    expect(room.players.map((p) => p.seat)).toEqual([1, 2, 3]);

    expect(removePlayer(room, host.id, b.id).ok).toBe(true);
    expect(room.players.map((p) => [p.name, p.seat])).toEqual([
      ['A', 1],
      ['C', 3],
    ]);

    addBot(room, host.id);
    expect(room.players.map((p) => p.seat)).toEqual([1, 2, 3]);
  });

  it('换座交换两个人的座位号', () => {
    const { room, player: host } = createRoom('A');
    add(room.id, 'B');
    const c = add(room.id, 'C');
    expect(hostSwapSeats(room, host.id, host.id, c.id).ok).toBe(true);
    expect(findPlayer(room, host.id)?.seat).toBe(3);
    expect(findPlayer(room, c.id)?.seat).toBe(1);
  });

  it('结算行按牌力从小到大排，与座位无关', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    room.communityCard = { r: 9, s: 'd' };
    host.holeCard = { r: 14, s: 's' }; // 对子 A
    b.holeCard = { r: 9, s: 'c' }; // 豹子 9
    c.holeCard = { r: 10, s: 's' }; // 顺子

    const rows = getResult(room).rows;
    expect(rows.map((r) => r.name)).toEqual(['A', 'C', 'B']);
    expect(rows.map((r) => r.seat)).toEqual([1, 3, 2]);
  });
});

describe('申请换座', () => {
  it('房主换座直接生效，调换两人座次且影响首发顺序', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    // 初始座次 A、B、C；房主和自己换的是 C → 交换后 [C、B、host]
    expect(requestSeatSwap(room, host.id, c.id)).toEqual({ ok: true, pending: false });
    expect(room.players.map((p) => p.id)).toEqual([c.id, b.id, host.id]);
    // 换座后房主在末位，其下家是 C，首局从 C 开始
    startGame(room, host.id);
    expect(room.currentPlayerId).toBe(c.id);
    expect(buildState(room, host.id, 'start').seatRequest).toBeNull();
  });

  it('普通玩家申请需房主批准，拒绝则座次不变', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    const before = room.players.map((p) => p.id);

    expect(requestSeatSwap(room, b.id, c.id)).toEqual({ ok: true, pending: true });
    expect(room.players.map((p) => p.id)).toEqual(before); // 未批准不生效
    expect(buildState(room, host.id, 'seat').seatRequest).toEqual({ fromId: b.id, toId: c.id });

    // 非房主不能处理
    expect(resolveSeatSwap(room, b.id, true).ok).toBe(false);
    expect(resolveSeatSwap(room, host.id, false).ok).toBe(true);
    expect(room.players.map((p) => p.id)).toEqual(before);
    expect(buildState(room, host.id, 'seat').seatRequest).toBeNull();
  });

  it('房主批准后交换两人座次', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');
    requestSeatSwap(room, b.id, c.id);
    expect(resolveSeatSwap(room, host.id, true).ok).toBe(true);
    expect(room.players.map((p) => p.id)).toEqual([host.id, c.id, b.id]);
  });

  it('房主可以直接调换另外两人，别人不行', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');

    expect(hostSwapSeats(room, b.id, b.id, c.id).ok).toBe(false);
    expect(room.players.map((p) => p.id)).toEqual([host.id, b.id, c.id]);

    expect(hostSwapSeats(room, host.id, b.id, c.id)).toEqual({ ok: true, pending: false });
    expect(room.players.map((p) => p.id)).toEqual([host.id, c.id, b.id]);
  });

  it('开局后不能换座；申请人离开会清空申请', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    const c = add(room.id, 'C');

    requestSeatSwap(room, b.id, c.id);
    leaveRoom(room, b.id);
    expect(buildState(room, host.id, 'seat').seatRequest).toBeNull();

    startGame(room, host.id);
    expect(requestSeatSwap(room, host.id, c.id).ok).toBe(false);
  });

  it('结算回大厅后可换座，下一局发牌者顺延为上局最小者', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);
    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass');
    expect(room.phase).toBe('result');

    const nextDealer = getResult(room).nextDealerId;
    expect(backToLobby(room, host.id).ok).toBe(true);
    expect(room.phase).toBe('lobby');
    expect(room.dealerId).toBe(nextDealer);
    expect(requestSeatSwap(room, host.id, b.id).ok).toBe(true); // 大厅里仍可换座
    expect(startGame(room, host.id).ok).toBe(true);
    expect(room.dealerId).toBe(nextDealer); // 不退回房主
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

describe('看牌公开', () => {
  it('发牌默认闷牌，看牌后全场可见，换到新牌又变闷', () => {
    const { room, player: host } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, host.id);
    const looked = (viewer: string, id: string) =>
      buildState(room, viewer, 'look').players.find((p) => p.id === id)?.looked;

    expect(looked(b.id, host.id)).toBe(false);
    expect(markLooked(room, host.id)).toBe(true);
    expect(markLooked(room, host.id)).toBe(false); // 重复上报不再广播
    expect(looked(b.id, host.id)).toBe(true);

    // 轮到 B 换手牌：抽新牌时先算看过，收下后重新变闷
    expect(room.currentPlayerId).toBe(b.id);
    expect(applyAction(room, b.id, 'swapHand').ok).toBe(true);
    expect(markLooked(room, b.id)).toBe(true);
    expect(applyAction(room, b.id, 'swapHandAccept').ok).toBe(true);
    expect(looked(host.id, b.id)).toBe(false);
  });

  it('非对局中不能上报看牌', () => {
    const { room, player: host } = createRoom('A');
    expect(markLooked(room, host.id)).toBe(false);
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

  it('移出中间的机器人后再加，名字和座位都顺位补回来', () => {
    const { room, player: host } = createRoom('A');
    addBot(room, host.id);
    addBot(room, host.id);
    addBot(room, host.id);
    const middle = room.players.find((p) => p.name === 'Bot2')!;

    expect(removePlayer(room, host.id, middle.id).ok).toBe(true);
    expect(room.players.map((p) => [p.name, p.seat])).toEqual([
      ['A', 1],
      ['Bot1', 2],
      ['Bot3', 4],
    ]);

    expect(addBot(room, host.id).ok).toBe(true);
    expect(room.players.map((p) => [p.name, p.seat])).toEqual([
      ['A', 1],
      ['Bot1', 2],
      ['Bot2', 3],
      ['Bot3', 4],
    ]);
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

describe('昵称与气泡', () => {
  it('改昵称会去重，气泡 id 只留小写字母；改完所有人看到同一份', () => {
    const { room, player: host } = createRoom('小明');
    const b = add(room.id, '小红');

    expect(updateProfile(room, host.id, { name: '小红', bubble: 'neon' }).ok).toBe(true);
    expect(findPlayer(room, host.id)?.name).toBe('小红·2');
    const row = buildState(room, b.id, 'joined').players.find((p) => p.id === host.id);
    expect(row?.name).toBe('小红·2');
    expect(row?.bubble).toBe('neon');

    // 非法样式只保留字母，空字符串则保持原样
    updateProfile(room, host.id, { bubble: 'a<script>' });
    expect(findPlayer(room, host.id)?.bubble).toBe('ascript');
    updateProfile(room, host.id, { bubble: '#$%' });
    expect(findPlayer(room, host.id)?.bubble).toBe('ascript');

    // 没改过的人仍是默认金色
    expect(buildState(room, b.id, 'joined').players.find((p) => p.id === b.id)?.bubble).toBe('gold');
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
    expect(backToLobby(room, host.id).ok).toBe(true);
    expect(startGame(room, host.id).ok).toBe(true);
    expect(room.round).toBe(2);
  });
});

describe('群聊', () => {
  it('空格不发，超长截断，连续空白压成一个', () => {
    const { room, player } = createRoom('A');

    expect(addChat(room, player.id, '   ')).toBeNull();
    expect(addChat(room, player.id, '\n\n')).toBeNull();
    expect(room.chat).toHaveLength(0);

    const long = addChat(room, player.id, 'x'.repeat(CHAT_MAX + 20))!;
    expect(long.text).toHaveLength(CHAT_MAX);

    const gap = addChat(room, player.id, ' 我  先 过 ')!;
    expect(gap.text).toBe('我 先 过');
    expect(gap.name).toBe(player.name);
    expect(room.chat.map((m) => m.id)).toEqual([1, 2]);
  });

  it('记录只留最近 50 条，改名后新消息用新名字', () => {
    const { room, player } = createRoom('A');
    for (let i = 0; i < 55; i += 1) addChat(room, player.id, `第 ${i} 句`);
    expect(room.chat).toHaveLength(50);
    expect(room.chat[49].text).toBe('第 54 句');

    updateProfile(room, player.id, { name: '新名字' });
    expect(addChat(room, player.id, '换名后')!.name).toBe('新名字');

    // 气泡跟着说话人走：聊天记录按这条上色
    expect(room.chat[0].bubble).toBe('gold');
    updateProfile(room, player.id, { bubble: 'sky' });
    expect(addChat(room, player.id, '换气泡')!.bubble).toBe('sky');
  });

  it('不在房间的人发不了', () => {
    const { room } = createRoom('A');
    expect(addChat(room, 'nobody', 'hi')).toBeNull();
    expect(room.chat).toHaveLength(0);
  });
});

describe('后台看板', () => {
  it('快照摊开手牌与最优牌型，结算历史按局去重', () => {
    const { room, player: host } = createRoom('后台主');
    const b = add(room.id, '乙');
    startGame(room, host.id);

    const snap = adminSnapshot();
    const view = snap.rooms.find((r) => r.id === room.id)!;
    expect(view.players).toHaveLength(2);
    expect(view.players[0].hole).toEqual(host.holeCard);
    expect(view.players[0].best?.fantasy).toBeTruthy();
    expect(view.community).toEqual(room.communityCard);
    expect(snap.totals.players).toBeGreaterThanOrEqual(2);

    applyAction(room, b.id, 'pass');
    applyAction(room, host.id, 'pass');
    expect(room.phase).toBe('result');
    getResult(room);
    getResult(room); // 重放不重复记一局
    expect(adminSnapshot().rooms.find((r) => r.id === room.id)!.history).toHaveLength(1);

    closeRoom(room.id);
    expect(findRoom(room.id)).toBeUndefined();
  });
});

describe('转让房主', () => {
  it('房主可以转给另一位真人，权限随之转移', () => {
    const { room, player: host } = createRoom('甲');
    const b = add(room.id, '乙');

    expect(transferHost(room, host.id, b.id)).toEqual({ ok: true });
    expect(room.hostId).toBe(b.id);
    expect(buildState(room, b.id, 'host').canStart).toBe(true);
    // 原房主已经没权限了
    expect(transferHost(room, host.id, host.id)).toEqual({ ok: false, error: '只有房主能转让' });
  });

  it('不能转给机器人，也不能指定不在房里的人', () => {
    const { room, player: host } = createRoom('甲');
    addBot(room, host.id);
    const bot = room.players.find((p) => p.isBot)!;

    expect(transferHost(room, host.id, bot.id)).toEqual({ ok: false, error: '机器人不能当房主' });
    expect(transferHost(room, host.id, 'nobody')).toEqual({ ok: false, error: '这个人已经不在房间里了' });
    expect(transferHost(room, host.id, host.id)).toEqual({ ok: false, error: '你已经是房主了' });
    expect(room.hostId).toBe(host.id);
  });
});
