import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

// iOS Safari 忽略 user-scalable=no，用 gesture 事件兜底禁用双指缩放
document.addEventListener('gesturestart', (e) => e.preventDefault());

// 100dvh 不随键盘变化：用可视视口高度驱动 .app，聊天输入框才不会被键盘盖住
const vv = window.visualViewport;
if (vv) {
  // 只在触屏设备上判定：桌面端缩放浏览器不该被当成键盘
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  /** 键盘弹起：可视视口明显矮于布局视口，或已经矮到装不下整张牌桌 */
  const keyboardOpen = (): boolean =>
    coarse && (vv.height < 520 || window.innerHeight - vv.height > 120);
  const root = document.documentElement;
  let opened = false;
  let h = 0;
  let top = 0;
  const sync = (): void => {
    // 键盘动画中间态可能报 0，写入会让页面瞬间全黑，跳过
    if (!vv.height) return;
    const open = keyboardOpen();
    const nextH = open ? Math.round(vv.height) : 0;
    // iOS 键盘弹起时会把可视视口整体上推（offsetTop 变大），只改高度的话
    // .app 还停在文档顶部，会被顶到可见区域之外变成一片黑
    const nextTop = open ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    if (open === opened && nextH === h && nextTop === top) return;
    opened = open;
    h = nextH;
    top = nextTop;
    // 牌桌据此收起座位区（座位是绝对定位，压扁后会盖住聊天输入条）
    root.toggleAttribute('data-kb', open);
    // 键盘收起时交还 100dvh：否则滚动时地址栏伸缩、可视视口回弹的每一帧
    // 都在改 .app 的尺寸和位移，整页跟着抖
    if (!open) {
      root.style.removeProperty('--app-h');
      root.style.removeProperty('--app-top');
      return;
    }
    root.style.setProperty('--app-h', `${nextH}px`);
    root.style.setProperty('--app-top', `${nextTop}px`);
  };
  vv.addEventListener('resize', sync);
  // iOS 上键盘弹出时有时只更新滚动偏移，不补一次会漏掉状态
  vv.addEventListener('scroll', sync);
  // iOS 键盘动画结束后可视视口可能才稳定，聚焦/失焦后再补一次
  document.addEventListener('focusin', () => window.setTimeout(sync, 300));
  document.addEventListener('focusout', () => window.setTimeout(sync, 300));
  sync();
}

createApp(App).mount('#app');
