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
  /** 换手牌罚酒份数 */
  swapHandUnits: number;
  /** 换底牌罚酒份数 */
  swapCommunityUnits: number;
  /** 是否启用回合倒计时（默认关闭，开启后超时自动过牌） */
  countdown: boolean;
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
  isBot: boolean;
  spectating: boolean;
  /** 座位号 1-8，入座时定下，只有大厅换座才会变 */
  seat: number;
  /** 个性化气泡样式 id，样式表见 bubbles.ts；不认识的 id 回退成默认金色 */
  bubble: string;
}

/** 底牌记录全场可见，手牌记录只发给本人 */
export interface SwapEntry {
  playerId: string;
  playerName: string;
  type: 'swapHand' | 'swapCommunity';
  before: Card;
  after: Card;
}

/** 群聊消息，服务端内存里只留最近 50 条 */
export interface ChatMsg {
  id: number;
  playerId: string;
  name: string;
  /** 说话人当时的气泡样式 id，样式表见 bubbles.ts */
  bubble: string;
  text: string;
  ts: number;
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
  spectating: boolean;
  canStart: boolean;
  players: PlayerRow[];
  swapLog: SwapEntry[];
  /** 仅发给抽牌本人：待收下的候选手牌 */
  offeredCard: Card | null;
  /** 本人的「手牌 + 底牌」按规则自动补出的最优幻想，看牌时明示 */
  myBest: { label: string; fantasy: Card } | null;
  /** 当前回合自动过牌的时间戳，0 表示没有倒计时（机器人/非对局中） */
  turnDeadline: number | null;
  /** 待房主批准的换座申请（大厅可见） */
  seatRequest: { fromId: string; toId: string } | null;
}

export interface ResultRow {
  playerId: string;
  name: string;
  seat: number;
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
  swapHandUnits: number;
  swapCommunityUnits: number;
  communityCard: Card;
  trips: number;
  straightFlushes: number;
  nextDealerId: string;
  dealerId: string;
  order: string[];
  rows: ResultRow[];
  /** 第几局，客户端按它累计今晚酒量，避免同一局重复下发时加两遍 */
  round: number;
}
