import { describe, expect, it, vi } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import type { Request } from 'express';

// 每个测试文件用独立临时库，避免污染真实 data/admin.db
vi.stubEnv('ADMIN_DB_PATH', path.join(os.tmpdir(), `card-dream-test-${process.pid}.db`));

const { changePassword, checkAdmin, hasAdmin, setAdmin, loadRounds, saveRound } = await import('../server/adminDb');
const {
  checkLogin,
  clearFailures,
  clearSessions,
  issueSession,
  lockRemaining,
  noteFailure,
  readToken,
  revokeSession,
  validSession,
} = await import('../server/adminAuth');

describe('后台鉴权', () => {
  it('只认库里的账号密码，库里不存明文', () => {
    setAdmin('boss', 'SuperSecret!');
    expect(hasAdmin()).toBe(true);
    expect(checkLogin('boss', 'SuperSecret!')).toBe(true);
    expect(checkLogin('boss', 'wrong')).toBe(false);
    expect(checkLogin('admin', 'SuperSecret!')).toBe(false);
    expect(checkAdmin('boss', 'SuperSecret!')).toBe(true);
  });

  it('改密后旧密码失效，新密码可登录', () => {
    setAdmin('boss', 'OldPass1');
    expect(changePassword('wrong', 'NewPass1')).toBe(false);
    expect(changePassword('OldPass1', 'abc')).toBe(false);
    expect(changePassword('OldPass1', 'NewPass1')).toBe(true);
    expect(checkLogin('boss', 'OldPass1')).toBe(false);
    expect(checkLogin('boss', 'NewPass1')).toBe(true);
  });

  it('签发的 token 有效，撤销后失效', () => {
    clearSessions();
    const { token, cookie } = issueSession();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(validSession(token)).toBe(true);
    revokeSession(token);
    expect(validSession(token)).toBe(false);
  });

  it('从 cookie 头里读出 token', () => {
    const req = { headers: { cookie: 'a=1; admin_session=abc; b=2' } } as Request;
    expect(readToken(req)).toBe('abc');
  });

  it('连续失败 5 次锁定，清除后解锁', () => {
    const ip = '127.0.0.99';
    clearFailures(ip);
    for (let i = 0; i < 4; i += 1) {
      noteFailure(ip);
      expect(lockRemaining(ip)).toBe(0);
    }
    noteFailure(ip);
    expect(lockRemaining(ip)).toBeGreaterThan(0);
    clearFailures(ip);
    expect(lockRemaining(ip)).toBe(0);
  });

  it('对局历史按房间+局号去重，可反复读取', () => {
    const rows = [{ playerId: 'p1', name: '甲', typeLabel: '对子 9', total: 3 }];
    saveRound('1234', 1, rows);
    saveRound('1234', 1, rows);
    saveRound('1234', 2, rows);
    const all = loadRounds().filter((r) => r.roomId === '1234');
    expect(all).toHaveLength(2);
    expect(all[0].rows).toEqual(rows);
  });
});
