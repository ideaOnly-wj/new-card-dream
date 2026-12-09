<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { S, setTheme, THEMES, THEME_LABEL, Theme } from '../store';

const emit = defineEmits<{ (e: 'close'): void }>();
const on = ref(false);

function close(): void {
  emit('close');
}

function choose(t: Theme): void {
  setTheme(t);
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') close();
}

onMounted(() => {
  requestAnimationFrame(() => (on.value = true));
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay theme" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="选择主题">
    <div class="overlay__scrim" @click="close"></div>

    <div class="theme__panel">
      <button type="button" class="overlay__close" aria-label="关闭主题选择" @click="close">×</button>
      <p class="overlay__eyebrow">桌布配色</p>
      <h2 class="theme__title">选个主题</h2>

      <div class="theme__grid">
        <button
          v-for="t in THEMES"
          :key="t"
          type="button"
          class="theme__item"
          :class="{ 'is-on': S.theme === t }"
          :aria-pressed="S.theme === t"
          @click="choose(t)"
        >
          <span class="theme__swatch" :class="`theme__swatch--${t}`"></span>
          <span class="theme__name">{{ THEME_LABEL[t] }}</span>
        </button>
      </div>

      <p class="theme__hint">配色只在本机生效，不影响同桌</p>
    </div>
  </div>
</template>
