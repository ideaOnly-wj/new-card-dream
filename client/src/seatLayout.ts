/**
 * 围桌第一视角：自己固定在下方正中，其余按顺时针绕椭圆依次而坐。
 * 卡片宽度按相邻座位的弦长随容器收窄，保证 8 人在窄屏上也不重叠。
 * sizeTotal 用来固定卡片尺寸（局内统一按 8 人桌的大小显示）。
 */
const RY = 38; // 纵向半径：再大顶排会顶出绒布上沿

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
  // 横向半径按卡片半宽收到 49%：窄卡（7-8 人）也能摊开，且始终留在绒布左右边内
  const rx = 49 - (width / feltWidth) * 50;
  // 纯椭圆 45° 处只有 0.707 半径，8 人时斜向两座会贴住；开方把斜向座位推向四角
  const sy = Math.sign(Math.sin(rad)) * Math.sqrt(Math.abs(Math.sin(rad)));
  return {
    left: `${50 + rx * Math.cos(rad)}%`,
    top: `${50 + RY * sy}%`,
    // 越靠下的座位层级越高，重叠时也不挡按钮（须低于弹层 z-index 40）
    // 上限压到 20，给「有气泡的座位」留出抬升到 30 的空间
    // 不能给负数：负层级会画到 .seats 后面，上半圈的 ⇄/× 就点不到了
    zIndex: String(Math.max(1, 1 + Math.round((RY * sy) / 2))),
    width: `${width}px`,
  };
}
