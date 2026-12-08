import { Card, Suit } from './types';

const SUITS: Suit[] = ['s', 'h', 'd', 'c'];

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) {
    for (let r = 2; r <= 14; r += 1) deck.push({ r, s });
  }
  return deck;
}

export function shuffle(cards: Card[]): Card[] {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 一副去掉大小王的牌；不足时按规则重新洗牌补足 */
export class Deck {
  private cards: Card[];

  constructor() {
    this.cards = shuffle(createDeck());
  }

  draw(): Card {
    if (this.cards.length === 0) this.cards = shuffle(createDeck());
    return this.cards.pop() as Card;
  }

  get remaining(): number {
    return this.cards.length;
  }
}
