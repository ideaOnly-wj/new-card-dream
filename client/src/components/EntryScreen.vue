<script setup lang="ts">
import { onMounted, ref } from 'vue';
import PlayingCard from './PlayingCard.vue';
import { createRoom, joinRoom, S, toast } from '../store';
import { Card } from '../types';

const name = ref(S.name || '阿伟');
const room = ref('');
const botCount = ref(0);
const botOptions = [0, 1, 2, 3];
const busy = ref(false);

onMounted(() => {
  const q = new URLSearchParams(location.search).get('r');
  if (q) room.value = q.replace(/\D/g, '').slice(0, 6);
});

const demo: Array<[string, Card]> = [
  ['手牌', { r: 13, s: 's' }],
  ['底牌', { r: 8, s: 'h' }],
  ['幻想牌', { r: 8, s: 'c' }],
];

function cleanName(): string {
  return (name.value.trim() || '阿伟').replace(/[<>&"'`]/g, '').slice(0, 8) || '阿伟';
}

function cleanRoom(): string {
  return (room.value.trim() || '').replace(/\D/g, '').slice(0, 6);
}

function onCreate(): void {
  if (busy.value) return;
  busy.value = true;
  createRoom(cleanName(), botCount.value);
  setTimeout(() => (busy.value = false), 1200);
}

function onJoin(): void {
  if (busy.value) return;
  const r = cleanRoom();
  if (!r) {
    toast('先填房间号');
    return;
  }
  busy.value = true;
  joinRoom(cleanName(), r);
  setTimeout(() => (busy.value = false), 1200);
}
</script>

<template>
  <section class="screen screen--entry">
    <header class="entry__head">
      <p class="eyebrow">线下聚会 · 手机竖屏</p>
      <h1>梦幻炸金花</h1>
      <p class="entry__sub">
        手牌 + 明底牌 + 幻想牌，一圈无人换牌就开牌。<br />
        这一版只做一件事：把你自己那张牌，看得清清楚楚。
      </p>
    </header>

    <div class="entry__demo">
      <div class="demo__row">
        <template v-for="([label, card], i) in demo" :key="label">
          <span v-if="i > 0" class="demo__op">+</span>
          <div class="demo__cell">
            <PlayingCard :card="card" size="demo" />
            <span>{{ label }}</span>
          </div>
        </template>
      </div>
      <p class="demo__type">三张凑一手 <b>对子 8</b></p>
    </div>

    <div class="entry__form">
      <label class="field">
        <span>昵称</span>
        <input v-model="name" maxlength="8" autocomplete="off" />
      </label>
      <label class="field">
        <span>房间号</span>
        <input v-model="room" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="加入时填" />
      </label>
      <div class="field">
        <span>机器人</span>
        <div class="seg">
          <button
            v-for="n in botOptions"
            :key="n"
            type="button"
            :class="{ 'is-on': botCount === n }"
            @click="botCount = n"
          >
            {{ n ? `${n} 个` : '不加' }}
          </button>
        </div>
      </div>
      <button class="btn btn--primary btn--block" :disabled="busy" @click="onCreate">建房并坐下</button>
      <button class="btn btn--ghost btn--block" :disabled="busy" @click="onJoin">加入房间</button>
      <p class="tip">同一 WiFi 下扫码进房 · 服务端算牌</p>
    </div>

    <ul class="entry__rules">
      <li><b>手牌默认遮住</b> · 点击细看 · 按住速看 · 松手即遮</li>
      <li><b>过</b> 免费 · <b>换手牌</b> 喝 1×基数 · <b>换底牌</b> 喝 2×基数</li>
      <li>连续一圈全过且无人换牌 → 开牌，最小的按约定倍数喝</li>
    </ul>
  </section>
</template>
