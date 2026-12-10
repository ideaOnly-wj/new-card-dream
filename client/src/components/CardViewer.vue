<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { cardName } from '../cards';
import { S } from '../store';
import { Card } from '../types';
import { REDUCE, Sound } from '../sound';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{ card: Card | null }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const on = ref(false);
const flipped = ref(false);

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') emit('close');
}

onMounted(() => {
  Sound.init();
  Sound.open();
  requestAnimationFrame(() => {
    on.value = true;
    if (REDUCE) {
      flipped.value = true;
    } else {
      setTimeout(() => (flipped.value = true), 120);
    }
  });
  document.addEventListener('keydown', onKey);
});

onBeforeUnmount(() => document.removeEventListener('keydown', onKey));

function close(): void {
  emit('close');
}
</script>

<template>
  <div class="overlay viewer" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="查看手牌">
    <div class="overlay__scrim" @click="close"></div>
    <p class="viewer__eyebrow"><i></i>仅自己可见 · 防偷窥</p>
    <button type="button" class="overlay__close" aria-label="遮住并收起" @click="close">×</button>
    <div class="viewer__stage">
      <div class="viewer__glow" aria-hidden="true"></div>
      <div class="viewer__card">
        <div class="flipcard">
          <div
            class="flipcard__inner"
            :style="{ transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }"
          >
            <PlayingCard size="viewer" back class="flipcard__face-back" />
            <PlayingCard size="viewer" :card="props.card" corner-label="手" class="flipcard__face-front" />
          </div>
        </div>
      </div>
      <div class="viewer__read">
        <p class="viewer__name" :class="{ 'is-on': flipped }">
          {{ props.card ? cardName(props.card) : '—' }}
        </p>
        <p class="viewer__hint">手牌 · 底牌是明牌，第三张按规则自动补最优</p>
        <p v-if="S.myBest" class="viewer__best">
          <PlayingCard :card="S.myBest.fantasy" size="result" fantasy />
          <span>按最优幻想：<b>{{ S.myBest.label }}</b> · {{ cardName(S.myBest.fantasy) }}</span>
        </p>
      </div>
    </div>
    <div class="viewer__foot">
      <button type="button" class="btn btn--primary btn--block" @click="close">遮住手牌</button>
      <p class="viewer__tip">点击空白处、按 Esc 也可立即收起</p>
    </div>
  </div>
</template>
