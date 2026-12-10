import { Card, EvaluatedHand, HandType, Suit } from './types';

/** 平局花色顺序：黑桃 > 红桃 > 梅花 > 方块 */
export const SUIT_ORDER: Suit[] = ['d', 'c', 'h', 's'];
export const SUIT_VALUE: Record<Suit, number> = { d: 0, c: 1, h: 2, s: 3 };
export const SUIT_SYMBOL: Record<Suit, string> = { s: '♠', h: '♥', d: '♦', c: '♣' };
const TYPE_VALUE: Record<HandType, number> = {
  pair: 1,
  straight: 2,
  flush: 3,
  straightFlush: 4,
  trips: 5,
};

export function rankLabel(r: number): string {
  return ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } as Record<number, string>)[r] || String(r);
}

export function cardLabel(c: Card): string {
  const cn: Record<Suit, string> = { s: '黑桃', h: '红桃', d: '方块', c: '梅花' };
  return `${cn[c.s]}${rankLabel(c.r)}`;
}

export function handTypeLabel(h: EvaluatedHand): string {
  const a23 = h.ranks[0] === 3 && h.ranks[1] === 2 && h.ranks[2] === 1;
  const r = a23 ? 'A23' : rankLabel(h.ranks[0]);
  const names: Record<HandType, string> = {
    trips: `豹子 ${r}`,
    straightFlush: `同花顺 ${r}`,
    flush: `同花 ${r}`,
    straight: `顺子 ${r}`,
    pair: `对子 ${r}`,
  };
  return names[h.type];
}

/** 两张已知牌能否用一张幻想牌凑成顺子；返回 [幻想牌点数, 顺子最大点数]，不能则返回 null */
function straightFantasy(a: number, b: number): [number, number] | null {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  // A23 是最小的顺子：A 当 1 用，最大点数记为 3
  if (hi === 14 && lo === 2) return [3, 3];
  if (hi === 14 && lo === 3) return [2, 3];
  const diff = hi - lo;
  if (diff === 2) return [lo + 1, hi];
  if (diff === 1) {
    // 优先补成更大的顺子（5、6 补 7 成 5-6-7），K、A 无法再高才补 Q
    if (hi < 14) return [hi + 1, hi + 1];
    return [lo - 1, 14];
  }
  return null;
}

/**
 * 按规则为「手牌 + 明底牌」挑一张最优幻想牌并判定牌型。
 * 花色只用于平局比较，幻想牌花色取未被占用的最大花色。
 */
export function evaluateHand(hole: Card, community: Card): EvaluatedHand {
  const used = [hole.s, community.s];
  const spareSuit = SUIT_ORDER.slice().reverse().find((s) => !used.includes(s)) || 'c';
  const max = Math.max(hole.r, community.r);
  const min = Math.min(hole.r, community.r);

  // 点数相同 → 可幻想成豹子（最高牌型）
  if (hole.r === community.r) {
    return {
      hole,
      community,
      fantasy: { r: hole.r, s: spareSuit },
      type: 'trips',
      ranks: [hole.r, hole.r, hole.r],
    };
  }

  // 同花色 → 同花顺（点数能连上）或同花
  if (hole.s === community.s) {
    const f = straightFantasy(hole.r, community.r);
    if (f !== null) {
      const [fr, high] = f;
      return {
        hole,
        community,
        fantasy: { r: fr, s: hole.s },
        type: 'straightFlush',
        ranks: [high, high - 1, high - 2],
      };
    }
    // 同花：幻想牌必须是同花色的另一张，不能与已有的两张重复
    let fr = 14;
    while (fr === hole.r || fr === community.r) fr -= 1;
    return {
      hole,
      community,
      fantasy: { r: fr, s: hole.s },
      type: 'flush',
      ranks: [hole.r, community.r, fr].sort((a, b) => b - a),
    };
  }

  // 不同花色 → 顺子（点数能连上）或对子
  const f = straightFantasy(hole.r, community.r);
  if (f !== null) {
    const [fr, high] = f;
    return {
      hole,
      community,
      fantasy: { r: fr, s: spareSuit },
      type: 'straight',
      ranks: [high, high - 1, high - 2],
    };
  }
  return {
    hole,
    community,
    fantasy: { r: max, s: spareSuit },
    type: 'pair',
    ranks: [max, max, min],
  };
}

/** 正数 a 大，负数 b 大，0 并列 */
export function compareHands(a: EvaluatedHand, b: EvaluatedHand): number {
  const t = TYPE_VALUE[a.type] - TYPE_VALUE[b.type];
  if (t !== 0) return t;
  for (let i = 0; i < 3; i += 1) {
    if (a.ranks[i] !== b.ranks[i]) return a.ranks[i] - b.ranks[i];
  }
  if (a.hole.r !== b.hole.r) return a.hole.r - b.hole.r;
  return SUIT_VALUE[a.hole.s] - SUIT_VALUE[b.hole.s];
}
