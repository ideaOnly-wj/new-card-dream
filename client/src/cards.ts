import { Card, Suit } from './types';

export const SUIT: Record<Suit, { sym: string; red: boolean }> = {
  s: { sym: '♠', red: false },
  h: { sym: '♥', red: true },
  d: { sym: '♦', red: true },
  c: { sym: '♣', red: false },
};

export const SUIT_CN: Record<Suit, string> = { s: '黑桃', h: '红桃', d: '方块', c: '梅花' };

export function rankLabel(r: number): string {
  return ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } as Record<number, string>)[r] || String(r);
}

export function cardName(c: Card): string {
  return `${SUIT_CN[c.s]} ${rankLabel(c.r)}`;
}

/** 杯数展示：整数不带小数，其余保留一位 */
export function cups(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/** 座位动物头像：按玩家 id 固定，重连、换设备看到的是同一只 */
const ANIMALS = ['🐯', '🦊', '🐼', '🐵', '🐸', '🐷', '🦁', '🐺'];

export function animalOf(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return ANIMALS[h % ANIMALS.length];
}
