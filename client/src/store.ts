import { reactive } from 'vue';
import { io } from 'socket.io-client';
import { Card, GameConfig, Phase, PlayerRow, ResultPayload, StatePayload, SwapEntry } from './types';

export type Screen = 'entry' | 'lobby' | 'table' | 'result';
export type ActionType = 'swapHand' | 'swapCommunity' | 'pass';

const SESSION_KEY = 'card-dream-session';

interface Session {
  roomId: string;
  playerId: string;
  name: string;
}

function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

function writeSession(s: Session): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    /* 隐私模式下忽略 */
  }
}

function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

const cachedName =
  (() => {
    try {
      return localStorage.getItem('card-dream-name') || '';
    } catch {
      return '';
    }
  })();

export const S = reactive({
  screen: 'entry' as Screen,
  connected: false,
  reconnecting: false,

  roomId: '',
  playerId: '',
  name: cachedName,

  config: { base: 0.5, multipliers: [6] } as GameConfig,
  hostId: '',
  dealerId: '',
  currentPlayerId: '',
  passStreak: 0,
  phase: 'lobby' as Phase,
  players: [] as PlayerRow[],

  community: null as Card | null,
  lastCommunity: null as Card | null,
  myHand: null as Card | null,
  spectating: false,

  canStart: false,
  swapLog: [] as SwapEntry[],
  qrDataUrl: '',
  joinUrl: '',

  lastReason: '',
  lastAction: { seq: 0, type: '', at: 0 },

  result: null as ResultPayload | null,
  showdown: false,

  pending: null as null | 'swapHand' | 'swapCommunity',
  handUnseen: false,

  soundOn: true,
  toast: '',
});

let toastTimer: number | undefined;

export function toast(message: string): void {
  S.toast = message;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    S.toast = '';
  }, 1900);
}

export const playerById = (id: string): PlayerRow | undefined =>
  S.players.find((p) => p.id === id);

export const isMyTurn = (): boolean =>
  S.phase === 'playing' && !S.spectating && Boolean(S.playerId) && S.currentPlayerId === S.playerId;

export const isHost = (): boolean => Boolean(S.playerId) && S.hostId === S.playerId;

export const canNextRound = (): boolean =>
  Boolean(S.result) && (S.result!.nextDealerId === S.playerId || S.hostId === S.playerId);

function applyState(p: StatePayload): void {
  const prevCommunity = S.community;
  S.roomId = p.roomId;
  S.phase = p.phase;
  S.config = p.config;
  S.hostId = p.hostId;
  S.dealerId = p.dealerId ?? '';
  S.currentPlayerId = p.currentPlayerId ?? '';
  S.passStreak = p.passStreak;
  S.community = p.communityCard;
  S.myHand = p.myHand;
  S.spectating = p.spectating;
  S.canStart = p.canStart;
  S.players = p.players;
  S.swapLog = p.swapLog;
  S.lastReason = p.reason;
  S.lastCommunity = prevCommunity;
  S.lastAction = { seq: S.lastAction.seq + 1, type: p.reason, at: Date.now() };
  if (p.reason === 'start' || p.reason === 'next') S.handUnseen = false;

  if (p.phase === 'lobby') {
    S.screen = 'lobby';
    S.result = null;
    S.showdown = false;
  } else if (p.phase === 'playing') {
    S.screen = 'table';
    S.result = null;
    S.showdown = false;
  } else if (p.phase === 'result' && (S.screen === 'entry' || p.reason === 'joined')) {
    // 重连/中途加入已开牌的局，先落到牌桌，等 result 再切结算
    S.screen = 'table';
  }
}

function bindRoom(roomId: string, playerId: string, joinUrl?: string, qr?: string): void {
  S.roomId = roomId;
  S.playerId = playerId;
  if (joinUrl) S.joinUrl = joinUrl;
  if (qr) S.qrDataUrl = qr;
  writeSession({ roomId, playerId, name: S.name });
}

export const socket = io({ autoConnect: false, reconnectionDelay: 600, reconnectionDelayMax: 3000 });

socket.on('connect', () => {
  S.connected = true;
  S.reconnecting = false;
  if (S.roomId && S.playerId) {
    socket.emit('room:resume', { roomId: S.roomId, playerId: S.playerId });
  }
});

socket.on('disconnect', () => {
  S.connected = false;
  if (S.screen !== 'entry') S.reconnecting = true;
});

socket.on('connect_error', () => {
  S.reconnecting = S.screen !== 'entry';
  toast('连不上服务器，检查同一 WiFi');
});

socket.on('room:created', (p: { roomId: string; playerId: string; joinUrl: string; qrDataUrl: string; config: GameConfig }) => {
  bindRoom(p.roomId, p.playerId, p.joinUrl, p.qrDataUrl);
  S.config = p.config;
  S.screen = 'lobby';
});

socket.on('room:joined', (p: { roomId: string; playerId: string; joinUrl: string; qrDataUrl: string; config: GameConfig }) => {
  bindRoom(p.roomId, p.playerId, p.joinUrl, p.qrDataUrl);
  S.config = p.config;
  S.screen = 'lobby';
});

socket.on('room:resumed', (p: { roomId: string; playerId: string; joinUrl: string; qrDataUrl: string; config: GameConfig }) => {
  bindRoom(p.roomId, p.playerId, p.joinUrl, p.qrDataUrl);
  S.config = p.config;
});

socket.on('game:state', (p: StatePayload) => applyState(p));

socket.on('game:result', (p: ResultPayload) => {
  S.result = p;
  if (S.lastReason === 'resumed' || S.lastReason === 'joined') {
    // 重连/中途加入结算局，直接看结果，不重播开牌演出
    S.showdown = false;
    S.screen = 'result';
    return;
  }
  if (S.screen === 'result') return;
  S.showdown = true;
});

socket.on('room:error', (p: { message: string }) => {
  toast(p.message);
  if (S.screen === 'entry') {
    clearSession();
    S.roomId = '';
    S.playerId = '';
  }
});

export function finishShowdown(): void {
  S.showdown = false;
  S.screen = 'result';
}

export function createRoom(name: string): void {
  S.name = name;
  try {
    localStorage.setItem('card-dream-name', name);
  } catch {
    /* ignore */
  }
  socket.emit('room:create', { name });
}

export function addBot(): void {
  socket.emit('room:bot');
}

export function joinRoom(name: string, roomId: string): void {
  S.name = name;
  try {
    localStorage.setItem('card-dream-name', name);
  } catch {
    /* ignore */
  }
  socket.emit('room:join', { roomId, name });
}

export function updateConfig(config: GameConfig): void {
  socket.emit('room:config', config);
}

export function startGame(): void {
  socket.emit('game:start');
}

export function act(type: ActionType): void {
  socket.emit('game:action', { type });
}

export function nextRound(): void {
  socket.emit('game:next');
}

export function leaveRoom(): void {
  socket.emit('room:leave');
  clearSession();
  S.screen = 'entry';
  S.roomId = '';
  S.playerId = '';
  S.players = [];
  S.swapLog = [];
  S.community = null;
  S.myHand = null;
  S.spectating = false;
  S.result = null;
  S.showdown = false;
  S.qrDataUrl = '';
  S.joinUrl = '';
  S.reconnecting = false;
}

/** 页面加载时尝试恢复上一次的房间，重连失败会自动回进房页 */
export function restoreSession(): void {
  const s = readSession();
  if (s) {
    S.roomId = s.roomId;
    S.playerId = s.playerId;
    if (s.name) S.name = s.name;
  }
}

restoreSession();
socket.connect();
