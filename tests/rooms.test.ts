import { describe, expect, it } from 'vitest';
import {
  addBot,
  applyAction,
  buildState,
  createRoom,
  findPlayer,
  findRoom,
  getResult,
  joinRoom,
  leaveRoom,
  nextRound,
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

describe('换牌记录', () => {
  it('底牌记录全场可见，手牌记录只发给本人', () => {
    const { room, player: a } = createRoom('A');
    const b = add(room.id, 'B');
    startGame(room, a.id);

    applyAction(room, b.id, 'swapCommunity');
    applyAction(room, b.id, 'pass');
    applyAction(room, a.id, 'swapHand');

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
