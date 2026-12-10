import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

// iOS Safari 忽略 user-scalable=no，用 gesture 事件兜底禁用双指缩放
document.addEventListener('gesturestart', (e) => e.preventDefault());

// 100dvh 不随键盘变化：用可视视口高度驱动 .app，聊天输入框才不会被键盘盖住
const vv = window.visualViewport;
if (vv) {
  const sync = (): void => {
    document.documentElement.style.setProperty('--app-h', `${Math.round(vv.height)}px`);
  };
  vv.addEventListener('resize', sync);
  sync();
}

createApp(App).mount('#app');
