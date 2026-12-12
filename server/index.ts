import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { isIP } from 'node:net';
import express from 'express';
import { Server, Socket } from 'socket.io';
import QRCode from 'qrcode';
import { changePassword, loadBusinessLogs, loadRoomAccessLogs, logAdminAction, logBusinessEvent, logRoomAccess } from './adminDb';
import {
  checkLogin,
  clearFailures,
  clientIp,
  ensureAdmin,
  issueSession,
  lockRemaining,
  noteFailure,
  readToken,
  revokeAllSessions,
  requireAdmin,
  revokeSession,
} from './adminAuth';
import {
  addBot,
  applyAction,
  addChat,
  adminSnapshot,
  botAction,
  buildState,
  closeRoom,
  createRoom,
  findPlayer,
  findRoom,
  getResult,
  hostSwapSeats,
  joinRoom,
  leaveRoom,
  markConnected,
  markLooked,
  nextRound,
  backToLobby,
  removePlayer,
  requestSeatSwap,
  resolveSeatSwap,
  setConfig,
  startGame,
  sweepRooms,
  transferHost,
  updateProfile,
  StateReason,
  Room,
} from './rooms';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  pingTimeout: 20000,
});

function log(level: 'info' | 'warn' | 'error', event: string, details: Record<string, unknown> = {}): void {
  console[level](JSON.stringify({ at: new Date().toISOString(), level, event, ...details }));
}

app.use((req, res, next) => {
  const startedAt = Date.now();
  res.on('finish', () => {
    if (res.statusCode >= 400) {
      log('warn', 'http.request.failed', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    }
  });
  next();
});

const clientDir = path.resolve(__dirname, '../dist-client');

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, at: Date.now() });
});

// 后台鉴权：账号密码在 SQLite（data/admin.db），登录发 HttpOnly cookie
ensureAdmin();
app.use(express.json());
app.post('/api/admin/login', (req, res) => {
  const ip = clientIp(req);
  const wait = lockRemaining(ip);
  if (wait > 0) {
    res.status(429).json({ error: `尝试次数太多，${Math.ceil(wait / 60000)} 分钟后再试` });
    return;
  }
  const { user, password } = req.body ?? {};
  if (!checkLogin(user, password)) {
    noteFailure(ip);
    res.status(401).json({ error: '账号或密码不对' });
    return;
  }
  clearFailures(ip);
  const { cookie } = issueSession();
  res.setHeader('Set-Cookie', cookie);
  logAdminAction('login', null, ip);
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  revokeSession(readToken(req));
  res.setHeader('Set-Cookie', 'admin_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
  res.json({ ok: true });
});

app.post('/api/admin/password', requireAdmin, (req, res) => {
  const { oldPassword, newPassword } = req.body ?? {};
  if (!changePassword(oldPassword, newPassword)) {
    res.status(400).json({ error: '旧密码不对，或新密码需 4-64 位' });
    return;
  }
  revokeAllSessions();
  logAdminAction('password.change', null, clientIp(req));
  res.json({ ok: true });
});

// 后台看板：只读快照，含上帝视角手牌；关房要先通知客户端再清定时器
app.get('/api/admin/snapshot', requireAdmin, (_req, res) => {
  res.json({ ...adminSnapshot(), businessLogs: loadBusinessLogs(), roomAccessLogs: loadRoomAccessLogs() });
});

app.post('/api/admin/close/:id', requireAdmin, (req, res) => {
  const roomId = req.params.id;
  if (!findRoom(roomId)) {
    res.status(404).json({ error: '房间不存在或已关闭' });
    return;
  }
  const sockets = closeRoom(roomId);
  for (const id of sockets) {
    io.to(id).emit('room:kicked', { message: '房间已被后台关闭' });
    const bind = io.sockets.sockets.get(id)?.data as SocketBinding | undefined;
    if (bind) {
      bind.roomId = undefined;
      bind.playerId = undefined;
    }
  }
  clearBotTimer(roomId);
  clearTurnTimer(roomId);
  logAdminAction('room.close', roomId, clientIp(req));
  res.json({ ok: true });
});

if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/socket.io')) return;
    res.sendFile(path.join(clientDir, 'index.html'));
  });
}

function joinUrlFor(room: Room, hostHeader?: string): string {
  const host = hostHeader || `localhost:${PORT}`;
  return `http://${host}/?r=${room.id}`;
}

async function qrDataUrl(url: string): Promise<string> {
  try {
    return await QRCode.toDataURL(url, {
      margin: 1,
      width: 360,
      color: { dark: '#0b2620', light: '#ffffff' },
    });
  } catch {
    return '';
  }
}

const botTimers = new Map<string, NodeJS.Timeout>();
const turnTimers = new Map<string, NodeJS.Timeout>();

/** 真人回合上限：在线 30s、掉线 10s、有待收下的牌 60s（来不及看牌就自动收会误罚酒） */
const TURN_MS = 30_000;
const OFFLINE_TURN_MS = 10_000;
const PENDING_TURN_MS = 60_000;

function clearBotTimer(roomId: string): void {
  const timer = botTimers.get(roomId);
  if (timer) clearTimeout(timer);
  botTimers.delete(roomId);
}

function clearTurnTimer(roomId: string): void {
  const timer = turnTimers.get(roomId);
  if (timer) clearTimeout(timer);
  turnTimers.delete(roomId);
}

/** 每轮广播前重排：轮到真人就开始倒计时，超时自动过牌（有待收下的牌则自动收下） */
function scheduleTurn(room: Room): void {
  clearTurnTimer(room.id);
  room.turnDeadline = null;
  if (!room.config.countdown) return;
  const current =
    room.phase === 'playing' && room.currentPlayerId ? findPlayer(room, room.currentPlayerId) : undefined;
  if (!current || current.isBot) return;

  const pending = room.pendingSwap?.playerId === current.id;
  const ms = pending ? PENDING_TURN_MS : current.connected ? TURN_MS : OFFLINE_TURN_MS;
  room.turnDeadline = Date.now() + ms;
  turnTimers.set(
    room.id,
    setTimeout(() => {
      turnTimers.delete(room.id);
      if (!findRoom(room.id) || room.phase !== 'playing') return;
      const me = findPlayer(room, current.id);
      if (!me || room.currentPlayerId !== me.id) return;
      const res = applyAction(room, me.id, pending ? 'swapHandAccept' : 'pass');
      if (!res.ok) return;
      broadcastState(room, 'timeout');
      if (res.ended) broadcastResult(room);
    }, ms)
  );
}

function broadcastState(room: Room, reason: StateReason): void {
  // 看牌不改变回合，重排倒计时会让「反复看牌」无限延长自己的时间
  if (reason !== 'look') scheduleTurn(room);
  for (const p of room.players) {
    if (!p.socketId) continue;
    io.to(p.socketId).emit('game:state', buildState(room, p.id, reason));
  }
  // 机器人轮到说话时自动行动：弱牌会换手牌，避免单机试玩看不到换牌
  const botId = room.phase === 'playing' ? room.currentPlayerId : null;
  const bot = botId ? findPlayer(room, botId) : undefined;
  if (!bot?.isBot || botTimers.has(room.id)) return;
  // 开局/下一局先让客户端把发牌演完，否则牌还没发到手就一排「已过」
  // shortcut: 用人数估算演出时长，客户端开「快速演出」时会多等一会儿
  const delay = reason === 'start' || reason === 'next' ? 3000 + 800 * room.players.length : 700;
  botTimers.set(
    room.id,
    setTimeout(() => {
      botTimers.delete(room.id);
      if (!findRoom(room.id)) return;
      const type = botAction(room, bot.id);
      const res = applyAction(room, bot.id, type);
      if (!res.ok) return;
      const reason: StateReason =
        type === 'swapHand' ? 'swapHandOffer' : type === 'swapHandAccept' ? 'swapHand' : 'pass';
      broadcastState(room, reason);
      if (res.ended) broadcastResult(room);
    }, delay)
  );
}

function broadcastResult(room: Room): void {
  const payload = getResult(room);
  for (const p of room.players) {
    if (p.socketId) io.to(p.socketId).emit('game:result', payload);
  }
}

function fail(socketId: string, message: string): void {
  io.to(socketId).emit('room:error', { message });
}

interface SocketBinding {
  roomId?: string;
  playerId?: string;
}

function headerValue(socket: Socket, name: string): string {
  const value = socket.handshake.headers[name];
  return (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() ?? '';
}

function socketIp(socket: Socket): string {
  const candidates = [
    headerValue(socket, 'cf-connecting-ip'),
    headerValue(socket, 'x-forwarded-for'),
    headerValue(socket, 'x-real-ip'),
    socket.handshake.address,
  ].map((ip) => ip.replace(/^::ffff:/, ''));
  return candidates.find((ip) => isIP(ip)) ?? 'unknown';
}

function accessLocation(socket: Socket): string {
  const city = headerValue(socket, 'cf-ipcity') || headerValue(socket, 'x-geo-city') || headerValue(socket, 'x-vercel-ip-city');
  const region = headerValue(socket, 'cf-region') || headerValue(socket, 'x-geo-region');
  const country = headerValue(socket, 'cf-ipcountry') || headerValue(socket, 'x-geo-country') || headerValue(socket, 'x-vercel-ip-country');
  return [city, region, country].filter(Boolean).join(' · ') || '未知（代理未提供归属地）';
}

function logAccess(
  socket: Socket,
  action: 'create' | 'join',
  result: 'success' | 'failed',
  roomId: string | null,
  playerName: string,
  clientInfo: unknown,
  detail: string | null = null
): void {
  const info = clientInfo && typeof clientInfo === 'object' ? clientInfo as Record<string, unknown> : {};
  const short = (value: unknown, max = 120) => String(value ?? '').trim().slice(0, max);
  const model = short(info.model, 80) || '未知设备';
  const platform = short(info.platform, 100) || '未知系统';
  const mobile = info.mobile === true ? '手机' : info.mobile === false ? '桌面设备' : '设备类型未知';
  const device = [model, platform, mobile, short(info.screen, 30), short(info.timezone, 60)].filter(Boolean).join(' · ');
  logRoomAccess({
    action, result, roomId, playerName: short(playerName, 40), ip: socketIp(socket),
    location: accessLocation(socket), device,
    userAgent: headerValue(socket, 'user-agent').slice(0, 500),
    detail: detail ? short(detail, 240) : null,
  });
}

function logBusiness(event: string, room: Room, playerId: string | null, detail?: string): void {
  const player = playerId ? findPlayer(room, playerId) : undefined;
  logBusinessEvent(event, room.id, playerId, player?.name ?? null, detail);
}

io.on('connection', (socket) => {
  log('info', 'socket.connected', { socketId: socket.id, transport: socket.conn.transport.name });
  const data = socket.data as SocketBinding;

  socket.on('room:create', async ({ name, config, clientInfo } = {}) => {
    const { room, player } = createRoom(name, config);
    logAccess(socket, 'create', 'success', room.id, player.name, clientInfo);
    logBusiness('room.create', room, player.id);
    player.socketId = socket.id;
    player.connected = true;
    socket.join(`room:${room.id}`);
    data.roomId = room.id;
    data.playerId = player.id;

    const joinUrl = joinUrlFor(room, socket.handshake.headers.host);
    socket.emit('room:created', {
      roomId: room.id,
      playerId: player.id,
      joinUrl,
      qrDataUrl: await qrDataUrl(joinUrl),
      config: room.config,
    });
    broadcastState(room, 'created');
  });

  socket.on('room:join', async ({ roomId, name, clientInfo } = {}) => {
    const result = joinRoom(String(roomId ?? ''), name);
    if ('error' in result) {
      logAccess(socket, 'join', 'failed', String(roomId ?? '').slice(0, 32) || null, String(name ?? ''), clientInfo, result.error);
      fail(socket.id, result.error);
      return;
    }
    const { room, player } = result;
    logAccess(socket, 'join', 'success', room.id, player.name, clientInfo);
    logBusiness('room.join', room, player.id);
    player.socketId = socket.id;
    player.connected = true;
    socket.join(`room:${room.id}`);
    data.roomId = room.id;
    data.playerId = player.id;

    const joinUrl = joinUrlFor(room, socket.handshake.headers.host);
    socket.emit('room:joined', {
      roomId: room.id,
      playerId: player.id,
      joinUrl,
      qrDataUrl: await qrDataUrl(joinUrl),
      config: room.config,
    });
    broadcastState(room, 'joined');
    if (room.phase === 'result') socket.emit('game:result', getResult(room));
  });

  socket.on('room:resume', async ({ roomId, playerId } = {}) => {
    const room = findRoom(String(roomId ?? ''));
    if (!room) {
      fail(socket.id, '房间已经关了，重新建房吧');
      return;
    }
    const player = findPlayer(room, String(playerId ?? ''));
    if (!player) {
      fail(socket.id, '找不到你的座位，重新进房吧');
      return;
    }
    markConnected(room, player.id, socket.id, true);
    socket.join(`room:${room.id}`);
    data.roomId = room.id;
    data.playerId = player.id;

    const joinUrl = joinUrlFor(room, socket.handshake.headers.host);
    socket.emit('room:resumed', {
      roomId: room.id,
      playerId: player.id,
      joinUrl,
      qrDataUrl: await qrDataUrl(joinUrl),
      config: room.config,
    });
    broadcastState(room, 'resumed');
    if (room.phase === 'result') socket.emit('game:result', getResult(room));
  });

  socket.on('room:leave', () => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    const playerId = data.playerId;
    data.roomId = undefined;
    data.playerId = undefined;
    if (!room || !playerId) return;
    const leavingName = findPlayer(room, playerId)?.name ?? null;
    clearBotTimer(room.id);
    clearTurnTimer(room.id);
    const res = leaveRoom(room, playerId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusinessEvent('room.leave', room.id, playerId, leavingName);
    socket.leave(`room:${room.id}`);
    if (res.roomGone) return;
    broadcastState(room, 'leave');
    // 结算页的下一局发牌人可能变了，重发一次让剩下的人还能开局
    if (room.phase === 'result') broadcastResult(room);
  });

  socket.on('room:bot', () => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = addBot(room, data.playerId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.bot.add', room, data.playerId);
    broadcastState(room, 'joined');
  });

  // 减机器人 / 移出玩家：targetId 为空时是「减一个」机器人
  socket.on('room:kick', ({ targetId } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = removePlayer(room, data.playerId, targetId);
    if (!res.ok) return fail(socket.id, res.error);
    const { removed } = res;
    logBusiness('room.player.remove', room, data.playerId, removed.name);
    if (!removed.isBot && removed.socketId) {
      const target = io.sockets.sockets.get(removed.socketId);
      if (target) {
        target.leave(`room:${room.id}`);
        target.emit('room:kicked', { message: '房主把你移出了房间' });
        const bind = target.data as SocketBinding;
        bind.roomId = undefined;
        bind.playerId = undefined;
      }
    }
    broadcastState(room, 'joined');
  });

  // 昵称与个性化气泡：存在玩家身上，只广播这一条，不走整桌状态（避免重置回合倒计时）
  socket.on('room:profile', (payload = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = updateProfile(room, data.playerId, payload);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.profile.update', room, data.playerId);
    const player = findPlayer(room, data.playerId);
    if (!player) return;
    io.to(`room:${room.id}`).emit('room:profile', {
      playerId: player.id,
      name: player.name,
      bubble: player.bubble,
    });
  });

  socket.on('room:seatRequest', ({ targetId } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = requestSeatSwap(room, data.playerId, targetId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.seat.request', room, data.playerId, targetId ? String(targetId) : '');
    broadcastState(room, 'seat');
  });

  socket.on('room:seatResolve', ({ approve } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = resolveSeatSwap(room, data.playerId, approve === true);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.seat.resolve', room, data.playerId, approve === true ? '同意' : '拒绝');
    broadcastState(room, 'seat');
  });

  // 转让房主：房主把身份交给另一位真人
  socket.on('room:transferHost', ({ targetId } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = transferHost(room, data.playerId, targetId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.host.transfer', room, data.playerId, String(targetId ?? ''));
    broadcastState(room, 'host');
  });

  // 房主直接摆座位：选中两个人互换，不需要房主自己参与
  socket.on('room:seatSwap', ({ aId, bId } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = hostSwapSeats(room, data.playerId, aId, bId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.seat.swap', room, data.playerId, `${String(aId ?? '')} ↔ ${String(bId ?? '')}`);
    broadcastState(room, 'seat');
  });

  socket.on('room:config', (config) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = setConfig(room, data.playerId, config);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('room.config.update', room, data.playerId);
    broadcastState(room, 'created');
  });

  socket.on('game:start', () => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = startGame(room, data.playerId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('game.start', room, data.playerId);
    broadcastState(room, 'start');
  });

  socket.on('game:action', ({ type } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = applyAction(room, data.playerId, type);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness(`game.${String(type ?? 'unknown')}`, room, data.playerId);
    if (res.ended) {
      broadcastState(room, 'pass');
      broadcastResult(room);
      return;
    }
    broadcastState(room, type === 'swapHand' ? 'swapHandOffer' : (type as StateReason));
  });

  // 看牌：只广播公开的「看过没有」，不占回合
  socket.on('game:look', () => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    if (!markLooked(room, data.playerId)) return;
    logBusiness('game.look', room, data.playerId);
    broadcastState(room, 'look');
  });

  // 结算页直接发下一局
  socket.on('game:next', () => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = nextRound(room, data.playerId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('game.next', room, data.playerId);
    broadcastState(room, 'next');
  });

  socket.on('game:lobby', () => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const res = backToLobby(room, data.playerId);
    if (!res.ok) return fail(socket.id, res.error);
    logBusiness('game.lobby', room, data.playerId);
    broadcastState(room, 'next');
  });

  // 群聊：广播新消息；历史单独按需取，不塞进 game:state 每次重发
  socket.on('room:chat', (p: { text?: unknown } = {}) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return fail(socket.id, '先进入房间');
    const msg = addChat(room, data.playerId, p && p.text);
    if (msg) io.to(`room:${room.id}`).emit('room:chat', msg);
  });

  socket.on('chat:history', (cb?: (list: unknown) => void) => {
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (typeof cb === 'function') cb(room ? room.chat : []);
  });

  socket.on('disconnect', (reason) => {
    log('info', 'socket.disconnected', { socketId: socket.id, roomId: data.roomId ?? null, reason });
    const room = data.roomId ? findRoom(data.roomId) : undefined;
    if (!room || !data.playerId) return;
    const player = findPlayer(room, data.playerId);
    // 刷新页面时旧 socket 可能晚于新 socket 的 resume 才断开，避免把新连接顶掉
    if (!player || player.socketId !== socket.id) return;
    markConnected(room, data.playerId, socket.id, false);
    broadcastState(room, 'leave');
  });
});

setInterval(() => sweepRooms(), 30 * 60 * 1000).unref();

app.use((error: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  log('error', 'http.request.error', {
    method: req.method,
    path: req.path,
    message: error.message,
    stack: error.stack,
  });
  if (res.headersSent) return next(error);
  res.status(500).json({ error: '服务器内部错误' });
});

server.listen(PORT, HOST, () => {
  log('info', 'server.listening', {
    host: HOST,
    port: PORT,
    node: process.version,
    environment: process.env.NODE_ENV || 'development',
  });
});
