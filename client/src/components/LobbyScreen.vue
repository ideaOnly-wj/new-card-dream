<script setup lang="ts">
import { computed } from 'vue';
import { animalOf, cups } from '../cards';
import { addBot, askLeave, isHost, kickPlayer, removeBot, S, startGame, updateConfig } from '../store';

const host = computed(isHost);
const players = computed(() => S.players);
const hasBot = computed(() => players.value.some((p) => p.isBot));
const baseOptions = [0.5, 1, 2];
const gradOptions = [
  { label: '1 人 · 6×', mult: [6] },
  { label: '2 人 · 6/5×', mult: [6, 5] },
  { label: '3 人 · 6/5/4×', mult: [6, 5, 4] },
];

const baseLabel = (b: number) => (b === 0.5 ? '半杯' : `${cups(b)} 杯`);
const gradOn = (mult: number[]) =>
  mult.length === S.config.multipliers.length &&
  mult.every((m, i) => m === S.config.multipliers[i]);

const startable = computed(() => S.canStart && players.value.length >= 2);

function setBase(b: number): void {
  if (!host.value) return;
  updateConfig({ base: b, multipliers: S.config.multipliers });
}

function setGrad(mult: number[]): void {
  if (!host.value) return;
  updateConfig({ base: S.config.base, multipliers: mult });
}
</script>

<template>
  <section class="screen screen--lobby">
    <div class="lobby__scroll">
      <header class="lobby__head">
        <p class="eyebrow">房间已建好 · {{ players.length }} 人</p>
        <h2 class="roomno">{{ S.roomId }}</h2>
        <p class="lobby__hint">把房间号和二维码给同桌的人</p>
      </header>
      <button type="button" class="rulesbtn lobby__rules" @click="S.rulesOpen = true">规则 ›</button>

      <div class="qr" :class="{ 'qr--loading': !S.qrDataUrl }">
        <img v-if="S.qrDataUrl" :src="S.qrDataUrl" alt="房间二维码" />
        <span v-else>二维码生成中…</span>
      </div>
      <p class="qr__url">{{ S.joinUrl || '—' }}</p>
      <p class="qr__note">扫码即可进房</p>

<ul class="lobby__players">
        <li v-for="p in players" :key="p.id">
          <span class="avatar" aria-hidden="true">{{ animalOf(p.id) }}</span>
          <span class="pname" :class="{ me: p.id === S.playerId }">
            {{ p.name }}{{ p.id === S.playerId ? '（你）' : '' }}{{ p.id === S.hostId ? ' · 房主' : '' }}{{
              p.isBot ? ' · 机器人' : ''
            }}{{ p.spectating ? ' · 观战' : '' }}
          </span>
          <button
            v-if="host && p.id !== S.playerId"
            type="button"
            class="kickbtn"
            :title="`把 ${p.name} 移出房间`"
            aria-label="移出房间"
            @click="kickPlayer(p.id)"
          >
            ×
          </button>
        </li>
      </ul>

      <div class="lobby__config">
        <h3>本局设置{{ host ? '（房主可改）' : '（房主设置）' }}</h3>
        <div class="cfgrow">
          <span>酒量基数</span>
          <div class="seg">
            <button
              v-for="b in baseOptions"
              :key="b"
              :class="{ 'is-on': S.config.base === b }"
              :disabled="!host"
              @click="setBase(b)"
            >
              {{ baseLabel(b) }}
            </button>
          </div>
        </div>
        <div class="cfgrow">
          <span>最小几人喝（倍数）</span>
          <div class="seg">
            <button
              v-for="g in gradOptions"
              :key="g.label"
              :class="{ 'is-on': gradOn(g.mult) }"
              :disabled="!host"
              @click="setGrad(g.mult)"
            >
              {{ g.label }}
            </button>
          </div>
        </div>
        <p class="cfgrow__note">最小的喝最多，其后按 5×、4× 递减</p>
        <div class="cfgrow">
          <span>机器人</span>
          <div class="seg">
            <button type="button" :disabled="!host || !hasBot" @click="removeBot">－ 减一个</button>
            <button type="button" :disabled="!host" @click="addBot">＋ 加一个</button>
          </div>
        </div>
      </div>
      
    </div>

    <div class="lobby__foot">
      <p class="lobby__dealer">
        每局都由房主发牌：<b>{{ host ? '你' : '房主' }}</b><br />
        <span>开牌结算后由房主发下一局</span>
      </p>
      <button v-if="host" class="btn btn--primary btn--block" :disabled="!startable" @click="startGame">
        {{ players.length < 2 ? '等够 2 人开牌' : '发牌' }}
      </button>
      <button v-else class="btn btn--primary btn--block" disabled>等房主发牌</button>
      <button class="btn btn--ghost btn--block btn--sm" @click="askLeave">离开房间</button>
    </div>
  </section>
</template>
