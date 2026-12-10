<script setup lang="ts">
import { computed } from 'vue';
import { SUIT, SUIT_CN, rankLabel } from '../cards';
import { Card } from '../types';

const props = withDefaults(
  defineProps<{
    card?: Card | null;
    size?: string;
    back?: boolean;
    hidden?: boolean;
    /** 幻想牌：全息卡面 + 角标，和普通牌区分开 */
    fantasy?: boolean;
    /** 右上角角标文字 */
    cornerLabel?: string;
  }>(),
  { card: null, size: 'hand', back: false, hidden: false, fantasy: false, cornerLabel: '' }
);

const showFront = computed(() => !props.back && !!props.card);
const red = computed(() => (showFront.value && props.card ? SUIT[props.card.s].red : false));
const marked = computed(() => !!props.card && (props.card.r === 6 || props.card.r === 9));
const rank = computed(() => (props.card ? rankLabel(props.card.r) : ''));
const sym = computed(() => (props.card ? SUIT[props.card.s].sym : ''));
const label = computed(() =>
  props.card && showFront.value ? `${SUIT_CN[props.card.s]}${rankLabel(props.card.r)}` : '牌背'
);
</script>

<template>
  <div
    class="card"
    :class="[`card--${size}`, { 'card--red': red, 'card--back': !showFront, 'card--fantasy': fantasy && showFront, 'is-hidden': hidden }]"
    :role="showFront ? 'img' : undefined"
    :aria-label="showFront ? label : undefined"
    :aria-hidden="showFront ? undefined : true"
  >
    <span v-if="cornerLabel" class="card__ghost">{{ cornerLabel }}</span>
    <template v-if="showFront">
      <span v-if="fantasy" class="card__ghost" aria-hidden="true">幻</span>
      <span class="card__corner card__corner--tl">
        <b :class="{ 'card__rank--marked': marked }">{{ rank }}</b><i>{{ sym }}</i>
      </span>
      <span class="card__watermark">{{ sym }}</span>
      <span class="card__corner card__corner--br">
        <b :class="{ 'card__rank--marked': marked }">{{ rank }}</b><i>{{ sym }}</i>
      </span>
    </template>
  </div>
</template>
