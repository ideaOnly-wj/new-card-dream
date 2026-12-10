import { describe, expect, it } from 'vitest';
import { animalOf, syncAnimals } from '../client/src/cards';

describe('座位动物头像', () => {
  it('8 人同桌互不重复', () => {
    const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, seat: i + 1 }));
    syncAnimals(players);
    expect(new Set(players.map((p) => animalOf(p.id))).size).toBe(8);
  });

  it('有人离开后其他人的头像不变', () => {
    const all = [1, 2, 3].map((seat) => ({ id: `p${seat}`, seat }));
    syncAnimals(all);
    const before = all.map((p) => animalOf(p.id));
    syncAnimals([all[0], all[2]]);
    expect(animalOf('p1')).toBe(before[0]);
    expect(animalOf('p3')).toBe(before[2]);
  });

  it('观战（座位 0）排在有座的人后面', () => {
    syncAnimals([{ id: 'w', seat: 0 }, { id: 'a', seat: 1 }, { id: 'b', seat: 2 }]);
    expect(animalOf('a')).toBe('🐯');
    expect(animalOf('b')).toBe('🦊');
    expect(animalOf('w')).toBe('🐼');
  });
});
