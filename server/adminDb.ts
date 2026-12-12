import path from 'node:path';
import fs from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import Database from 'better-sqlite3';

/** 与 AdminRound 同形，独立定义避免循环依赖 */
type ResultRow = { playerId: string; name: string; typeLabel: string; total: number };
type RoundDetail = Record<string, unknown>;

export interface BusinessLog {
  id: number;
  at: number;
  event: string;
  roomId: string | null;
  playerId: string | null;
  playerName: string | null;
  detail: string | null;
}

export interface RoomAccessLog {
  id: number;
  at: number;
  action: string;
  result: string;
  roomId: string | null;
  playerName: string | null;
  ip: string;
  location: string;
  device: string;
  userAgent: string;
  detail: string | null;
}

/** 单文件 SQLite，放在项目根的 data/ 下，服务重启后账号与历史都还在 */
const DB_PATH = process.env.ADMIN_DB_PATH || path.resolve(process.cwd(), 'data', 'admin.db');
const dir = path.dirname(DB_PATH);
if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL,
    salt TEXT NOT NULL,
    hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS rounds (
    room_id TEXT NOT NULL,
    round INTEGER NOT NULL,
    at INTEGER NOT NULL,
    rows TEXT NOT NULL,
    PRIMARY KEY (room_id, round)
  );
  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    source TEXT
  );
  CREATE TABLE IF NOT EXISTS business_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    event TEXT NOT NULL,
    room_id TEXT,
    player_id TEXT,
    player_name TEXT,
    detail TEXT
  );
  CREATE INDEX IF NOT EXISTS business_logs_at ON business_logs (at DESC);
  CREATE TABLE IF NOT EXISTS room_access_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at INTEGER NOT NULL,
    action TEXT NOT NULL,
    result TEXT NOT NULL,
    room_id TEXT,
    player_name TEXT,
    ip TEXT NOT NULL,
    location TEXT NOT NULL,
    device TEXT NOT NULL,
    user_agent TEXT NOT NULL,
    detail TEXT
  );
  CREATE INDEX IF NOT EXISTS room_access_logs_at ON room_access_logs (at DESC);
`);
if (!(db.pragma('table_info(rounds)') as Array<{ name: string }>).some((column) => column.name === 'detail_json')) {
  db.exec('ALTER TABLE rounds ADD COLUMN detail_json TEXT');
}

interface AdminRow {
  username: string;
  salt: string;
  hash: string;
}

/** 密码用 scrypt + 随机盐存哈希，库里不落明文 */
export function setAdmin(user: string, password: string): void {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 32).toString('hex');
  db.prepare('INSERT OR REPLACE INTO admins (id, username, salt, hash) VALUES (1, ?, ?, ?)').run(
    user,
    salt.toString('hex'),
    hash
  );
}

export function hasAdmin(): boolean {
  return !!db.prepare('SELECT 1 FROM admins WHERE id = 1').get();
}

/** 校验旧密码通过后写入新哈希；用户名保持不变 */
export function changePassword(oldPassword: unknown, newPassword: unknown): boolean {
  const row = db.prepare('SELECT username, salt, hash FROM admins WHERE id = 1').get() as
    | AdminRow
    | undefined;
  if (!row) return false;
  const salt = Buffer.from(row.salt, 'hex');
  const old = scryptSync(String(oldPassword ?? ''), salt, 32);
  const expected = Buffer.from(row.hash, 'hex');
  if (old.length !== expected.length || !timingSafeEqual(old, expected)) return false;
  const next = String(newPassword ?? '').trim();
  if (next.length < 4 || next.length > 64) return false;
  setAdmin(row.username, next);
  return true;
}

/** 定长安全比对：账号与密码都要过哈希，避免按字符猜 */
export function checkAdmin(user: unknown, password: unknown): boolean {
  const row = db.prepare('SELECT username, salt, hash FROM admins WHERE id = 1').get() as
    | AdminRow
    | undefined;
  if (!row) return false;
  const u = Buffer.from(String(user ?? ''));
  const expectedU = Buffer.from(row.username);
  if (u.length !== expectedU.length || !timingSafeEqual(u, expectedU)) return false;
  const salt = Buffer.from(row.salt, 'hex');
  const hash = scryptSync(String(password ?? ''), salt, 32);
  const expected = Buffer.from(row.hash, 'hex');
  return hash.length === expected.length && timingSafeEqual(hash, expected);
}

/** 结算落库：同一局重复调用不覆盖，保持首次结算时间 */
export function saveRound(roomId: string, round: number, rows: ResultRow[], detail?: RoundDetail): void {
  db.prepare(
    'INSERT OR IGNORE INTO rounds (room_id, round, at, rows, detail_json) VALUES (?, ?, ?, ?, ?)'
  ).run(roomId, round, Date.now(), JSON.stringify(rows), detail ? JSON.stringify(detail) : null);
}

export function logAdminAction(action: string, target: string | null, source: string): void {
  db.prepare('INSERT INTO admin_audit_logs (at, action, target, source) VALUES (?, ?, ?, ?)')
    .run(Date.now(), action, target, source);
}

export function logBusinessEvent(
  event: string,
  roomId: string | null,
  playerId: string | null,
  playerName: string | null,
  detail?: string
): void {
  db.prepare('INSERT INTO business_logs (at, event, room_id, player_id, player_name, detail) VALUES (?, ?, ?, ?, ?, ?)')
    .run(Date.now(), event, roomId, playerId, playerName, detail ?? null);
  db.exec('DELETE FROM business_logs WHERE id NOT IN (SELECT id FROM business_logs ORDER BY id DESC LIMIT 10000)');
}

export function logRoomAccess(entry: Omit<RoomAccessLog, 'id' | 'at'>): void {
  db.prepare(`INSERT INTO room_access_logs
    (at, action, result, room_id, player_name, ip, location, device, user_agent, detail)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    Date.now(), entry.action, entry.result, entry.roomId, entry.playerName, entry.ip,
    entry.location, entry.device, entry.userAgent, entry.detail
  );
  db.exec('DELETE FROM room_access_logs WHERE id NOT IN (SELECT id FROM room_access_logs ORDER BY id DESC LIMIT 10000)');
}

export function loadBusinessLogs(): BusinessLog[] {
  return db.prepare('SELECT id, at, event, room_id AS roomId, player_id AS playerId, player_name AS playerName, detail FROM business_logs ORDER BY id DESC LIMIT 300')
    .all() as BusinessLog[];
}

export function loadRoomAccessLogs(): RoomAccessLog[] {
  return db.prepare(`SELECT id, at, action, result, room_id AS roomId, player_name AS playerName,
    ip, location, device, user_agent AS userAgent, detail FROM room_access_logs ORDER BY id DESC LIMIT 300`)
    .all() as RoomAccessLog[];
}

export function loadRounds(): Array<{ roomId: string; round: number; at: number; rows: ResultRow[]; detail?: RoundDetail }> {
  const rows = db.prepare('SELECT room_id, round, at, rows, detail_json FROM rounds ORDER BY at, round').all() as Array<{
    room_id: string;
    round: number;
    at: number;
    rows: string;
    detail_json: string | null;
  }>;
  return rows.map((r) => ({
    round: r.round,
    at: r.at,
    rows: JSON.parse(r.rows) as ResultRow[],
    roomId: r.room_id,
    ...(r.detail_json ? { detail: JSON.parse(r.detail_json) as RoundDetail } : {}),
  }));
}
