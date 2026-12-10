/**
 * 从扫码结果里抠房间号。
 * 二维码内容是 http://<host>/?r=1234，优先取 r 参数；纯数字/文本才取最后一段 4-6 位数字。
 * 带 http 但没有 r 的链接直接放弃，否则会把端口（如 3000）当房间号。
 */
export function readRoom(text: string): string {
  const q = /[?&]r=(\d{4,6})/.exec(text);
  if (q) return q[1];
  if (/^https?:\/\//i.test(text.trim())) return '';
  return (text.match(/\d{4,6}/g)?.pop() ?? '').slice(0, 6);
}
