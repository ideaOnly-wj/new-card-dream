<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { cups } from '../cards';
import { REDUCE, Sound, haptic } from '../sound';
import { S } from '../store';
import { ResultPayload, ResultRow } from '../types';
import PlayingCard from './PlayingCard.vue';

const props = defineProps<{ result: ResultPayload }>();
const emit = defineEmits<{ (e: 'done'): void }>();

const on = ref(false);
const stage = ref<'intro' | 'reveal' | 'compare' | 'verdict'>('intro');
const index = ref(0);

let advance: (() => void) | null = null;
let lastTapAt = 0;
let skipped = false;

/** 开牌等待：快速模式提速，点击屏幕只推进当前一步，不跳过任何一人的亮牌 */
function waitStep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let timer = 0;
    const finish = () => {
      clearTimeout(timer);
      if (advance === finish) advance = null;
      resolve();
    };
    timer = window.setTimeout(finish, Math.max(40, ms * (S.fast ? 0.55 : 1)));
    advance = finish;
  });
}

function tapNext(): void {
  const now = Date.now();
  if (skipped || !advance || now - lastTapAt < 300) return;
  lastTapAt = now;
  advance?.();
}

function skipAll(): void {
  if (skipped) return;
  skipped = true;
  lastTapAt = Date.now();
  advance?.();
}

async function finishSkipped(): Promise<void> {
  const tapCooldown = 420 - (Date.now() - lastTapAt);
  if (tapCooldown > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, tapCooldown));
  emit('done');
}

const rowById = computed(() => new Map(props.result.rows.map((r) => [r.playerId, r])));

const revealIds = computed(() => {
  const ids = props.result.order;
  const d = ids.indexOf(props.result.dealerId);
  if (d < 0) return ids;
  return ids.map((_, k) => ids[(d + k + 1) % ids.length]);
});

const currentRow = computed<ResultRow | undefined>(() => rowById.value.get(revealIds.value[index.value]));
const mins = computed(() => props.result.rows.filter((r) => r.isMin));
const rare = computed(() => {
  const row = currentRow.value;
  return row ? row.type === 'trips' || row.type === 'straightFlush' : false;
});

const eyebrow = computed(() => {
  if (stage.value === 'intro') return '一圈全过';
  if (stage.value === 'verdict') return '判决';
  if (stage.value === 'compare') return '比牌';
  return '开牌';
});
const title = computed(() => (stage.value === 'verdict' ? '最小' : '开牌'));
const ticker = computed(() =>
  stage.value === 'reveal' ? `开牌 ${index.value + 1} / ${revealIds.value.length}` : ''
);

const verdictNote = computed(() => {
  const first = mins.value[0];
  if (!first) return '';
  const bits: string[] = [];
  if (first.swapCups > 0) bits.push('含换牌时已喝的罚酒');
  bits.push(`命中最小 ${first.mult} 份`);
  const bonus: string[] = [];
  if (props.result.trips) bonus.push(`豹子×${props.result.trips}`);
  if (props.result.straightFlushes) bonus.push(`同花顺×${props.result.straightFlushes}`);
  if (bonus.length) bits.push(`${bonus.join(' · ')} 加底`);
  return bits.join(' · ');
});

/** 只亮第一人的牌；杯数按全场本轮合计 */
const roundTotal = computed(() => props.result.rows.reduce((sum, r) => sum + r.total, 0));
const verdictLabel = computed(() =>
  mins.value.length > 1 ? `本轮最少 ${mins.value.length} 人喝酒` : '本轮最小'
);

const minCards = computed(() => {
  const first = mins.value[0];
  return first ? [first.hole, first.community, first.fantasy] : [];
});

onMounted(async () => {
  requestAnimationFrame(() => (on.value = true));
  Sound.init();
  Sound.lock();
  if (REDUCE) {
    emit('done');
    return;
  }
  await waitStep(900);
  if (skipped) return finishSkipped();
  stage.value = 'reveal';
  for (let i = 0; i < revealIds.value.length; i += 1) {
    index.value = i;
    Sound.tick(i);
    if (rare.value) {
      Sound.crown();
      haptic([16, 40, 16]);
    } else if (revealIds.value[i] === S.playerId) haptic(10);
    await waitStep(1050);
    if (skipped) return finishSkipped();
  }
  stage.value = 'compare';
  Sound.lock();
  await waitStep(1000);
  if (skipped) return finishSkipped();
  stage.value = 'verdict';
  Sound.gong();
  haptic(mins.value.some((m) => m.playerId === S.playerId) ? [30, 60, 30] : 20);
  await waitStep(2200);
  await finishSkipped();
});
</script>

<template>
  <div
    class="overlay showdown"
    :class="{ 'is-on': on }"
    role="dialog"
    aria-modal="true"
    aria-label="开牌"
    @click.stop="tapNext"
  >
    <div class="overlay__scrim overlay__scrim--solid"></div>
    <header class="showdown__top">
      <p class="overlay__eyebrow">{{ eyebrow }}</p>
      <h2 class="showdown__title">{{ title }}</h2>
      <div class="showdown__comm"><PlayingCard :card="result.communityCard" size="showdown" corner-label="底" /></div>
    </header>

    <div class="showdown__stage">
      <p v-if="stage === 'intro'" class="showdown__compare">
        开牌<span><i></i><i></i><i></i></span>
      </p>

      <div v-else-if="stage === 'reveal' && currentRow" class="reveal" :class="{ 'is-rare': rare }">
        <div class="reveal__head">
          <p class="reveal__name">
            {{ currentRow.name }}<em v-if="currentRow.playerId === S.playerId">你</em>
          </p>
          <p class="reveal__type">{{ currentRow.typeLabel }}</p>
        </div>
        <div class="reveal__cards">
          <div class="reveal__cell">
            <PlayingCard :card="currentRow.hole" size="reveal" corner-label="手" />
            <span class="card-label">手牌</span>
          </div>
          <div class="reveal__cell">
            <PlayingCard :card="currentRow.community" size="reveal" corner-label="底" />
            <span class="card-label">底牌</span>
          </div>
          <div class="reveal__cell reveal__cell--fantasy">
            <PlayingCard :card="currentRow.fantasy" size="reveal" fantasy />
            <span class="card-label">幻想牌</span>
          </div>
        </div>
      </div>

      <p v-else-if="stage === 'compare'" class="showdown__compare">
        比牌中<span><i></i><i></i><i></i></span>
      </p>

      <div v-else-if="stage === 'verdict' && mins.length" class="verdict">
        <p class="verdict__label">{{ verdictLabel }}</p>
        <p class="verdict__names">
          {{ mins[0].name }}<em v-if="mins[0].playerId === S.playerId"> 你</em>
        </p>
        <div class="verdict__cards">
          <PlayingCard
            v-for="(card, i) in minCards"
            :key="i"
            :card="card"
            size="verdict"
            :corner-label="i === 0 ? '手' : i === 1 ? '底' : ''"
            :fantasy="i === 2"
          />
        </div>
        <p class="verdict__drink">本轮共喝 <b>{{ cups(roundTotal) }}</b> 杯</p>
        <p class="verdict__note">{{ verdictNote }}</p>
      </div>
    </div>

    <p class="showdown__ticker">{{ ticker }}</p>
    <div class="showdown__controls">
      <button type="button" class="showdown__skip-button" @click.stop="skipAll">一键跳过</button>
      <p class="showdown__skip">点击屏幕逐步继续</p>
    </div>
  </div>
</template>
