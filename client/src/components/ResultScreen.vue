<script setup lang="ts">
import { computed, ref } from 'vue';
import { rankLabel, SUIT, cups } from '../cards';
import { leaveRoom, nextRound, S } from '../store';
import { ResultRow } from '../types';
import PlayingCard from './PlayingCard.vue';
import SwapLogOverlay from './SwapLogOverlay.vue';

const res = computed(() => S.result);
const logOpen = ref(false);

const nextDealerName = computed(() => {
  if (!res.value) return '';
  const row = res.value.rows.find((r) => r.playerId === res.value!.nextDealerId);
  return row?.name ?? '';
});

const isNextDealer = computed(() => res.value?.nextDealerId === S.playerId);
const nextText = computed(() => (isNextDealer.value ? '发下一局' : `等 ${nextDealerName.value} 发牌`));

const subText = computed(() => {
  if (!res.value) return '';
  const comm = res.value.communityCard;
  const sym = SUIT[comm.s].sym;
  const bonus =
    res.value.trips || res.value.straightFlushes
      ? ` · 三同×${res.value.trips} 顺金×${res.value.straightFlushes}`
      : '';
  return `底牌 ${rankLabel(comm.r)}${sym} · 基数 ${cups(res.value.base)} 杯${bonus}`;
});

function breakdown(r: ResultRow): string {
  const base = res.value?.base ?? 0;
  const bits: string[] = [];
  if (r.swapHandCount) {
    bits.push(`换手牌×${r.swapHandCount} → ${cups(r.swapHandCount * base)} 杯`);
  }
  if (r.swapCommunityCount) {
    bits.push(`换底牌×${r.swapCommunityCount} → ${cups(r.swapCommunityCount * base * 2)} 杯`);
  }
  if (r.isMin) bits.push(`命中最小 ${r.mult}×基数 → ${cups(r.minCups)} 杯`);
  if (r.bonus && res.value) {
    bits.push(
      `加底 三同×${res.value.trips} · 顺金×${res.value.straightFlushes} → ${cups(r.bonus)} 杯`
    );
  }
  if (!bits.length) bits.push('本轮没喝');
  return bits.join(' · ');
}
</script>

<template>
  <section v-if="res" class="screen screen--result">
    <header class="result__head">
      <p class="eyebrow">开牌</p>
      <h2>本局结算</h2>
      <p class="result__sub">{{ subText }}</p>
    </header>

    <ul class="result__list">
      <li
        v-for="(r, i) in res.rows"
        :key="r.playerId"
        class="row"
        :class="{ 'is-min': r.isMin }"
        :style="{ animationDelay: `${i * 55}ms` }"
      >
        <div class="row__top">
          <span class="row__name">{{ r.name }}{{ r.playerId === S.playerId ? '（你）' : '' }}</span>
          <span v-if="r.isMin" class="tag tag--min">最小</span>
          <span class="tag">{{ r.typeLabel }}</span>
          <span class="row__total">{{ cups(r.total) }} 杯</span>
        </div>
        <div class="row__cards">
          <div class="cell">
            <PlayingCard :card="r.hole" size="result" />
            <span class="cell__label">手牌</span>
          </div>
          <div class="cell">
            <PlayingCard :card="r.community" size="result" />
            <span class="cell__label">底牌</span>
          </div>
          <div class="cell cell--fantasy">
            <PlayingCard :card="r.fantasy" size="result" />
            <span class="cell__label">幻想牌</span>
          </div>
        </div>
        <p class="row__break">{{ breakdown(r) }}</p>
      </li>
    </ul>

    <div class="result__foot">
      <p class="result__next">下一局由 <b>{{ nextDealerName }}</b> 发牌</p>
      <p class="result__hint">
        {{ isNextDealer ? '' : '只有本轮喝酒的人可以发牌，把手机交给 TA。' }}
      </p>
      <button class="btn btn--primary btn--block" :disabled="!isNextDealer" @click="nextRound">
        {{ nextText }}
      </button>
      <button class="btn btn--ghost btn--block btn--sm" @click="logOpen = true">换牌记录</button>
      <button class="btn btn--ghost btn--block btn--sm" @click="leaveRoom">离开房间</button>
    </div>
    <SwapLogOverlay v-if="logOpen" @close="logOpen = false" />
  </section>
</template>
