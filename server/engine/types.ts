/** 服务端规则引擎共享类型（唯一可信计算方，前端不推算） */

export type Suit = 's' | 'h' | 'd' | 'c';

export interface Card {
  /** 2..14，14 为 A */
  r: number;
  s: Suit;
}

export type HandType = 'trips' | 'straightFlush' | 'flush' | 'straight' | 'pair';

export interface EvaluatedHand {
  hole: Card;
  community: Card;
  fantasy: Card;
  type: HandType;
  /** 三张牌点数从大到小，供同牌型内逐张比较 */
  ranks: number[];
}

export interface GameConfig {
  /** 酒量基数（杯），如 0.5 表示半杯 */
  base: number;
  /** 最小者梯度倍数：第 i 小的人用 multipliers[i]，越界沿用最后一个 */
  multipliers: number[];
  /** 换手牌罚酒份数（× base） */
  swapHandUnits: number;
  /** 换底牌罚酒份数（× base） */
  swapCommunityUnits: number;
  /** 是否启用回合倒计时（默认关闭，开启后超时自动过牌） */
  countdown: boolean;
}

export interface ScorePlayer {
  id: string;
  name: string;
  swapHandCount: number;
  swapCommunityCount: number;
  /** 换牌时已即时喝下的杯数，结算不再重复计入 */
  drinks: number;
}

export interface ScoreRow {
  playerId: string;
  name: string;
  hand: EvaluatedHand;
  isMin: boolean;
  mult: number;
  swapCups: number;
  minCups: number;
  bonus: number;
  total: number;
}

export interface ScoreResult {
  rows: ScoreRow[];
  mins: ScoreRow[];
  trips: number;
  straightFlushes: number;
}
