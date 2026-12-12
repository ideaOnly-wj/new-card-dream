import { randomBytes } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { ADMIN_PASSWORD, ADMIN_SESSION_MS, ADMIN_USER } from './admin.config';
import { checkAdmin, hasAdmin, setAdmin } from './adminDb';

const COOKIE = 'admin_session';
const sessions = new Map<string, number>();

/** 同一 IP 连续失败 5 次，锁 10 分钟，挡住暴力猜密码 */
const MAX_FAILS = 5;
const LOCK_MS = 10 * 60 * 1000;
const failures = new Map<string, { count: number; until: number }>();

export function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

/** 返回剩余锁定毫秒数，0 表示未锁 */
export function lockRemaining(ip: string): number {
  const f = failures.get(ip);
  if (!f) return 0;
  if (f.until <= 0) return 0;
  if (f.until <= Date.now()) {
    failures.delete(ip);
    return 0;
  }
  return f.until - Date.now();
}

/** 记一次失败；达到上限才开始计时锁定 */
export function noteFailure(ip: string): void {
  const now = Date.now();
  let f = failures.get(ip);
  if (!f || (f.until > 0 && f.until <= now)) f = { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= MAX_FAILS) f.until = now + LOCK_MS;
  failures.set(ip, f);
}

export function clearFailures(ip: string): void {
  failures.delete(ip);
}

/** 库空时用环境变量或默认 admin/admin 播种一次，之后只认库里的 scrypt 哈希 */
export function ensureAdmin(): void {
  if (!hasAdmin()) {
    setAdmin(process.env.ADMIN_USER || ADMIN_USER, process.env.ADMIN_PASSWORD || ADMIN_PASSWORD);
  }
  if (process.env.NODE_ENV === 'production' && checkAdmin(ADMIN_USER, ADMIN_PASSWORD)) {
    console.warn('后台仍在使用默认账号密码 admin/admin；请登录后台立即修改密码。');
  }
}

/** 账号密码都从库校验 */
export function checkLogin(user: unknown, password: unknown): boolean {
  return checkAdmin(user, password);
}

export function issueSession(): { token: string; cookie: string } {
  const token = randomBytes(24).toString('hex');
  sessions.set(token, Date.now() + ADMIN_SESSION_MS);
  // 未加 Secure：HTTP 直连时浏览器不回传；部署到 HTTPS 后应改为 Secure；SameSite=Strict + HttpOnly 防跨站与脚本读取
  return {
    token,
    cookie: `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(ADMIN_SESSION_MS / 1000)}`,
  };
}

export function readToken(req: Request): string | undefined {
  const raw = req.headers.cookie ?? '';
  for (const part of raw.split(';')) {
    const [k, v] = part.trim().split('=');
    if (k === COOKIE) return v;
  }
  return undefined;
}

export function validSession(token: string | undefined): boolean {
  if (!token) return false;
  const exp = sessions.get(token);
  if (!exp) return false;
  if (exp < Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

export function revokeSession(token: string | undefined): void {
  if (token) sessions.delete(token);
}

export function revokeAllSessions(): void {
  sessions.clear();
}

/** 后台只允许已登录的 cookie 访问 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!validSession(readToken(req))) {
    res.status(401).json({ error: '请先登录后台' });
    return;
  }
  next();
}

/** 只给测试用：清空登录态 */
export function clearSessions(): void {
  sessions.clear();
}
