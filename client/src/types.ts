/** 与服务端协议对应的前端 DTO（前端不推算规则，只渲染服务端下发的牌） */

export type Suit = 's' | 'h' | 'd' | 'c';

export interface Card {
  r: number;
  s: Suit;
}

export type HandType = 'trips' | 'straightFlush' | 'flush' | 'straight' | 'pair';

export interface GameConfig {
  base: number;
  multipliers: number[];
}

export type Phase = 'lobby' | 'playing' | 'result';

export interface PlayerRow {
  id: string;
  name: string;
  connected: boolean;
  passed: boolean;
  swapHandCount: number;
  swapCommunityCount: number;
  drinks: number;
}

export interface StatePayload {
  roomId: string;
  reason: string;
  phase: Phase;
  config: GameConfig;
  hostId: string;
  dealerId: string | null;
  currentPlayerId: string | null;
  passStreak: number;
  communityCard: Card | null;
  myHand: Card | null;
  canStart: boolean;
  players: PlayerRow[];
}

export interface ResultRow {
  playerId: string;
  name: string;
  hole: Card;
  community: Card;
  fantasy: Card;
  type: HandType;
  typeLabel: string;
  ranks: number[];
  isMin: boolean;
  mult: number;
  swapHandCount: number;
  swapCommunityCount: number;
  swapCups: number;
  minCups: number;
  bonus: number;
  total: number;
}

export interface ResultPayload {
  roomId: string;
  base: number;
  multipliers: number[];
  communityCard: Card;
  trips: number;
  straightFlushes: number;
  nextDealerId: string;
  dealerId: string;
  order: string[];
  rows: ResultRow[];
}
