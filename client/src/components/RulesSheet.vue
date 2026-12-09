<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { S } from '../store';

const emit = defineEmits<{ (e: 'close'): void }>();
const on = ref(false);
const settleText = computed(() => {
  const m = S.config.multipliers.length ? S.config.multipliers : [6];
  if (m.length <= 1) return `最小的人喝 ${m[0]}×基数`;
  return `最小 ${m.length} 人按 ${m.join('× / ')}×基数喝（最小的最多）`;
});

function close(): void {
  emit('close');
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
  <div class="overlay rules" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="怎么玩">
    <div class="overlay__scrim" @click="close"></div>

    <div class="rules__panel">
      <button type="button" class="overlay__close" aria-label="关闭规则" @click="close">×</button>
      <p class="overlay__eyebrow">60 秒看懂</p>
      <h2 class="rules__title">怎么玩</h2>

      <ol class="rules__list">
        <li><b>牌型</b>豹子 &gt; 同花顺 &gt; 同花 &gt; 顺子 &gt; 对子。</li>
        <li>
          <b>幻想牌</b>系统按「手牌 + 底牌」自动补出最优的第三张，不是自己选，开牌时才亮。
        </li>
        <li><b>换牌</b>抽牌后必须收下；换牌后本圈进度归零，仍要「过」。</li>
        <li><b>开牌</b>一圈全过且无人换牌就开牌，从发牌者下家依次亮牌。</li>
        <li>
          <b>结算</b>{{ settleText }}；豹子 +2×、同花顺 +1× 加底。
        </li>
      </ol>

      <button type="button" class="btn btn--primary btn--block" @click="close">知道了</button>
    </div>
  </div>
</template>
