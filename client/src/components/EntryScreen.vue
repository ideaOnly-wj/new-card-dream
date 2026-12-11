<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import PlayingCard from './PlayingCard.vue';
import ScanSheet from './ScanSheet.vue';
import { readRoom, shouldAutoJoin } from '../roomCode';
import { createRoom, joinRoom, randomNickname, S, toast } from '../store';
import { Card } from '../types';

/** 第一次进来还没有昵称就随机发一个，免得被邀请来的人都叫「阿伟」 */
const name = ref(S.name || randomNickname());
/** 生成的名字立刻落盘：刷新不再换一个，个人设置里也能看到 */
if (!S.name) {
  S.name = name.value;
  try {
    localStorage.setItem('card-dream-name', name.value);
  } catch {
    /* 隐私模式忽略 */
  }
}
const room = ref('');
const fromInvite = ref(false);
/** 建房 / 加入 二选一，避免用户填了房间号还点“新建房间”；默认加入，因为大多数人是被叫来的 */
const mode = ref<'create' | 'join'>('join');
/** 浏览器不带 BarcodeDetector 就不显示扫码按钮，别给个点了没反应的入口 */
const canScan = 'BarcodeDetector' in window;
const scanning = ref(false);

/** 在个人设置里改了昵称，进房页的输入框跟着更新 */
watch(
  () => S.name,
  (v) => (name.value = v || name.value)
);

onMounted(() => {
  const q = new URLSearchParams(location.search).get('r');
  if (q) room.value = q.replace(/\D/g, '').slice(0, 6);
  fromInvite.value = room.value.length >= 4;
  // 别自动聚焦昵称框：离开房间回到这页时会弹键盘，看着像在逼人改昵称
  if (fromInvite.value) enterRoom(room.value);
});

const demo: Array<[string, Card]> = [
  ['手牌', { r: 14, s: 's' }],
  ['底牌', { r: 14, s: 'h' }],
  ['幻想牌', { r: 14, s: 'c' }],
];

function randomName(): void {
  name.value = randomNickname(name.value);
}

function cleanName(): string {
  return (name.value.trim() || '阿伟').replace(/[<>&"'`]/g, '').slice(0, 8) || '阿伟';
}

function cleanRoom(): string {
  return (room.value.trim() || '').replace(/\D/g, '').slice(0, 6);
}

/** 有房间号就直接进：邀请链接和扫码都是明确的进房意图，不再让用户点一次「加入房间」 */
function enterRoom(r: string): void {
  mode.value = 'join';
  room.value = r;
  if (shouldAutoJoin(r, S.roomId)) joinRoom(cleanName(), r);
}

function onScanned(text: string): void {
  if (!scanning.value) return; // 同一帧可能连报几次，只认第一次
  scanning.value = false;
  const r = readRoom(text);
  if (!r) {
    toast('没认出房间号，手动输入吧');
    return;
  }
  enterRoom(r);
}

function onCreate(): void {
  if (S.entering) return;
  createRoom(cleanName());
}

function onJoin(): void {
  if (S.entering) return;
  const r = cleanRoom();
  if (!r) {
    toast('先填房间号，或切到「新建房间」');
    return;
  }
  joinRoom(cleanName(), r);
}

/** 一个按钮，文案跟着模式走 */
const ctaLabel = computed(() => {
  if (mode.value === 'join') {
    if (S.entering === 'join') return '加入中…';
    return cleanRoom() ? `加入房间 ${cleanRoom()}` : '加入房间';
  }
  return S.entering === 'create' ? '建房中…' : '新建房间';
});
</script>

<template>
  <section class="screen screen--entry">
    <header class="entry__head">
      <h1>梦幻炸金花</h1>
    </header>

    <div class="entry__demo">
      <div class="demo__row">
        <template v-for="([label, card], i) in demo" :key="label">
          <span v-if="i > 0" class="demo__op">+</span>
          <div class="demo__cell">
            <PlayingCard
              :card="card"
              size="demo"
              :fantasy="label === '幻想牌'"
              :corner-label="label === '手牌' ? '手' : label === '底牌' ? '底' : ''"
            />
            <span>{{ label }}</span>
          </div>
        </template>
      </div>
    </div>

    <div class="entry__form">
      <div
        class="entry__modes"
        :class="{ 'entry__modes--create': mode === 'create' }"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'join'"
          :class="['entry__mode', { 'entry__mode--on': mode === 'join' }]"
          @click="mode = 'join'"
        >
          加入房间
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="mode === 'create'"
          :class="['entry__mode', { 'entry__mode--on': mode === 'create' }]"
          @click="mode = 'create'"
        >
          新建房间
        </button>
      </div>

      <label class="field">
        <span>昵称</span>
        <input v-model="name" maxlength="8" autocomplete="off" />
        <button type="button" class="btn btn--ghost btn--sm field__random" @click="randomName">
          🎲 随机
        </button>
      </label>

      <label class="field">
        <span>房间号</span>
        <input
          v-if="mode === 'join'"
          v-model="room"
          inputmode="numeric"
          maxlength="6"
          autocomplete="off"
          placeholder="朋友给你的 4 位数字"
        />
        <button
          v-if="mode === 'join' && canScan"
          type="button"
          class="btn btn--ghost btn--sm field__random"
          @click="scanning = true"
        >
          📷 扫码
        </button>
        <b v-if="mode === 'create'" class="field__note">建好房间后自动生成</b>
      </label>

      <button
        class="btn btn--primary btn--block"
        :disabled="!!S.entering"
        @click="mode === 'join' ? onJoin() : onCreate()"
      >
        {{ ctaLabel }}
      </button>

      <p class="tip">
        <template v-if="mode === 'join'">
          {{ fromInvite ? '房间号已填好，直接加入；想自己开一桌就切到「新建房间」' : '房间号问房主或看邀请链接；没有房间号就切到「新建房间」' }}
        </template>
        <template v-else>建好后把房间号或二维码发给朋友，他们用「加入房间」进来</template>
      </p>
    </div>

    <div class="entry__foot">
      <ul class="entry__rules">
        <li>每人 1 张手牌 + 1 张明底牌 + 1 张幻想牌</li>
        <li>过免费；换手牌、换底牌按房主设定的份数喝</li>
        <li>一圈全过就开牌（换底牌会重新计圈），最小的人按约定份数喝</li>
      </ul>

      <div class="entry__tools">
        <button type="button" class="rulesbtn" @click="S.rulesOpen = true">规则与牌型 ›</button>
      </div>
    </div>

    <ScanSheet v-if="scanning" @code="onScanned" @close="scanning = false" />
  </section>
</template>
