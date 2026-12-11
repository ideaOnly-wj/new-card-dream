import { describe, expect, it } from 'vitest';
import { readRoom, shouldAutoJoin } from '../client/src/roomCode';

describe('readRoom', () => {
  it('优先取 r 参数，不被端口数字骗', () => {
    expect(readRoom('http://192.168.1.5:3000/?r=4321')).toBe('4321');
    expect(readRoom('https://card.dream/join?from=qr&r=5678')).toBe('5678');
  });

  it('不是链接时取最后一段 4-6 位数字', () => {
    expect(readRoom('加入房间 1234')).toBe('1234');
    expect(readRoom('5678')).toBe('5678');
  });

  it('链接里没有 r 就放弃，不把端口当房间号', () => {
    expect(readRoom('http://192.168.1.5:3000/')).toBe('');
    expect(readRoom('http://192.168.1.5:3000/admin')).toBe('');
  });

  it('认不出来返回空串', () => {
    expect(readRoom('随便一张图')).toBe('');
    expect(readRoom('')).toBe('');
  });
});

describe('shouldAutoJoin', () => {
  it('带着邀请链接进来就直接进房', () => {
    expect(shouldAutoJoin('1234', '')).toBe(true);
    expect(shouldAutoJoin('5678', '1234')).toBe(true);
  });

  it('已经在这个房间（刷新/重连）交给 resume，不重复占座', () => {
    expect(shouldAutoJoin('1234', '1234')).toBe(false);
    expect(shouldAutoJoin('', '')).toBe(false);
  });
});
