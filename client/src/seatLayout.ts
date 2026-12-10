/**
 * 围桌第一视角：自己固定在下方正中，其余按顺时针绕椭圆依次而坐。
 * 卡片宽度按相邻座位的弦长随容器收窄，保证 8 人在窄屏上也不重叠。
 * sizeTotal 用来固定卡片尺寸（局内统一按 8 人桌的大小显示）。
 */
export function seatLayout(
  i: number,
  total: number,
  meIndex: number,
  feltWidth = 358,
  baseWidth = 124,
  sizeTotal = total
) {
  const n = total || 1;
  const rad = ((90 + ((i - meIndex) * 360) / n) * Math.PI) / 180;
  // n=1 时 sin(π/n) 退化成 0，卡片会被压到最小宽度
  const size = sizeTotal || n;
  const chord = 0.62 * feltWidth * Math.sin(Math.PI / Math.max(size, 2));
  const width = Math.max(64, Math.min(baseWidth, Math.round(chord) - 8));
  // 3-4 人卡片最宽，横向半径按卡片半宽收一下，避免顶出绒布左右边
  const rx = Math.min(34, 49 - (width / feltWidth) * 50);
  return {
    left: `${50 + rx * Math.cos(rad)}%`,
    top: `${50 + 36 * Math.sin(rad)}%`,
    // 越靠下的座位层级越高，重叠时也不挡按钮（须低于弹层 z-index 40）
    // 不能给负数：负层级会画到 .seats 后面，上半圈的 ⇄/× 就点不到了
    zIndex: String(Math.max(1, 1 + Math.round(36 * Math.sin(rad)))),
    width: `${width}px`,
  };
}
