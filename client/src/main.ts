import { createApp } from 'vue';
import App from './App.vue';
import './style.css';

// iOS Safari 忽略 user-scalable=no，用 gesture 事件兜底禁用双指缩放
document.addEventListener('gesturestart', (e) => e.preventDefault());

createApp(App).mount('#app');
