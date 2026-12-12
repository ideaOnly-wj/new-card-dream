import { reactive } from 'vue';
import { io } from 'socket.io-client';
import { syncAnimals } from './cards';
import { Card, ChatMsg, GameConfig, Phase, PlayerRow, ResultPayload, StatePayload, SwapEntry } from './types';

export type Screen = 'entry' | 'lobby' | 'table' | 'result';
export type ActionType = 'swapHand' | 'swapHandAccept' | 'swapCommunity' | 'pass';
export type Theme =
  | 'emerald' | 'wine' | 'night' | 'violet' | 'amber' | 'teal'
  | 'aurora' | 'neon' | 'molten';

export const THEMES: Theme[] = [
  'emerald', 'wine', 'night', 'violet', 'amber', 'teal',
  'aurora', 'neon', 'molten',
];
export const THEME_LABEL: Record<Theme, string> = {
  emerald: '翡翠绿',
  wine: '酒红',
  night: '午夜蓝',
  violet: '紫罗兰',
  amber: '琥珀',
  teal: '墨玉青',
  aurora: '极光',
  neon: '霓虹',
  molten: '熔金',
};
const THEME_BG: Record<Theme, string> = {
  emerald: '#07130f',
  wine: '#1a0709',
  night: '#060b1a',
  violet: '#10091c',
  amber: '#1a1206',
  teal: '#05161a',
  aurora: '#05101c',
  neon: '#14061c',
  molten: '#1a0a05',
};

const SESSION_KEY = 'card-dream-session';
const THEME_KEY = 'card-dream-theme';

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
  /** 进房页正在提交的动作，收到房间响应或报错时清空 */
  entering: '' as '' | 'create' | 'join',
  connected: false,
  reconnecting: false,

  roomId: '',
  playerId: '',
  name: cachedName,

  config: {
    base: 1,
    multipliers: [6],
    swapHandUnits: 1,
    swapCommunityUnits: 2,
    countdown: false,
  } as GameConfig,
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
  /** 群聊：最近 50 条，进牌桌时按需拉一次历史 */
  chat: [] as ChatMsg[],
  /** 没看过的群聊条数，显示在「聊天」按钮角标上 */
  chatUnread: 0,
  /** 最新一条群聊：seq 递增触发说话人头顶的气泡 */
  lastChat: { id: '', text: '', seq: 0 },
  seatRequest: null as { fromId: string; toId: string } | null,
  qrDataUrl: '',
  joinUrl: '',

  lastReason: '',
  lastAction: { seq: 0, type: '', at: 0 },

  result: null as ResultPayload | null,
  showdown: false,

  pending: null as null | 'swapHand' | 'swapCommunity' | 'pass',
  offeredCard: null as Card | null,
  myBest: null as { label: string; fantasy: Card } | null,
  confirmLeave: false,
  rulesOpen: false,
  profileOpen: false,

  /** 今晚累计杯数（按结算局号去重），记录本局开始前的累计 + 当前本轮 drinks 即为今晚总量 */
  nightCups: {} as Record<string, number>,
  nightRound: 0,

  fast: (() => {
    try {
      return localStorage.getItem('card-dream-fast') === '1';
    } catch {
      return false;
    }
  })(),

  soundOn: (() => {
    try {
      return localStorage.getItem('card-dream-sound') === '1';
    } catch {
      return false;
    }
  })(),

  theme: (() => {
    try {
      const t = localStorage.getItem(THEME_KEY);
      return THEMES.includes(t as Theme) ? (t as Theme) : 'emerald';
    } catch {
      return 'emerald' as Theme;
    }
  })(),
  turnDeadline: 0,
  toast: '',
});

/** 静音状态跨刷新保持 */
export function setSound(on: boolean): void {
  S.soundOn = on;
  try {
    localStorage.setItem('card-dream-sound', on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

/** 切换主题：写入 <html data-theme> 驱动 CSS 变量，跨刷新保持 */
export function setTheme(theme: Theme): void {
  S.theme = theme;
  document.documentElement.dataset.theme = theme;
  // 浏览器地址栏配色跟随主题
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BG[theme]);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    /* ignore */
  }
}

setTheme(S.theme);

let toastTimer: number | undefined;

export function toast(message: string): void {
  S.toast = message;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    S.toast = '';
  }, 1900);
}

/** 断网时 socket 会排队 emit，5s 无响应就放开按钮，避免卡死在进房页 */
function startEntering(action: 'create' | 'join'): void {
  S.entering = action;
  window.setTimeout(() => {
    if (S.entering === action) S.entering = '';
  }, 5000);
}

export const playerById = (id: string): PlayerRow | undefined =>
  S.players.find((p) => p.id === id);

export const isMyTurn = (): boolean =>
  S.phase === 'playing' && !S.spectating && Boolean(S.playerId) && S.currentPlayerId === S.playerId;

export const isHost = (): boolean => Boolean(S.playerId) && S.hostId === S.playerId;

export const canNextRound = (): boolean => Boolean(S.result) && isHost();

function applyState(p: StatePayload): void {
  const prevCommunity = S.community;
  // 超时广播时 currentPlayerId 已切到下一位，先留住是谁超的
  const prevCurrent = S.currentPlayerId;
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
  syncAnimals(p.players);
  S.swapLog = p.swapLog;
  S.seatRequest = p.seatRequest;
  S.offeredCard = p.offeredCard;
  S.myBest = p.myBest;
  S.lastReason = p.reason;
  S.lastCommunity = prevCommunity;
  S.lastAction = { seq: S.lastAction.seq + 1, type: p.reason, at: Date.now() };
  S.turnDeadline = p.turnDeadline ?? 0;
  if (p.reason === 'timeout') {
    const who = playerById(prevCurrent);
    if (!who) toast('超时未操作，已自动处理');
    else toast(who.id === S.playerId ? '你超时了，已自动处理' : `${who.name} 超时，已自动处理`);
  }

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
  // 邀请参数只用一次：进过房就抹掉，否则离开房间回到进房页会被自动再拉进去
  if (new URLSearchParams(location.search).has('r')) {
    history.replaceState(null, '', location.pathname + location.hash);
  }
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
  S.reconnecting = true;
});

// 断线只在顶部「重连中…」常驻一条，不再重复弹 toast
socket.on('connect_error', () => {
  S.reconnecting = true;
});

socket.on('room:created', (p: { roomId: string; playerId: string; joinUrl: string; qrDataUrl: string; config: GameConfig }) => {
  S.entering = '';
  bindRoom(p.roomId, p.playerId, p.joinUrl, p.qrDataUrl);
  S.config = p.config;
  S.screen = 'lobby';
});

socket.on('room:joined', (p: { roomId: string; playerId: string; joinUrl: string; qrDataUrl: string; config: GameConfig }) => {
  S.entering = '';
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
  // 同一局会因加入/重连重复下发，按局号只累计一次
  if (p.round !== S.nightRound) {
    S.nightRound = p.round;
    for (const row of p.rows) {
      S.nightCups[row.playerId] = Math.round(((S.nightCups[row.playerId] ?? 0) + row.total) * 100) / 100;
    }
  }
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
  S.entering = '';
  toast(p.message);
  if (S.screen === 'entry') {
    clearSession();
    S.roomId = '';
    S.playerId = '';
  }
});

/** 群聊：存一份给记录面板，同时让说话的人头顶冒一句 */
socket.on('room:chat', (p: ChatMsg) => {
  S.chat = [...S.chat, p].slice(-50);
  S.lastChat = { id: p.playerId, text: p.text, seq: S.lastChat.seq + 1 };
  if (p.playerId !== S.playerId) S.chatUnread += 1;
});

/** 有人改了昵称或气泡：就地更新那一行，不重发整桌状态 */
socket.on('room:profile', (p: { playerId: string; name: string; bubble: string }) => {
  const row = S.players.find((x) => x.id === p.playerId);
  if (row) {
    row.name = p.name;
    row.bubble = p.bubble;
  }
  if (p.playerId === S.playerId) S.name = p.name;
});

// 被房主移出房间：本地清干净，回进房页
socket.on('room:kicked', (p: { message?: string } = {}) => {
  toast(p.message || '你已被房主移出房间');
  resetLocalRoom();
  S.screen = 'entry';
});

export function finishShowdown(): void {
  S.showdown = false;
  S.screen = 'result';
}

async function roomClientInfo(): Promise<Record<string, unknown>> {
  const nav = navigator as Navigator & {
    userAgentData?: {
      mobile?: boolean;
      platform?: string;
      getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platformVersion?: string }>;
    };
  };
  const uaData = nav.userAgentData;
  const high = uaData?.getHighEntropyValues
    ? await uaData.getHighEntropyValues(['model', 'platformVersion']).catch(() => ({}))
    : {};
  const ua = navigator.userAgent;
  const androidModel = ua.match(/Android[^;)]*;\s*([^;)]+)/i)?.[1]?.trim();
  const model = high?.model || androidModel || (/iPhone/i.test(ua) ? 'iPhone' : /iPad/i.test(ua) ? 'iPad' : '未知设备');
  return {
    model,
    platform: [uaData?.platform || navigator.platform, high?.platformVersion].filter(Boolean).join(' '),
    mobile: uaData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(ua),
    browser: ua,
    screen: `${screen.width}×${screen.height}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    language: navigator.language,
  };
}

export function createRoom(name: string): void {
  S.name = name;
  try {
    localStorage.setItem('card-dream-name', name);
  } catch {
    /* ignore */
  }
  startEntering('create');
  void roomClientInfo().then((clientInfo) => socket.emit('room:create', { name, clientInfo }));
}

export function addBot(): void {
  socket.emit('room:bot');
}

/** 减一个机器人 */
export function removeBot(): void {
  socket.emit('room:kick', {});
}

/** 把某个玩家（真人或机器人）移出房间 */
export function kickPlayer(targetId: string): void {
  socket.emit('room:kick', { targetId });
}

/** 申请和某个玩家换座；房主发起即生效，其他玩家发起等房主批准 */
export function requestSeatSwap(targetId: string): void {
  socket.emit('room:seatRequest', { targetId });
}

/** 房主批准(true)或拒绝(false)换座申请 */
export function resolveSeatSwap(approve: boolean): void {
  socket.emit('room:seatResolve', { approve });
}

/** 房主直接摆座位：把 aId 和 bId 两个人互换 */
export function hostSwapSeats(aId: string, bId: string): void {
  socket.emit('room:seatSwap', { aId, bId });
}

/** 房主把身份转让给另一位真人玩家 */
export function transferHost(targetId: string): void {
  socket.emit('room:transferHost', { targetId });
}

export function joinRoom(name: string, roomId: string): void {
  S.name = name;
  try {
    localStorage.setItem('card-dream-name', name);
  } catch {
    /* ignore */
  }
  startEntering('join');
  void roomClientInfo().then((clientInfo) => socket.emit('room:join', { roomId, name, clientInfo }));
}

export function updateConfig(config: GameConfig): void {
  S.config = config;
  socket.emit('room:config', config);
}

export function startGame(): void {
  socket.emit('game:start');
}

export function act(type: ActionType): void {
  socket.emit('game:action', { type });
}

/** 我真的看了手牌：只有看过才上报，服务端会告诉全场 */
export function markLooked(): void {
  socket.emit('game:look');
}

/** 单条群聊字数上限，与 server/rooms.ts 的 CHAT_MAX 保持一致 */
export const CHAT_MAX = 40;

export function sendChat(text: string): void {
  socket.emit('room:chat', { text });
}

/** 打开记录面板时拉一次历史；平时靠 room:chat 增量追加，不占 game:state */
export function loadChat(): void {
  socket.emit('chat:history', (list: ChatMsg[]) => {
    // 拉历史期间可能刚好有增量到达，按 id 合并而不是整表覆盖
    const history = Array.isArray(list) ? list : [];
    const seen = new Set(history.map((m) => m.id));
    S.chat = [...history, ...S.chat.filter((m) => !seen.has(m.id))].sort((a, b) => a.id - b.id).slice(-50);
    S.chatUnread = 0;
  });
}

/** 随机昵称池：进房页和个人设置共用 */
const NICKNAMES = [
  '阿伟', '靓仔', '铁柱', '翠花', '二狗', '狗剩', '大聪明', '老六',
  '酒神', '赌圣', '豹子头', '同花顺', '至尊宝', '黑桃K', '红桃A',
  '摆烂王', '干饭人', '摸鱼达人', '散财童子', '逢赌必赢', '再来一瓶',
  '酒蒙子', '千杯不醉', '一杯倒', '醉酒当歌', '醉拳大师', '深夜酒鬼',
  '牌桌战神', '诈唬之王', '稳如老狗', '赌神发哥', '梭哈侠', '豹子专业户',
  '三分醉意', '对子先生', '顺子小姐', '同花顺子', '清一色', '杠上开花',
  '哈哈哈', '笑面虎', '铁公鸡', '小气鬼', '大冤种', '带孝子',
  '全村希望', '气质拿捏', '人气王', '显眼包', '社牛症', '搞笑男',
  '困得要命', '熬夜冠军', '起床困难户', '脑袋空空', '发呆大师', '走神达人',
  '退休干部', '佛系青年', '与世无争', '养生达人', '保温杯泡枸杞',
];

/** 随机昵称：连点不会抽到当前这个，免得看着像没反应 */
export function randomNickname(current = ''): string {
  const pool = NICKNAMES.filter((n) => n !== current);
  return pool[Math.floor(Math.random() * pool.length)] ?? NICKNAMES[0];
}

/** 改昵称 + 个性化气泡：名字存本地，气泡跟着玩家走，同桌都能看到 */
export function saveProfile(name: string, bubble: string): void {
  S.name = name;
  // 会话里也存一份，刷新后进房页的昵称不会回退成旧名字
  if (S.roomId && S.playerId) writeSession({ roomId: S.roomId, playerId: S.playerId, name });
  try {
    localStorage.setItem('card-dream-name', name);
  } catch {
    /* ignore */
  }
  // 还没进房（进房页改昵称）时服务端没有座位，发了只会收到报错
  if (S.roomId && S.playerId) socket.emit('room:profile', { name, bubble });
}

/** 结算页直接发下一局（发牌者顺延为上局最小者） */
export function nextRound(): void {
  socket.emit('game:next');
}

/** 结算后回到大厅，再由房主发下一局 */
export function backToLobby(): void {
  socket.emit('game:lobby');
}

export function askLeave(): void {
  S.confirmLeave = true;
}

export function leaveRoom(): void {
  S.confirmLeave = false;
  socket.emit('room:leave');
  resetLocalRoom();
  S.screen = 'entry';
}

/** 清掉本地房间态（主动离开或被移出都走这里） */
function resetLocalRoom(): void {
  clearSession();
  S.confirmLeave = false;
  S.rulesOpen = false;
  S.roomId = '';
  S.playerId = '';
  S.players = [];
  S.swapLog = [];
  S.chat = [];
  S.chatUnread = 0;
  S.seatRequest = null;
  S.offeredCard = null;
  S.myBest = null;
  S.nightCups = {};
  S.nightRound = 0;
  S.community = null;
  S.myHand = null;
  S.spectating = false;
  S.result = null;
  S.showdown = false;
  S.qrDataUrl = '';
  S.joinUrl = '';
  S.reconnecting = false;
  S.phase = 'lobby';
  S.hostId = '';
  S.dealerId = '';
  S.currentPlayerId = '';
  S.passStreak = 0;
  S.canStart = false;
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

/** 后台看板不占座位：/admin 下不恢复会话、不连 socket */
if (location.pathname.replace(/\/$/, '') !== '/admin') {
  restoreSession();
  socket.connect();
}
