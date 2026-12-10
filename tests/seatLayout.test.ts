import { describe, expect, it } from 'vitest';
import { seatLayout } from '../client/src/seatLayout';

const felt = 354;
const num = (v: string) => parseFloat(v);

describe('seatLayout', () => {
  for (let n = 1; n <= 8; n += 1) {
    it(`${n} 人时卡片不越出绒布左右边`, () => {
      for (let i = 0; i < n; i += 1) {
        const s = seatLayout(i, n, 0, felt);
        const half = (num(s.width) / 2 / felt) * 100;
        const x = num(s.left);
        expect(x - half).toBeGreaterThanOrEqual(0);
        expect(x + half).toBeLessThanOrEqual(100);
      }
    });
  }

  it('一个人时卡片不会被压塌', () => {
    expect(num(seatLayout(0, 1, 0, felt).width)).toBe(124);
  });

  it('指定尺寸时不论几人，卡片都是 8 人桌的大小', () => {
    for (let n = 2; n <= 8; n += 1) {
      for (let i = 0; i < n; i += 1) {
        expect(seatLayout(i, n, 0, felt, 124, 8).width).toBe(seatLayout(i, 8, 0, felt).width);
      }
    }
  });

  it('座位层级不给负数，否则上半圈的按钮点不到', () => {
    for (let n = 2; n <= 8; n += 1) {
      for (let i = 0; i < n; i += 1) {
        expect(Number(seatLayout(i, n, 0, felt).zIndex)).toBeGreaterThanOrEqual(1);
      }
    }
  });
});
