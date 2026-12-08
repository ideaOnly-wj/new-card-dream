import { describe, expect, it } from 'vitest';
import {
  applyAction,
  buildState,
  createRoom,
  findPlayer,
  findRoom,
  joinRoom,
  leaveRoom,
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
