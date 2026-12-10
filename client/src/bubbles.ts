/** 个性化气泡样式：服务端只存 id，颜色和形状都在 style.css 的 .bubble--* 里 */
export const BUBBLE_STYLES = [
  { id: 'gold', label: '琥珀金' },
  { id: 'sky', label: '天空蓝' },
  { id: 'sakura', label: '樱花粉' },
  { id: 'mint', label: '薄荷绿' },
  { id: 'grape', label: '香芋紫' },
  { id: 'lemon', label: '柠檬黄' },
  { id: 'neon', label: '霓虹青' },
  { id: 'ink', label: '墨夜黑' },
];

/** 用到气泡上的类名；旧数据 / 未知 id 一律回退成默认金色 */
export function bubbleClass(id?: string): string {
  const known = BUBBLE_STYLES.some((b) => b.id === id);
  return `bubble--${known ? id : 'gold'}`;
}
