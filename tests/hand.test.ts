import { describe, expect, it } from 'vitest';
import { compareHands, evaluateHand, handTypeLabel, SUIT_VALUE } from '../server/engine/hand';
import { Card } from '../server/engine/types';

const c = (r: number, s: Card['s']): Card => ({ r, s });

describe('幻想牌与牌型判定', () => {
  it('点数相同凑豹子，幻想牌取未占用的花色', () => {
    const h = evaluateHand(c(8, 's'), c(8, 'h'));
    expect(h.type).toBe('trips');
    expect(h.ranks).toEqual([8, 8, 8]);
    expect(h.fantasy).toEqual({ r: 8, s: 'c' });
  });

  it('同花且点数相邻凑同花顺，取更大的连续三点', () => {
    const h = evaluateHand(c(5, 'c'), c(6, 'c'));
    expect(h.type).toBe('straightFlush');
    expect(h.ranks).toEqual([7, 6, 5]);
    expect(h.fantasy).toEqual({ r: 7, s: 'c' });
  });

  it('同花点数不相邻凑同花，幻想 A 最大化', () => {
    const h = evaluateHand(c(2, 'h'), c(7, 'h'));
    expect(h.type).toBe('flush');
    expect(h.ranks).toEqual([14, 7, 2]);
    expect(h.fantasy).toEqual({ r: 14, s: 'h' });
  });

  it('同花的幻想牌不能与手牌重复（A♠ + 7♠ 补 K♠）', () => {
    const h = evaluateHand(c(14, 's'), c(7, 's'));
    expect(h.type).toBe('flush');
    expect(h.fantasy).toEqual({ r: 13, s: 's' });
    expect(h.ranks).toEqual([14, 13, 7]);
  });

  it('点数相邻但花色不同凑顺子', () => {
    const h = evaluateHand(c(4, 's'), c(5, 'h'));
    expect(h.type).toBe('straight');
    expect(h.ranks).toEqual([6, 5, 4]);
  });

  it('点数相隔一点也能凑顺子（如 5 与 7 补 6）', () => {
    expect(evaluateHand(c(5, 's'), c(7, 'h')).type).toBe('straight');
  });

  it('K 与 A 可补 Q 成 QKA 顺子', () => {
    const h = evaluateHand(c(13, 's'), c(14, 'h'));
    expect(h.type).toBe('straight');
    expect(h.ranks).toEqual([14, 13, 12]);
  });

  it('2 与 3 补 4 成 234 顺子', () => {
    expect(evaluateHand(c(2, 's'), c(3, 'h')).ranks).toEqual([4, 3, 2]);
  });

  it('A 与 2 / A 与 3 补成最小的顺子 A23', () => {
    const h = evaluateHand(c(14, 's'), c(2, 'h'));
    expect(h.type).toBe('straight');
    expect(h.fantasy).toEqual({ r: 3, s: 'c' });
    expect(h.ranks).toEqual([3, 2, 1]);
    expect(evaluateHand(c(3, 'c'), c(14, 'd')).ranks).toEqual([3, 2, 1]);
  });

  it('A 与 2 同花补 3 成最小的同花顺', () => {
    const h = evaluateHand(c(14, 'd'), c(2, 'd'));
    expect(h.type).toBe('straightFlush');
    expect(h.fantasy).toEqual({ r: 3, s: 'd' });
    expect(h.ranks).toEqual([3, 2, 1]);
  });

  it('其余情况凑对子，点数取较大的那张', () => {
    const h = evaluateHand(c(13, 's'), c(5, 'h'));
    expect(h.type).toBe('pair');
    expect(h.ranks).toEqual([13, 13, 5]);
  });

  it('235 按普通牌型处理，不存在吃豹子', () => {
    const h = evaluateHand(c(2, 'c'), c(5, 'h'));
    expect(h.type).toBe('pair');
    expect(h.ranks).toEqual([5, 5, 2]);
  });

  it('牌型名称可读', () => {
    expect(handTypeLabel(evaluateHand(c(9, 's'), c(9, 'h')))).toBe('豹子 9');
    expect(handTypeLabel(evaluateHand(c(2, 'h'), c(7, 'h')))).toBe('同花 A');
    expect(handTypeLabel(evaluateHand(c(14, 's'), c(2, 'h')))).toBe('顺子 A23');
    expect(handTypeLabel(evaluateHand(c(14, 'd'), c(2, 'd')))).toBe('同花顺 A23');
  });
});

describe('牌型比较', () => {
  const rank = (r: number, s: Card['s'] = 'c') => evaluateHand(c(r, s), c(3, 'h'));

  it('豹子 > 同花顺 > 同花 > 顺子 > 对子', () => {
    const trips = evaluateHand(c(4, 's'), c(4, 'h'));
    const sf = evaluateHand(c(5, 'c'), c(6, 'c'));
    const flush = evaluateHand(c(2, 'h'), c(9, 'h'));
    const straight = evaluateHand(c(5, 's'), c(6, 'h'));
    const pair = evaluateHand(c(14, 's'), c(4, 'h'));
    expect(compareHands(trips, sf)).toBeGreaterThan(0);
    expect(compareHands(sf, flush)).toBeGreaterThan(0);
    expect(compareHands(flush, straight)).toBeGreaterThan(0);
    expect(compareHands(straight, pair)).toBeGreaterThan(0);
  });

  it('234 顺子大于 A23，QKA 仍为最大顺子', () => {
    const a23 = evaluateHand(c(14, 's'), c(2, 'h'));
    const s234 = evaluateHand(c(2, 's'), c(3, 'h'));
    const qka = evaluateHand(c(13, 's'), c(14, 'h'));
    expect(compareHands(s234, a23)).toBeGreaterThan(0);
    expect(compareHands(qka, s234)).toBeGreaterThan(0);
    // 顺子（含最小的 A23）仍大于对子 A
    expect(compareHands(a23, evaluateHand(c(14, 'c'), c(5, 'h')))).toBeGreaterThan(0);
  });

  it('同牌型先比点数', () => {
    expect(compareHands(rank(10), rank(9))).toBeGreaterThan(0);
  });

  it('点数相同先比手牌（AK 大于 AQ）', () => {
    const ak = evaluateHand(c(14, 's'), c(13, 'h')); // A K + 幻想 Q
    const aq = evaluateHand(c(14, 'c'), c(12, 'h')); // A Q + 幻想 K
    expect(compareHands(ak, aq)).toBeGreaterThan(0);
  });

  it('手牌点数完全相同比最大牌花色：黑桃 > 红桃 > 梅花 > 方块', () => {
    const spade = evaluateHand(c(14, 's'), c(13, 'd'));
    const heart = evaluateHand(c(14, 'h'), c(13, 'd'));
    const club = evaluateHand(c(14, 'c'), c(13, 'd'));
    const diamond = evaluateHand(c(14, 'd'), c(13, 's'));
    expect(SUIT_VALUE.s).toBeGreaterThan(SUIT_VALUE.h);
    expect(compareHands(spade, heart)).toBeGreaterThan(0);
    expect(compareHands(heart, club)).toBeGreaterThan(0);
    expect(compareHands(club, diamond)).toBeGreaterThan(0);
  });

  it('完全一致视为并列', () => {
    const a = evaluateHand(c(8, 's'), c(3, 'h'));
    const b = evaluateHand(c(8, 's'), c(3, 'h'));
    expect(compareHands(a, b)).toBe(0);
  });
});
