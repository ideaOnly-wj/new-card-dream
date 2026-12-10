<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { animalOf } from '../cards';
import { bubbleClass } from '../bubbles';
import { loadChat, S } from '../store';

const emit = defineEmits<{ (e: 'close'): void }>();
const on = ref(false);
const bodyEl = ref<HTMLElement | null>(null);

const pad = (n: number): string => String(n).padStart(2, '0');
const time = (ts: number): string => {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function toBottom(): void {
  nextTick(() => {
    if (bodyEl.value) bodyEl.value.scrollTop = bodyEl.value.scrollHeight;
  });
}

function close(): void {
  emit('close');
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') close();
}

/** 面板开着就是已读：新消息进来先把角标清零再滚到底 */
watch(() => S.chat.length, () => {
  S.chatUnread = 0;
  toBottom();
});

onMounted(() => {
  requestAnimationFrame(() => (on.value = true));
  document.addEventListener('keydown', onKey);
  loadChat();
  toBottom();
});
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay log chatlog" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="聊天记录">
    <div class="overlay__scrim" @click="close"></div>

    <aside class="log__panel">
      <button type="button" class="overlay__close" aria-label="关闭聊天记录" @click="close">×</button>

      <div ref="bodyEl" class="log__body chatlog__body">
        <p class="overlay__eyebrow">本房间群聊</p>
        <h2 class="log__title">聊天记录</h2>

        <p v-if="!S.chat.length" class="log__empty">还没人说话，回牌桌发第一条</p>
        <ol v-else class="chatlog__list">
          <li v-for="m in S.chat" :key="m.id" :class="{ 'is-me': m.playerId === S.playerId }">
            <span class="chatlog__avatar" aria-hidden="true">{{ animalOf(m.playerId) }}</span>
            <span class="chatlog__main">
              <span class="chatlog__meta">
                <b>{{ m.playerId === S.playerId ? '你' : m.name }}</b><i>{{ time(m.ts) }}</i>
              </span>
              <span class="chatlog__text bubble" :class="bubbleClass(m.bubble)">{{ m.text }}</span>
            </span>
          </li>
        </ol>
      </div>

      <div class="log__foot">
        <button type="button" class="btn btn--primary btn--block" @click="close">收起</button>
        <p class="viewer__tip">最多留最近 50 条 · 点输入框就能接着说</p>
      </div>
    </aside>
  </div>
</template>
