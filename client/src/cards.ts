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

/** 座位动物头像：8 人座刚好用满 8 只，按座位顺序发，同桌不会撞脸 */
const ANIMALS = ['🐯', '🦊', '🐼', '🐵', '🐸', '🐷', '🦁', '🐺'];

const avatarOfPlayer = new Map<string, string>();

/** 每次房间状态更新后重算：座位 1-8 直接对号，观战（座位 0）挑剩下的 */
export function syncAnimals(players: { id: string; seat: number }[]): void {
  avatarOfPlayer.clear();
  const used = new Set<number>();
  for (const p of players) {
    if (p.seat <= 0) continue;
    const i = (p.seat - 1) % ANIMALS.length;
    used.add(i);
    avatarOfPlayer.set(p.id, ANIMALS[i]);
  }
  // shortcut: 8 个座位坐满后观战才会重复，局内最多 8 人不受影响
  const free = ANIMALS.filter((_, i) => !used.has(i));
  players
    .filter((p) => p.seat === 0)
    .forEach((p, i) => {
      avatarOfPlayer.set(p.id, free[i] ?? ANIMALS[i % ANIMALS.length]);
    });
}

export function animalOf(id: string): string {
  const known = avatarOfPlayer.get(id);
  if (known) return known;
  // 已离开的发言者只剩 id：退回哈希，和在场的人极小概率撞
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return ANIMALS[h % ANIMALS.length];
}
