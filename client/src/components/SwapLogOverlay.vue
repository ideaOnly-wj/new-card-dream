<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { S } from '../store';
import PlayingCard from './PlayingCard.vue';

const emit = defineEmits<{ (e: 'close'): void }>();
const on = ref(false);

const community = computed(() => S.swapLog.filter((e) => e.type === 'swapCommunity'));
const mine = computed(() => S.swapLog.filter((e) => e.type === 'swapHand' && e.playerId === S.playerId));
/** 闷牌时手牌记录会泄露你还没看的牌，先挡住，看牌后才放出来 */
const myLooked = computed(() => S.players.find((p) => p.id === S.playerId)?.looked ?? false);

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
  <div class="overlay log" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="换牌记录">
    <div class="overlay__scrim" @click="close"></div>

    <aside class="log__panel">
      <button type="button" class="overlay__close" aria-label="关闭记录" @click="close">×</button>

      <div class="log__body">
        <p class="overlay__eyebrow">本局换牌记录</p>
        <h2 class="log__title">谁换了牌</h2>

        <section class="log__group">
          <h3>换底牌 · 全场可见 <span>{{ community.length }}</span></h3>
          <p v-if="!community.length" class="log__empty">还没人换过底牌</p>
          <ol v-else class="log__list">
            <li v-for="(e, i) in community" :key="i">
              <b>{{ e.playerName }}</b>
              <span class="log__cards">
                <PlayingCard :card="e.before" size="result" corner-label="底" />
                <i>→</i>
                <PlayingCard :card="e.after" size="result" corner-label="底" />
              </span>
            </li>
          </ol>
        </section>

        <section class="log__group">
          <h3>换手牌 · 仅你可见 <span>{{ mine.length }}</span></h3>
          <p v-if="!myLooked" class="log__empty">你还在闷牌，看牌后才能回看换牌记录</p>
          <p v-else-if="!mine.length" class="log__empty">你还没换过手牌</p>
          <ol v-else class="log__list">
            <li v-for="(e, i) in mine" :key="i">
              <b>你</b>
              <span class="log__cards">
                <PlayingCard :card="e.before" size="result" corner-label="手" />
                <i>→</i>
                <PlayingCard :card="e.after" size="result" corner-label="手" />
              </span>
            </li>
          </ol>
        </section>
      </div>

      <div class="log__foot">
        <button type="button" class="btn btn--primary btn--block" @click="close">收起</button>
        <p class="viewer__tip">点击左侧空白处或按 Esc 可收起</p>
      </div>
    </aside>
  </div>
</template>
