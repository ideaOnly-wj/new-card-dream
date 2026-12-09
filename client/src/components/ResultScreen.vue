<script setup lang="ts">
import { computed, ref } from 'vue';
import { rankLabel, SUIT, cups } from '../cards';
import { askLeave, nextRound, S } from '../store';
import { ResultRow } from '../types';
import PlayingCard from './PlayingCard.vue';
import SwapLogOverlay from './SwapLogOverlay.vue';

const res = computed(() => S.result);
const logOpen = ref(false);

const nextDealerName = computed(() => {
  const id = res.value?.nextDealerId;
  if (!id) return '';
  return S.players.find((p) => p.id === id)?.name ?? '';
});

const isHost = computed(() => Boolean(S.playerId) && S.hostId === S.playerId);
const nextText = computed(() => (isHost.value ? '发下一局' : `等 ${nextDealerName.value} 发牌`));

const mine = computed(() => res.value?.rows.find((r) => r.playerId === S.playerId) ?? null);
const minNames = computed(() =>
  (res.value?.rows.filter((r) => r.isMin) ?? []).map((r) => `${r.name} ${cups(r.total)} 杯`).join(' / ')
);
const myNight = computed(() => S.nightCups[S.playerId] ?? 0);

/** 加底只在真出现时提，避免「豹子×0 · 同花顺×0」这种噪音 */
const bonusText = computed(() => {
  if (!res.value) return '';
  const bits: string[] = [];
  if (res.value.trips) bits.push(`豹子×${res.value.trips}`);
  if (res.value.straightFlushes) bits.push(`同花顺×${res.value.straightFlushes}`);
  return bits.join(' · ');
});

const subText = computed(() => {
  if (!res.value) return '';
  const comm = res.value.communityCard;
  const sym = SUIT[comm.s].sym;
  const bonus = bonusText.value ? ` · ${bonusText.value}` : '';
  return `底牌 ${rankLabel(comm.r)}${sym} · 每份 ${cups(res.value.base)} 杯${bonus}`;
});

function breakdown(r: ResultRow): string {
  const base = res.value?.base ?? 0;
  const handUnits = res.value?.swapHandUnits ?? 1;
  const commUnits = res.value?.swapCommunityUnits ?? 2;
  const bits: string[] = [];
  if (r.swapHandCount) {
    bits.push(`换手牌×${r.swapHandCount} → ${cups(r.swapHandCount * base * handUnits)} 杯`);
  }
  if (r.swapCommunityCount) {
    bits.push(`换底牌×${r.swapCommunityCount} → ${cups(r.swapCommunityCount * base * commUnits)} 杯`);
  }
  if (r.isMin) bits.push(`命中最小 ${r.mult} 份 → ${cups(r.minCups)} 杯`);
  if (r.bonus && res.value) {
    bits.push(`加底 ${bonusText.value} → ${cups(r.bonus)} 杯`);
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
      <div class="result__summary">
        <p v-if="minNames">最小 · {{ minNames }}</p>
        <p v-if="mine">你 · 本轮 <b>{{ cups(mine.total) }}</b> 杯 · 今晚 <b>{{ cups(myNight) }}</b> 杯</p>
      </div>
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
          <span class="tag" :class="{ 'tag--rare': r.type === 'trips' || r.type === 'straightFlush' }">
            {{ r.typeLabel }}
          </span>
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
            <PlayingCard :card="r.fantasy" size="result" fantasy />
            <span class="cell__label">幻想牌</span>
          </div>
        </div>
        <p class="row__break">{{ breakdown(r) }}</p>
      </li>
    </ul>

    <div class="result__foot">
      <p class="result__next">下一局由 <b>{{ nextDealerName }}</b> 发牌</p>
      <button class="btn btn--primary btn--block" :disabled="!isHost" @click="nextRound">
        {{ nextText }}
      </button>
      <div class="result__tools">
        <button class="btn btn--ghost btn--sm" @click="logOpen = true">换牌记录</button>
        <button class="btn btn--ghost btn--sm" @click="askLeave">离开房间</button>
      </div>
    </div>
    <SwapLogOverlay v-if="logOpen" @close="logOpen = false" />
  </section>
</template>
