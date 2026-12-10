<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { cardName } from '../cards';
import { Card } from '../types';
import { Sound, haptic } from '../sound';
import { S } from '../store';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{ card: Card; pending?: boolean }>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'reveal'): void }>();

const on = ref(false);
const p = ref(0);
const done = ref(false);
const dragging = ref(false);
const scratchEl = ref<HTMLElement | null>(null);
let last = { x: 0, y: 0 };
let auto = false;
let closed = false;
let raf = 0;
let lastRub = 0;
let rubTravel = 0;
let cardHeight = 0;

onMounted(() => {
  requestAnimationFrame(() => (on.value = true));
  setTimeout(() => (on.value = true), 30);
});

// 从上往下搓到三成即触发，随后自动全部翻开
const REVEAL_AT = 0.3;

/** 罚酒份数跟着房间设置走，别在仪式页里写死 1 份 */
const units = computed(() => S.config.swapHandUnits);

const cue = computed(() => {
  if (done.value) return '已翻开';
  if (p.value > REVEAL_AT * 0.75) return '快出来了…';
  if (p.value > 0.06) return '继续搓，别急';
  return '按住牌面，慢慢向下搓';
});
const hint = computed(() =>
  done.value ? `收下即替换手牌并喝 ${units.value} 份` : '搓到三成自动翻开 · 看没看牌全场可见'
);

function finish(): void {
  if (done.value) return;
  done.value = true;
  dragging.value = false;
  auto = false;
  p.value = 1;
  Sound.reveal();
  haptic([12, 40, 18]);
  emit('reveal');
}

function autoReveal(): void {
  if (done.value || auto) return;
  auto = true;
  dragging.value = false;
  Sound.init();
  Sound.open();
  const from = p.value;
  const dur = Math.max(520, 1250 * (1 - from));
  const t0 = performance.now();
  const step = (now: number): void => {
    const k = Math.min(1, (now - t0) / dur);
    const e = k * k * (3 - 2 * k); // 接手处平滑起步、末尾缓停，避免瞬间跳一大截
    p.value = from + (1 - from) * e;
    if (k < 1) {
      raf = requestAnimationFrame(step);
    } else {
      finish();
    }
  };
  raf = requestAnimationFrame(step);
}

function down(e: PointerEvent): void {
  if (done.value || auto) return;
  e.preventDefault();
  Sound.init();
  dragging.value = true;
  last = { x: e.clientX, y: e.clientY };
  rubTravel = 0;
  cardHeight = scratchEl.value?.getBoundingClientRect().height || 380;
  try {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  } catch {
    /* 合成事件无真实指针 */
  }
}

function move(e: PointerEvent): void {
  if (!dragging.value || done.value || auto) return;
  const dy = e.clientY - last.y;
  last = { x: e.clientX, y: e.clientY };
  const travel = Math.max(0, dy); // 只认向下搓
  if (travel <= 0) return;
  p.value = Math.min(REVEAL_AT, p.value + travel / cardHeight);
  rubTravel += travel;
  // 按累计行程反馈，慢搓也有摩擦音和震动，不再依赖单次大位移
  if (rubTravel >= 16 && performance.now() - lastRub > 90) {
    lastRub = performance.now();
    rubTravel = 0;
    Sound.rub();
    haptic(2);
  }
  if (p.value >= REVEAL_AT) autoReveal();
}

function up(): void {
  dragging.value = false;
}

function close(): void {
  if (closed) return;
  closed = true;
  emit('close');
}

function onKey(e: KeyboardEvent): void {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    autoReveal();
  }
}

onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>

<template>
  <div class="overlay ritual" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="搓开新手牌">
    <div class="overlay__scrim"></div>
    <header class="ritual__head">
      <p class="overlay__eyebrow">换手牌 · 喝 {{ units }} 份</p>
      <h2 class="ritual__title">你的新牌</h2>
    </header>
    <div class="ritual__stage">
      <div
        ref="scratchEl"
        class="scratch"
        :class="{ 'is-open': done, 'is-rubbing': dragging }"
        :style="{ '--p': p }"
        tabindex="0"
        role="button"
        aria-label="按住并向下搓开新手牌"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @keydown="onKey"
      >
        <div class="scratch__face"><PlayingCard :card="props.card" size="scratch" corner-label="手" /></div>
        <div class="scratch__back"><PlayingCard size="scratch" back /></div>
        <span class="scratch__edge" aria-hidden="true"></span>
        <span class="scratch__glow" aria-hidden="true"></span>
      </div>
      <p class="ritual__cue" :class="{ 'is-done': done }">
        <span>{{ done ? '✓' : '↓' }}</span> {{ cue }}
      </p>
    </div>
    <div class="ritual__read">
      <p class="ritual__name" :class="{ 'is-on': done }" aria-live="polite">
        {{ done ? cardName(props.card) : '？？' }}
      </p>
      <p class="ritual__hint">{{ hint }}</p>
    </div>
    <footer class="ritual__foot">
      <button
        v-if="done"
        type="button"
        class="btn btn--primary btn--block"
        :disabled="pending"
        @click="close"
      >
        {{ pending ? '替换中…' : '收下这张牌' }}
      </button>
      <div v-else class="ritual__row">
        <button type="button" class="btn btn--ghost btn--block" @click="close">不看，直接收下</button>
        <button type="button" class="btn btn--primary btn--block" @click="autoReveal">直接翻开</button>
      </div>
    </footer>
  </div>
</template>
