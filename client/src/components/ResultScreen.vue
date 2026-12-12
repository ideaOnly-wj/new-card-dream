<script setup lang="ts">
import { computed, ref } from 'vue';
import { animalOf, rankLabel, SUIT, cups } from '../cards';
import { askLeave, backToLobby, nextRound, S } from '../store';
import { useSeatFelt } from '../useSeatFelt';
import { ResultRow } from '../types';
import PlayingCard from './PlayingCard.vue';
import SwapLogOverlay from './SwapLogOverlay.vue';

const res = computed(() => S.result);
const logOpen = ref(false);
const detailOpen = ref(false);

const nextStarterName = computed(() => {
  const result = res.value;
  if (!result?.nextDealerId) return '';
  const dealerIndex = result.order.indexOf(result.nextDealerId);
  const id = dealerIndex >= 0 && result.order.length
    ? result.order[(dealerIndex + 1) % result.order.length]
    : result.nextDealerId;
  return S.players.find((p) => p.id === id)?.name ?? result.rows.find((p) => p.playerId === id)?.name ?? '';
});

const isHost = computed(() => Boolean(S.playerId) && S.hostId === S.playerId);
const nextText = computed(() => (isHost.value ? '发牌' : '等房主发牌'));
const lobbyText = computed(() => (isHost.value ? '回到大厅' : '等房主回到大厅'));

const rows = computed(() => res.value?.rows ?? []);
/** 桌上座位按座位号摆，和局内一致；名次只在金额和「最小」标上体现 */
const seatRows = computed(() => [...rows.value].sort((a, b) => a.seat - b.seat));
const meIndex = computed(() => Math.max(0, seatRows.value.findIndex((r) => r.playerId === S.playerId)));
const feltEl = ref<HTMLElement | null>(null);
const { seatStyle } = useSeatFelt(feltEl);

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
      <h2>{{ detailOpen ? '本局详情' : '本局结算' }}</h2>
      <div class="result__summary">
        <p v-if="minNames">最小 · {{ minNames }}</p>
        <p v-if="mine">你 · 本轮 <b>{{ cups(mine.total) }}</b> 杯 · 今晚 <b>{{ cups(myNight) }}</b> 杯</p>
      </div>
      <p class="result__sub">{{ subText }}</p>
    </header>

    <div v-if="!detailOpen" ref="feltEl" class="table-felt result__felt">
      <ul class="seats seats--tight">
        <li
          v-for="(r, i) in seatRows"
          :key="r.playerId"
          class="seat seat--result"
          :class="{ 'is-me': r.playerId === S.playerId, 'is-min': r.isMin }"
          :style="seatStyle(i, seatRows.length, meIndex)"
        >
          <span class="seat__main">
            <span class="seat__order">{{ r.seat }}</span>
            <span class="seat__avatar" aria-hidden="true">{{ animalOf(r.playerId) }}</span>
            <PlayingCard :card="r.hole" size="seat" corner-label="手" class="seat-card" />
          </span>
          <span class="seat__meta">
            <span class="seat__name" :title="r.name">{{ r.name }}</span>
            <span class="seat__result">{{ r.isMin ? '最小 · ' : '' }}本轮 {{ cups(r.total) }} 杯</span>
          </span>
          <span
            class="seat__badge seat__badge--type"
            :class="{ 'seat__badge--rare': r.type === 'trips' || r.type === 'straightFlush' }"
          >{{ r.typeLabel }}</span>
        </li>
      </ul>
      <div class="result__center">
        <PlayingCard :card="res.communityCard" size="seat" corner-label="底" class="result__community" />
      </div>
    </div>

    <ul v-else class="result__list">
      <li
        v-for="(r, i) in rows"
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
            <PlayingCard :card="r.hole" size="result" corner-label="手" />
            <span class="cell__label">手牌</span>
          </div>
          <div class="cell">
            <PlayingCard :card="r.community" size="result" corner-label="底" />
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
      <p class="result__next">下一局从 <b>{{ nextStarterName }}</b> 开始发牌</p>
      <button class="btn btn--primary btn--block" :disabled="!isHost" @click="nextRound">
        {{ nextText }}
      </button>
      <button class="btn btn--ghost btn--block btn--sm" :disabled="!isHost" @click="backToLobby">
        {{ lobbyText }}
      </button>
      <div class="result__tools">
        <button class="btn btn--ghost btn--sm" @click="detailOpen = !detailOpen">
          {{ detailOpen ? '收起详情' : '查看详情' }}
        </button>
        <button class="btn btn--ghost btn--sm" @click="logOpen = true">换牌记录</button>
        <button class="btn btn--ghost btn--sm" @click="askLeave">离开房间</button>
      </div>
    </div>
    <SwapLogOverlay v-if="logOpen" @close="logOpen = false" />
  </section>
</template>
