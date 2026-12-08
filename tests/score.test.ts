import { describe, expect, it } from 'vitest';
import { evaluateHand } from '../server/engine/hand';
import { settle } from '../server/engine/score';
import { Card, GameConfig, ScorePlayer } from '../server/engine/types';

const c = (r: number, s: Card['s']): Card => ({ r, s });
const cfg = (base = 0.5, multipliers: number[] = [6]): GameConfig => ({ base, multipliers });
const p = (id: string, opts: Partial<ScorePlayer> = {}): ScorePlayer => ({
  id,
  name: id,
  swapHandCount: 0,
  swapCommunityCount: 0,
  drinks: 0,
  ...opts,
});
const entry = (id: string, hole: Card, comm: Card, opts: Partial<ScorePlayer> = {}) => ({
  player: p(id, opts),
  hand: evaluateHand(hole, comm),
});

// 底牌固定 9♦：2/4/6/A 手牌都只能凑对子，避免误成顺子
const COMM = c(9, 'd');

describe('开牌结算', () => {
  it('默认只有最小者喝 6×基数', () => {
    const res = settle(
      [entry('a', c(14, 's'), COMM), entry('b', c(4, 'c'), COMM)],
      cfg()
    );
    const b = res.rows.find((r) => r.playerId === 'b')!;
    expect(b.isMin).toBe(true);
    expect(b.mult).toBe(6);
    expect(b.minCups).toBe(3); // 6 × 0.5
    expect(b.total).toBe(3);
    expect(res.nextDealerId).toBe('b');
  });

  it('换牌罚酒即时结清，结算展示但不重复计入', () => {
    const res = settle(
      [
        entry('a', c(14, 's'), COMM, {
          swapHandCount: 2,
          swapCommunityCount: 1,
          drinks: 2 * 0.5 + 1 * 1,
        }),
        entry('b', c(4, 'c'), COMM),
      ],
      cfg()
    );
    const a = res.rows.find((r) => r.playerId === 'a')!;
    expect(a.isMin).toBe(false);
    expect(a.swapCups).toBe(2);
    expect(a.total).toBe(2);
  });

  it('最小多人按梯度喝酒，下一局由其中牌最小者发牌', () => {
    const res = settle(
      [
        entry('p2', c(2, 'h'), COMM),
        entry('p4', c(4, 'c'), COMM),
        entry('p6', c(6, 's'), COMM),
        entry('pa', c(14, 's'), COMM),
      ],
      cfg(0.5, [6, 5, 4])
    );
    expect(res.mins.map((r) => r.playerId)).toEqual(['p2', 'p4', 'p6']);
    expect(res.mins.map((r) => r.mult)).toEqual([6, 5, 4]);
    expect(res.nextDealerId).toBe('p2');
  });

  it('三同 +2×基数、顺金 +1×基数加底，只叠加给喝酒的人', () => {
    const res = settle(
      [
        entry('trips', c(9, 's'), COMM), // 三同 9
        entry('sf', c(10, 'd'), COMM), // 顺金 9-10-J
        entry('c', c(2, 'h'), COMM), // 对子 9（最小）
        entry('d', c(4, 'c'), COMM),
      ],
      cfg(0.5, [6])
    );
    expect(res.trips).toBe(1);
    expect(res.straightFlushes).toBe(1);
    const cRow = res.rows.find((r) => r.playerId === 'c')!;
    expect(cRow.isMin).toBe(true);
    expect(cRow.bonus).toBe(1.5); // (2 + 1) × 0.5
    expect(cRow.total).toBe(4.5); // 6×0.5 + 1.5
    const tripsRow = res.rows.find((r) => r.playerId === 'trips')!;
    expect(tripsRow.bonus).toBe(0);
  });

  it('结算按喝酒量从多到少排序', () => {
    const res = settle(
      [
        entry('a', c(4, 'c'), COMM, { drinks: 1 }),
        entry('b', c(14, 's'), COMM),
        entry('c', c(6, 's'), COMM, { drinks: 0.5 }),
      ],
      cfg()
    );
    expect(res.rows.map((r) => r.total)).toEqual([4, 0.5, 0]);
  });
});
