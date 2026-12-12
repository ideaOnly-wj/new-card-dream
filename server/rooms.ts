import { randomUUID } from 'node:crypto';
import { Deck } from './engine/deck';
import { compareHands, evaluateHand, handTypeLabel } from './engine/hand';
import { settle } from './engine/score';
import { Card, EvaluatedHand, GameConfig, HandType } from './engine/types';
import { loadRounds, saveRound } from './adminDb';

export type Phase = 'lobby' | 'playing' | 'result';
export type ActionType = 'swapHand' | 'swapHandAccept' | 'swapCommunity' | 'pass';
export type StateReason =
  | 'created'
  | 'joined'
  | 'resumed'
  | 'start'
  | 'pass'
  | 'swapHandOffer'
  | 'swapHand'
  | 'swapCommunity'
  | 'leave'
  | 'timeout'
  | 'look'
  | 'seat'
  | 'host'
  | 'next';

export interface ServerPlayer {
  id: string;
  name: string;
  socketId: string | null;
  connected: boolean;
  holeCard: Card | null;
  passed: boolean;
  /** 是否看过当前手牌：公开信息，决定座位上显示「看」还是「闷」；换到新牌后重新变闷 */
  looked: boolean;
  swapHandCount: number;
  swapCommunityCount: number;
  drinks: number;
  isBot: boolean;
  spectating: boolean;
  /** 座位号 1-8，入座时定下，有人离席也不重排；只有大厅换座才交换 */
  seat: number;
  /** 个性化气泡样式 id；样式表在客户端，服务端只存这个字符串 */
  bubble: string;
}

export interface Room {
  id: string;
  hostId: string;
  config: GameConfig;
  phase: Phase;
  players: ServerPlayer[];
  communityCard: Card | null;
  deck: Deck;
  dealerId: string | null;
  currentPlayerId: string | null;
  passStreak: number;
  swapLog: SwapEntry[];
  /** 群聊记录，只留最近 CHAT_KEEP 条 */
  chat: ChatMsg[];
  chatSeq: number;
  /** 已抽出、等待本人收下或放弃的候选手牌 */
  pendingSwap: { playerId: string; card: Card } | null;
  /** 非房主发起的换座申请，等房主批准；批准后交换两人座次 */
  pendingSeat: { fromId: string; toId: string } | null;
  /** 当前回合自动过牌的截止时间，由 server/index.ts 维护 */
  turnDeadline: number | null;
  /** 第几局（发一次牌 +1），客户端用它累计今晚酒量，避免重复结算 */
  round: number;
  /** 每局结算结果，供后台统计累计酒量；按局号去重，最多留 50 局 */
  history: AdminRound[];
  createdAt: number;
  lastActivity: number;
}

/** 后台结算历史的一行：只留统计需要的字段 */
export interface AdminRound {
  roomId: string;
  round: number;
  at: number;
  rows: Array<{ playerId: string; name: string; typeLabel: string; total: number }>;
  detail?: {
    config: GameConfig;
    dealerId: string;
    communityCard: Card;
    trips: number;
    straightFlushes: number;
    rows: ResultRow[];
    swapLog: SwapEntry[];
  };
}

/** 后台上帝视角：所有手牌、最优牌型与换牌记录都可见 */
export interface AdminPlayer {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  isBot: boolean;
  spectating: boolean;
  hole: Card | null;
  best: { label: string; fantasy: Card } | null;
  drinks: number;
  swapHandCount: number;
  swapCommunityCount: number;
}

export interface AdminRoom {
  id: string;
  phase: Phase;
  round: number;
  hostName: string;
  dealerName: string;
  currentName: string;
  createdAt: number;
  lastActivity: number;
  config: GameConfig;
  community: Card | null;
  players: AdminPlayer[];
  swapLog: SwapEntry[];
  history: AdminRound[];
}

export interface AdminSnapshot {
  at: number;
  rooms: AdminRoom[];
  /** 全部已结算局（含已关闭房间），供归档展示 */
  history: AdminRound[];
  totals: { rooms: number; players: number; rounds: number; cups: number };
}

export interface PlayerView {
  id: string;
  name: string;
  connected: boolean;
  passed: boolean;
  /** 是否看过当前手牌（全场可见） */
  looked: boolean;
  swapHandCount: number;
  swapCommunityCount: number;
  drinks: number;
  isBot: boolean;
  spectating: boolean;
  bubble: string;
}

/** 换牌记录：底牌全场可见，手牌只发给本人 */
export interface SwapEntry {
  playerId: string;
  playerName: string;
  type: 'swapHand' | 'swapCommunity';
  before: Card;
  after: Card;
}

/** 单条群聊最多多少字；客户端输入框也用这个上限 */
export const CHAT_MAX = 40;
/** 房间里只留最近这么多条给「聊天记录」翻 */
const CHAT_KEEP = 50;

/** 群聊消息：只存在内存里，房间一销毁就没了 */
export interface ChatMsg {
  id: number;
  playerId: string;
  name: string;
  /** 说话人当时的气泡样式 id，聊天记录里按它上色 */
  bubble: string;
  text: string;
  ts: number;
}

export interface StatePayload {
  roomId: string;
  reason: StateReason;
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
  players: PlayerView[];
  swapLog: SwapEntry[];
  /** 仅发给抽牌本人：待收下的候选牌 */
  offeredCard: Card | null;
  /** 本人的「手牌 + 底牌」按规则自动补出的最优幻想（只给本人看，用于看牌时明示） */
  myBest: { label: string; fantasy: Card } | null;
  turnDeadline: number | null;
  /** 待房主批准的换座申请（全场可见，由房主操作） */
  seatRequest: { fromId: string; toId: string } | null;
}

export interface ResultRow {
  playerId: string;
  name: string;
  hole: Card;
  community: Card;
  fantasy: Card;
  type: EvaluatedHand['type'];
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
  round: number;
}

export const DEFAULT_CONFIG: GameConfig = {
  base: 0.5,
  multipliers: [6],
  swapHandUnits: 1,
  swapCommunityUnits: 2,
  countdown: false,
};
export const MAX_PLAYERS = 8;

const rooms = new Map<string, Room>();

function sanitizeName(raw: unknown): string {
  const name = String(raw ?? '')
    .replace(/[<>&"'`]/g, '')
    .trim()
    .slice(0, 8);
  return name || '玩家';
}

/** 同桌重名追加 ·2 ·3，避免一桌多个「阿伟」分不清 */
function uniqueName(room: Room, base: string): string {
  if (!room.players.some((p) => p.name === base)) return base;
  for (let i = 2; ; i += 1) {
    const candidate = `${base.slice(0, 6)}·${i}`;
    if (!room.players.some((p) => p.name === candidate)) return candidate;
  }
}

function unitValue(raw: unknown, fallback: number, max: number): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : fallback;
}

function sanitizeConfig(raw: unknown): GameConfig {
  const input = (raw ?? {}) as Partial<GameConfig>;
  const base = Number(input.base);
  const multipliers = Array.isArray(input.multipliers)
    ? input.multipliers.map(Number).filter((n) => Number.isFinite(n) && n > 0).slice(0, MAX_PLAYERS)
    : DEFAULT_CONFIG.multipliers.slice();
  return {
    base: Number.isFinite(base) && base > 0 ? Math.min(base, 100) : DEFAULT_CONFIG.base,
    multipliers: multipliers.length > 0 ? multipliers : DEFAULT_CONFIG.multipliers.slice(),
    swapHandUnits: unitValue(input.swapHandUnits, DEFAULT_CONFIG.swapHandUnits, 10),
    swapCommunityUnits: unitValue(input.swapCommunityUnits, DEFAULT_CONFIG.swapCommunityUnits, 20),
    // 旧客户端不带这个字段，按默认关闭处理
    countdown: input.countdown === true,
  };
}

function newRoomId(): string {
  for (let i = 0; i < 100; i += 1) {
    const id = String(1000 + Math.floor(Math.random() * 9000));
    if (!rooms.has(id)) return id;
  }
  return String(Date.now()).slice(-6);
}

function newPlayer(name: string, isBot = false): ServerPlayer {
  return {
    id: randomUUID(),
    name: sanitizeName(name),
    socketId: null,
    connected: isBot,
    holeCard: null,
    passed: false,
    looked: false,
    swapHandCount: 0,
    swapCommunityCount: 0,
    drinks: 0,
    isBot,
    spectating: false,
    seat: 0,
    bubble: 'gold',
  };
}

/** 入座拿最小的空号；别人离席只是空出号，不会让谁重排 */
function takeSeat(room: Room, player: ServerPlayer): boolean {
  for (let n = 1; n <= MAX_PLAYERS; n += 1) {
    if (!room.players.some((p) => p.seat === n)) {
      player.seat = n;
      return true;
    }
  }
  return false;
}

/** 下一局开始前，让等待中的观战者按顺序补上空座。 */
function seatWaitingPlayers(room: Room): void {
  for (const player of room.players) {
    if (player.spectating && takeSeat(room, player)) player.spectating = false;
  }
  sortBySeat(room);
}

/** 座次数组按座位号排好，发牌与说话顺序即顺时针 */
function sortBySeat(room: Room): void {
  room.players.sort((a, b) => a.seat - b.seat);
}

export function findRoom(roomId: string): Room | undefined {
  return rooms.get(String(roomId));
}

export function findPlayer(room: Room, playerId: string): ServerPlayer | undefined {
  return room.players.find((p) => p.id === playerId);
}

function activePlayers(room: Room): ServerPlayer[] {
  return room.players.filter((p) => !p.spectating && p.seat > 0);
}

export function createRoom(
  rawName: unknown,
  rawConfig: unknown
): { room: Room; player: ServerPlayer } {
  const player = newPlayer(rawName as string);
  player.seat = 1;
  const room: Room = {
    id: newRoomId(),
    hostId: player.id,
    config: sanitizeConfig(rawConfig),
    phase: 'lobby',
    players: [player],
    communityCard: null,
    deck: new Deck(),
    dealerId: null,
    currentPlayerId: null,
    passStreak: 0,
    swapLog: [],
    chat: [],
    chatSeq: 0,
    pendingSwap: null,
    pendingSeat: null,
    turnDeadline: null,
    round: 0,
    history: [],
    createdAt: Date.now(),
    lastActivity: Date.now(),
  };
  rooms.set(room.id, room);
  return { room, player };
}

export function addBot(room: Room, playerId: string): StartResult {
  if (room.phase !== 'lobby') return { ok: false, error: '开局后不能再加机器人' };
  if (playerId !== room.hostId) return { ok: false, error: '只有建房的人能加机器人' };
  if (activePlayers(room).length >= MAX_PLAYERS) return { ok: false, error: '房间满了' };
  // 机器人名也按顺位补：减掉中间的 Bot2 后，下一个加回来的就叫 Bot2
  let n = 1;
  while (room.players.some((p) => p.name === `Bot${n}`)) n += 1;
  const bot = newPlayer(`Bot${n}`, true);
  takeSeat(room, bot);
  room.players.push(bot);
  sortBySeat(room);
  room.lastActivity = Date.now();
  return { ok: true };
}

export type RemoveResult =
  | { ok: true; removed: ServerPlayer }
  | { ok: false; error: string };

/** 房主在开局前移出一个人（真人或机器人）；不指定具体人时移出最后加进来的机器人 */
export function removePlayer(room: Room, hostId: string, rawTargetId?: unknown): RemoveResult {
  if (hostId !== room.hostId) return { ok: false, error: '只有房主能移出玩家' };
  if (room.phase !== 'lobby') return { ok: false, error: '开局后不能再移出玩家' };
  const targetId = rawTargetId ? String(rawTargetId) : '';
  const target = targetId
    ? room.players.find((p) => p.id === targetId)
    : [...room.players].reverse().find((p) => p.isBot);
  if (!target) return { ok: false, error: targetId ? '这个人已经不在房间里了' : '没有机器人可以减' };
  if (target.id === hostId) return { ok: false, error: '不能移出自己' };
  room.players.splice(room.players.indexOf(target), 1);
  if (room.pendingSeat && (room.pendingSeat.fromId === target.id || room.pendingSeat.toId === target.id)) {
    room.pendingSeat = null;
  }
  room.lastActivity = Date.now();
  return { ok: true, removed: target };
}

export type SeatSwapResult =
  | { ok: true; pending: boolean }
  | { ok: false; error: string };

/** 交换两个玩家的座位：座位号跟着人换，数组保持按座位号排 */
function swapSeats(room: Room, aId: string, bId: string): void {
  const a = room.players.find((p) => p.id === aId);
  const b = room.players.find((p) => p.id === bId);
  if (!a || !b || a === b) return;
  [a.seat, b.seat] = [b.seat, a.seat];
  sortBySeat(room);
}

/**
 * 申请换座。座位顺序决定发牌/说话顺序，故只在开局前有效。
 * 房主发起直接生效；其他玩家发起则挂起等房主批准。
 */
export function requestSeatSwap(room: Room, playerId: string, rawTargetId: unknown): SeatSwapResult {
  if (room.phase !== 'lobby') return { ok: false, error: '开局后才能换座' };
  const me = findPlayer(room, playerId);
  const targetId = String(rawTargetId ?? '');
  const target = findPlayer(room, targetId);
  if (!me || !target) return { ok: false, error: '这个座位已经没人了' };
  if (me.id === target.id) return { ok: false, error: '不能和自己换座' };
  room.lastActivity = Date.now();
  if (playerId === room.hostId) {
    swapSeats(room, me.id, target.id);
    room.pendingSeat = null;
    return { ok: true, pending: false };
  }
  room.pendingSeat = { fromId: me.id, toId: target.id };
  return { ok: true, pending: true };
}

/** 房主直接摆座位：把任意两个人互换（可以包括自己），不必自己先坐上去 */
export function hostSwapSeats(room: Room, hostId: string, rawAId: unknown, rawBId: unknown): SeatSwapResult {
  if (hostId !== room.hostId) return { ok: false, error: '只有房主能安排座位' };
  if (room.phase !== 'lobby') return { ok: false, error: '开局后才能换座' };
  const a = findPlayer(room, String(rawAId ?? ''));
  const b = findPlayer(room, String(rawBId ?? ''));
  if (!a || !b) return { ok: false, error: '这个座位已经没人了' };
  if (a.id === b.id) return { ok: false, error: '不能和自己换座' };
  room.lastActivity = Date.now();
  room.pendingSeat = null;
  swapSeats(room, a.id, b.id);
  return { ok: true, pending: false };
}

/** 房主批准或拒绝换座申请 */
export function resolveSeatSwap(room: Room, hostId: string, approve: boolean): SeatSwapResult {
  if (hostId !== room.hostId) return { ok: false, error: '只有房主能处理换座申请' };
  const req = room.pendingSeat;
  if (!req) return { ok: false, error: '没有待处理的换座申请' };
  if (room.phase !== 'lobby') return { ok: false, error: '开局后才能换座' };
  room.pendingSeat = null;
  room.lastActivity = Date.now();
  if (approve) swapSeats(room, req.fromId, req.toId);
  return { ok: true, pending: false };
}

export type TransferResult = { ok: true } | { ok: false; error: string };

/** 房主把身份转给另一位真人玩家；机器人不能接手 */
export function transferHost(room: Room, hostId: string, rawTargetId: unknown): TransferResult {
  if (hostId !== room.hostId) return { ok: false, error: '只有房主能转让' };
  const target = findPlayer(room, String(rawTargetId ?? ''));
  if (!target) return { ok: false, error: '这个人已经不在房间里了' };
  if (target.id === room.hostId) return { ok: false, error: '你已经是房主了' };
  if (target.isBot) return { ok: false, error: '机器人不能当房主' };
  room.hostId = target.id;
  room.lastActivity = Date.now();
  return { ok: true };
}

export function joinRoom(
  roomId: string,
  rawName: unknown
): { room: Room; player: ServerPlayer } | { error: string } {
  const room = findRoom(roomId);
  if (!room) return { error: '房间不存在，检查房间号' };
  const spectating = room.phase !== 'lobby';
  if (!spectating && activePlayers(room).length >= MAX_PLAYERS) return { error: '房间满了' };
  const player = newPlayer(rawName as string);
  player.name = uniqueName(room, player.name);
  player.spectating = spectating;
  if (!spectating) takeSeat(room, player);
  room.players.push(player);
  sortBySeat(room);
  room.lastActivity = Date.now();
  return { room, player };
}

export type LeaveResult =
  | { ok: true; roomGone: boolean; ended: boolean }
  | { ok: false; error: string };

export function leaveRoom(room: Room, playerId: string): LeaveResult {
  const idx = room.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return { ok: false, error: '你不在房间里' };
  const left = room.players[idx];
  if (room.pendingSwap?.playerId === playerId) room.pendingSwap = null;
  if (room.pendingSeat && (room.pendingSeat.fromId === playerId || room.pendingSeat.toId === playerId)) {
    room.pendingSeat = null;
  }
  const before = activePlayers(room);
  const successor =
    before[(before.findIndex((p) => p.id === playerId) + 1) % before.length]?.id ?? before[0]?.id;
  room.players.splice(idx, 1);
  room.lastActivity = Date.now();

  const remaining = activePlayers(room);
  if (remaining.length === 0 || !room.players.some((p) => !p.isBot)) {
    removeRoom(room.id);
    return { ok: true, roomGone: true, ended: false };
  }

  // 离开者的下家接手说话；房主走了交给剩下第一个真人，并由新房主接任发牌
  if (room.hostId === playerId) room.hostId = room.players.find((p) => !p.isBot)!.id;
  if (room.dealerId === playerId) room.dealerId = room.hostId;

  let ended = false;
  if (room.phase === 'playing') {
    if (room.currentPlayerId === playerId) room.currentPlayerId = successor;
    if (left.passed) room.passStreak = Math.max(0, room.passStreak - 1);
    // 人不够继续这局就当场开牌，避免半局卡死
    if (remaining.length < 2) room.passStreak = remaining.length;
    if (room.passStreak >= remaining.length) {
      room.phase = 'result';
      room.currentPlayerId = null;
      ended = true;
    }
  }
  return { ok: true, roomGone: false, ended };
}

function nextIndex(room: Room, id: string): string | null {
  const active = activePlayers(room);
  const i = active.findIndex((p) => p.id === id);
  if (i < 0) return null;
  return active[(i + 1) % active.length].id;
}

function resetCircle(room: Room): void {
  room.passStreak = 0;
  room.players.forEach((p) => {
    p.passed = false;
  });
}

function deal(room: Room): void {
  room.deck = new Deck();
  resetCircle(room);
  room.swapLog = [];
  room.pendingSwap = null;
  room.players.forEach((p) => {
    p.holeCard = null;
    p.looked = p.isBot;
    p.swapHandCount = 0;
    p.swapCommunityCount = 0;
    p.drinks = 0;
  });
  const active = activePlayers(room);
  // 从发牌者下家开始，一人一张手牌
  const start = active.findIndex((p) => p.id === room.dealerId);
  for (let k = 1; k <= active.length; k += 1) {
    const p = active[(start + k) % active.length];
    p.holeCard = room.deck.draw();
  }
  // 最后一张明牌底牌
  room.communityCard = room.deck.draw();
  room.currentPlayerId = active[(start + 1) % active.length].id;
  room.phase = 'playing';
  room.round += 1;
  room.lastActivity = Date.now();
}

export type StartResult = { ok: true } | { ok: false; error: string };

export function setConfig(room: Room, playerId: string, rawConfig: unknown): StartResult {
  if (room.phase !== 'lobby') return { ok: false, error: '开局后不能再改设置' };
  if (playerId !== room.hostId) return { ok: false, error: '只有建房的人能改设置' };
  room.config = sanitizeConfig(rawConfig);
  room.lastActivity = Date.now();
  return { ok: true };
}

/** 改昵称 / 换气泡：昵称仍走重名去重，气泡只存 id，不认识的一律保留原样 */
export function updateProfile(room: Room, playerId: string, raw: { name?: unknown; bubble?: unknown } = {}): StartResult {
  const player = findPlayer(room, playerId);
  if (!player) return { ok: false, error: '玩家不在房间' };
  if (raw.name !== undefined) {
    const name = sanitizeName(raw.name);
    if (name !== player.name) player.name = uniqueName(room, name);
  }
  if (raw.bubble !== undefined) {
    const bubble = String(raw.bubble).replace(/[^a-z]/g, '').slice(0, 12);
    if (bubble) player.bubble = bubble;
  }
  room.lastActivity = Date.now();
  return { ok: true };
}

/** 群聊发一句：前端限制了字数，服务端再截一次，空消息直接丢掉 */
export function addChat(room: Room, playerId: string, rawText: unknown): ChatMsg | null {
  const player = findPlayer(room, playerId);
  if (!player) return null;
  // 换行/连续空格压成一个；按字符而不是 UTF-16 单元截断，别把 emoji 切成半个
  const text = Array.from(String(rawText ?? '').replace(/\s+/g, ' ').trim()).slice(0, CHAT_MAX).join('');
  if (!text) return null;
  room.chatSeq += 1;
  const msg: ChatMsg = { id: room.chatSeq, playerId, name: player.name, bubble: player.bubble, text, ts: Date.now() };
  room.chat.push(msg);
  if (room.chat.length > CHAT_KEEP) room.chat.splice(0, room.chat.length - CHAT_KEEP);
  room.lastActivity = Date.now();
  return msg;
}

export function startGame(room: Room, playerId: string): StartResult {
  if (room.phase !== 'lobby') return { ok: false, error: '已经开过牌了' };
  if (playerId !== room.hostId) return { ok: false, error: '由建房的人发首局' };
  seatWaitingPlayers(room);
  if (activePlayers(room).length < 2) return { ok: false, error: '至少 2 人才能发牌' };
  // 首局由建房者发牌；回到大厅后沿用上局最小者
  if (room.round === 0) room.dealerId = room.hostId;
  room.pendingSeat = null;
  deal(room);
  return { ok: true };
}

export type ActionResult =
  | { ok: true; ended: boolean }
  | { ok: false; error: string };

/** 机器人换手牌概率：牌越弱越愿意换，强牌只小额诈唬，避免整局全是过 */
const BOT_SWAP_CHANCE: Record<HandType, number> = {
  pair: 0.45,
  straight: 0.3,
  flush: 0.15,
  straightFlush: 0.05,
  trips: 0.05,
};

/**
 * 机器人决策：只看自己的手牌和明底牌。
 * 对子 9 以下 70%、对子 45%、顺子 30%、同花 15%、强牌 5% 诈唬；抽到候选牌就收下。
 * roll 可注入，便于测试。
 */
export function botAction(room: Room, playerId: string, roll = Math.random()): ActionType {
  if (room.pendingSwap?.playerId === playerId) return 'swapHandAccept';
  const player = findPlayer(room, playerId);
  if (!player?.isBot || !player.holeCard || !room.communityCard) return 'pass';
  const hand = evaluateHand(player.holeCard, room.communityCard);
  const chance =
    hand.type === 'pair' && hand.ranks[0] <= 9 ? 0.7 : BOT_SWAP_CHANCE[hand.type];
  return roll < chance ? 'swapHand' : 'pass';
}

export function applyAction(room: Room, playerId: string, rawType: unknown): ActionResult {
  const type = rawType as ActionType;
  if (room.phase !== 'playing') return { ok: false, error: '现在不能行动' };
  if (room.currentPlayerId !== playerId) return { ok: false, error: '还没轮到你' };
  if (
    type !== 'swapHand' &&
    type !== 'swapHandAccept' &&
    type !== 'swapCommunity' &&
    type !== 'pass'
  ) {
    return { ok: false, error: '未知动作' };
  }
  const player = findPlayer(room, playerId);
  if (!player) return { ok: false, error: '玩家不在房间' };

  room.lastActivity = Date.now();

  // 抽到候选牌后必须先收下，才能继续其他行动
  if (room.pendingSwap?.playerId === playerId && type !== 'swapHandAccept') {
    return { ok: false, error: '先收下刚抽到的牌' };
  }

  if (type === 'pass') {
    player.passed = true;
    room.passStreak += 1;
    if (room.passStreak >= activePlayers(room).length) {
      room.phase = 'result';
      room.currentPlayerId = null;
      return { ok: true, ended: true };
    }
    room.currentPlayerId = nextIndex(room, playerId);
    return { ok: true, ended: false };
  }

  if (type === 'swapHand') {
    // 只抽一张候选牌交给本人查看，此时不换手牌、不罚酒、不动一圈进度
    room.pendingSwap = { playerId, card: room.deck.draw() };
    return { ok: true, ended: false };
  }

  if (type === 'swapHandAccept') {
    const offer = room.pendingSwap;
    if (!offer || offer.playerId !== playerId) return { ok: false, error: '没有待收下的牌' };
    room.pendingSwap = null;
    const before = player.holeCard as Card;
    player.holeCard = offer.card;
    // 新牌默认没看过；机器人不看牌就没法做决策，直接算看过
    player.looked = player.isBot;
    player.drinks += room.config.base * room.config.swapHandUnits;
    player.swapHandCount += 1;
    room.swapLog.push({
      playerId,
      playerName: player.name,
      type: 'swapHand',
      before,
      after: offer.card,
    });
    // 换牌后当前玩家继续说话，直到「过」；只换自己的手牌，不重置一圈进度
    room.currentPlayerId = playerId;
    return { ok: true, ended: false };
  }

  // 换底牌：即时罚酒、立即生效
  const before = room.communityCard;
  const drawn = room.deck.draw();
  player.drinks += room.config.base * room.config.swapCommunityUnits;
  player.swapCommunityCount += 1;
  room.communityCard = drawn;
  room.swapLog.push({
    playerId,
    playerName: player.name,
    type: 'swapCommunity',
    before: before as Card,
    after: drawn,
  });
  // 换牌后当前玩家继续说话，直到「过」；同时重置一圈进度
  resetCircle(room);
  room.currentPlayerId = playerId;
  return { ok: true, ended: false };
}

/** 看牌只改公开状态：不推进回合、不重置倒计时，重复上报不再广播 */
export function markLooked(room: Room, playerId: string): boolean {
  const player = findPlayer(room, playerId);
  if (room.phase !== 'playing' || !player || player.spectating || !player.holeCard) return false;
  if (player.looked) return false;
  player.looked = true;
  room.lastActivity = Date.now();
  return true;
}

function computeResult(room: Room): ResultPayload {
  const entries = activePlayers(room).map((p) => ({
    player: {
      id: p.id,
      name: p.name,
      swapHandCount: p.swapHandCount,
      swapCommunityCount: p.swapCommunityCount,
      drinks: p.drinks,
    },
    hand: evaluateHand(p.holeCard as Card, room.communityCard as Card),
  }));

  const res = settle(entries, room.config);

  // 结算行按牌力从小到大给（详情列表就按这个顺序读），座位图另按座位号摆
  const ordered = [...res.rows].sort((a, b) => compareHands(a.hand, b.hand));
  const rows: ResultRow[] = ordered.map((row) => {
    const hand = row.hand;
    const player = room.players.find((p) => p.id === row.playerId);
    return {
      playerId: row.playerId,
      name: row.name,
      seat: player?.seat ?? 0,
      hole: hand.hole,
      community: hand.community,
      fantasy: hand.fantasy,
      type: hand.type,
      typeLabel: handTypeLabel(hand),
      ranks: hand.ranks,
      isMin: row.isMin,
      mult: row.mult,
      swapHandCount: player?.swapHandCount ?? 0,
      swapCommunityCount: player?.swapCommunityCount ?? 0,
      swapCups: row.swapCups,
      minCups: row.minCups,
      bonus: row.bonus,
      total: row.total,
    };
  });

  // 按局号去重：重连/加入重放结算不会重复记一局
  if (room.history[room.history.length - 1]?.round !== room.round) {
    const settled = rows.map((r) => ({
      playerId: r.playerId,
      name: r.name,
      typeLabel: r.typeLabel,
      total: r.total,
    }));
    room.history.push({ roomId: room.id, round: room.round, at: Date.now(), rows: settled });
    if (room.history.length > 50) room.history.splice(0, room.history.length - 50);
    saveRound(room.id, room.round, settled, {
      config: room.config,
      dealerId: room.dealerId ?? room.hostId,
      communityCard: room.communityCard,
      trips: res.trips,
      straightFlushes: res.straightFlushes,
      rows,
      swapLog: room.swapLog,
    });
  }

  return {
    roomId: room.id,
    base: room.config.base,
    multipliers: room.config.multipliers,
    swapHandUnits: room.config.swapHandUnits,
    swapCommunityUnits: room.config.swapCommunityUnits,
    communityCard: room.communityCard as Card,
    trips: res.trips,
    straightFlushes: res.straightFlushes,
    // 首局房主发；结算后由本局最小的玩家发，下一局从其下家开始
    nextDealerId: res.mins[0]?.playerId ?? room.hostId,
    dealerId: room.dealerId ?? room.hostId,
    order: activePlayers(room).map((p) => p.id),
    rows,
    round: room.round,
  };
}

export function getResult(room: Room): ResultPayload {
  return computeResult(room);
}

/** 结算页直接发下一局：发牌者顺延为上局最小者 */
export function nextRound(room: Room, playerId: string): StartResult {
  if (room.phase !== 'result') return { ok: false, error: '还没开牌' };
  if (playerId !== room.hostId) return { ok: false, error: '由房主发下一局' };
  room.dealerId = computeResult(room).nextDealerId;
  room.lastActivity = Date.now();
  seatWaitingPlayers(room);
  deal(room);
  return { ok: true };
}

/** 结算后回到大厅：可换座、调设置，再由房主发下一局 */
export function backToLobby(room: Room, playerId: string): StartResult {
  if (room.phase !== 'result') return { ok: false, error: '还没开牌' };
  if (playerId !== room.hostId) return { ok: false, error: '由房主回到大厅' };
  // 下一局由本局最小的玩家发牌，deal 从其下家开始
  room.dealerId = computeResult(room).nextDealerId;
  room.phase = 'lobby';
  room.pendingSeat = null;
  // 有空座的观战者入座；满员时继续等待，不参与牌局。
  seatWaitingPlayers(room);
  room.lastActivity = Date.now();
  return { ok: true };
}

export function buildState(room: Room, viewerId: string, reason: StateReason): StatePayload {
  const me = findPlayer(room, viewerId);
  const mine =
    me && !me.spectating && me.holeCard && room.communityCard
      ? evaluateHand(me.holeCard, room.communityCard)
      : null;
  return {
    roomId: room.id,
    reason,
    phase: room.phase,
    config: room.config,
    hostId: room.hostId,
    dealerId: room.dealerId,
    currentPlayerId: room.currentPlayerId,
    passStreak: room.passStreak,
    communityCard: room.communityCard,
    myHand: me?.holeCard ?? null,
    spectating: me?.spectating ?? false,
    canStart: viewerId === room.hostId && room.phase === 'lobby' && activePlayers(room).length >= 2,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      passed: p.passed,
      looked: p.looked,
      swapHandCount: p.swapHandCount,
      swapCommunityCount: p.swapCommunityCount,
      drinks: p.drinks,
      isBot: p.isBot,
      spectating: p.spectating,
      seat: p.seat,
      bubble: p.bubble,
    })),
    swapLog: room.swapLog.filter(
      (e) => e.type === 'swapCommunity' || e.playerId === viewerId
    ),
    offeredCard: room.pendingSwap?.playerId === viewerId ? room.pendingSwap.card : null,
    myBest: mine ? { label: handTypeLabel(mine), fantasy: mine.fantasy } : null,
    turnDeadline: room.turnDeadline,
    seatRequest: room.phase === 'lobby' ? room.pendingSeat : null,
  };
}

export function markConnected(
  room: Room,
  playerId: string,
  socketId: string,
  connected: boolean
): boolean {
  const player = findPlayer(room, playerId);
  if (!player) return false;
  player.socketId = connected ? socketId : null;
  player.connected = connected;
  room.lastActivity = Date.now();
  return true;
}

export function removeRoom(roomId: string): void {
  rooms.delete(roomId);
}

/** 后台只读快照：遍历全部房间，摊开手牌与最优牌型（玩家视角看不到） */
export function adminSnapshot(): AdminSnapshot {
  const all = [...rooms.values()];
  const saved = loadRounds() as unknown as AdminRound[];
  const historyOf = (roomId: string): AdminRound[] => saved.filter((h) => h.roomId === roomId);
  const view: AdminRoom[] = all.map((room) => ({
    id: room.id,
    phase: room.phase,
    round: room.round,
    hostName: findPlayer(room, room.hostId)?.name ?? '—',
    dealerName: findPlayer(room, room.dealerId ?? '')?.name ?? '—',
    currentName: findPlayer(room, room.currentPlayerId ?? '')?.name ?? '—',
    createdAt: room.createdAt,
    lastActivity: room.lastActivity,
    config: room.config,
    community: room.communityCard,
    players: room.players.map((p) => {
      const best =
        p.holeCard && room.communityCard ? evaluateHand(p.holeCard, room.communityCard) : null;
      return {
        id: p.id,
        name: p.name,
        seat: p.seat,
        connected: p.connected,
        isBot: p.isBot,
        spectating: p.spectating,
        hole: p.holeCard,
        best: best ? { label: handTypeLabel(best), fantasy: best.fantasy } : null,
        drinks: p.drinks,
        swapHandCount: p.swapHandCount,
        swapCommunityCount: p.swapCommunityCount,
      };
    }),
    swapLog: room.swapLog,
    history: historyOf(room.id),
  }));
  // 已关闭房间的历史也计入总量
  const cups = saved.reduce((s, h) => s + h.rows.reduce((x, row) => x + row.total, 0), 0);
  return {
    at: Date.now(),
    rooms: view,
    history: saved,
    totals: {
      rooms: view.length,
      players: view.reduce((s, r) => s + r.players.filter((p) => !p.isBot).length, 0),
      rounds: saved.length,
      cups: Math.round(cups * 100) / 100,
    },
  };
}

/** 后台关房：返回被踢的 socket id，交给 index.ts 通知客户端并清定时器 */
export function closeRoom(roomId: string): string[] {
  const room = findRoom(roomId);
  if (!room) return [];
  const sockets = room.players.map((p) => p.socketId).filter((id): id is string => !!id);
  removeRoom(roomId);
  return sockets;
}

export function sweepRooms(maxIdleMs = 6 * 60 * 60 * 1000): void {
  const now = Date.now();
  for (const [id, room] of rooms) {
    if (now - room.lastActivity > maxIdleMs) rooms.delete(id);
  }
}
