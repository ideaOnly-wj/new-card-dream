<script setup lang="ts">
import { computed } from 'vue';
import { animalOf, cups } from '../cards';
import { addBot, askLeave, isHost, kickPlayer, removeBot, S, startGame, updateConfig } from '../store';

const host = computed(isHost);
const players = computed(() => S.players);
const hasBot = computed(() => players.value.some((p) => p.isBot));
const baseOptions = [0.5, 1, 2];
const minUnits = computed(() => S.config.multipliers[0] ?? 6);
/** 最小份数定首档，其余名次依次减 1 份 */
const gradOptions = computed(() => {
  const m = minUnits.value;
  return [
    { label: '1 人', mult: [m] },
    { label: '2 人', mult: [m, m - 1] },
    { label: '3 人', mult: [m, m - 1, m - 2] },
  ];
});
const minValue = computed(() => {
  const m = S.config.multipliers;
  return `${m.join('/')} 份 · ${m.map((v) => cups(v * S.config.base)).join('/')} 杯`;
});

const baseLabel = (b: number) => (b === 0.5 ? '半杯' : `${cups(b)} 杯`);
const gradOn = (mult: number[]) =>
  mult.length === S.config.multipliers.length &&
  mult.every((m, i) => m === S.config.multipliers[i]);

const startable = computed(() => S.canStart && players.value.length >= 2);

function setBase(b: number): void {
  if (!host.value) return;
  updateConfig({ ...S.config, base: b });
}

function setGrad(mult: number[]): void {
  if (!host.value) return;
  updateConfig({ ...S.config, multipliers: mult });
}

function stepMinUnits(d: number): void {
  if (!host.value) return;
  const n = Math.min(20, Math.max(3, minUnits.value + d));
  if (n === minUnits.value) return;
  updateConfig({
    ...S.config,
    multipliers: Array.from({ length: S.config.multipliers.length }, (_, i) => n - i),
  });
}

function stepSwapHand(d: number): void {
  if (!host.value) return;
  const n = Math.min(10, Math.max(1, S.config.swapHandUnits + d));
  updateConfig({ ...S.config, swapHandUnits: n });
}

function stepSwapCommunity(d: number): void {
  if (!host.value) return;
  const n = Math.min(20, Math.max(1, S.config.swapCommunityUnits + d));
  updateConfig({ ...S.config, swapCommunityUnits: n });
}

function setCountdown(on: boolean): void {
  if (!host.value) return;
  updateConfig({ ...S.config, countdown: on });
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
          <span>每份酒量</span>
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
          <span>最小几人喝</span>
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
        <div class="cfgrow">
          <span>最小的人喝</span>
          <div class="seg">
            <button :disabled="!host || minUnits <= 3" aria-label="减少最小份数" @click="stepMinUnits(-1)">－</button>
            <b class="seg__val">{{ minValue }}</b>
            <button :disabled="!host || minUnits >= 20" aria-label="增加最小份数" @click="stepMinUnits(1)">＋</button>
          </div>
        </div>
        <div class="cfgrow">
          <span>换手牌喝</span>
          <div class="seg">
            <button
              :disabled="!host || S.config.swapHandUnits <= 1"
              aria-label="减少换手牌份数"
              @click="stepSwapHand(-1)"
            >
              －
            </button>
            <b class="seg__val">
              {{ S.config.swapHandUnits }} 份 · {{ cups(S.config.swapHandUnits * S.config.base) }} 杯
            </b>
            <button
              :disabled="!host || S.config.swapHandUnits >= 10"
              aria-label="增加换手牌份数"
              @click="stepSwapHand(1)"
            >
              ＋
            </button>
          </div>
        </div>
        <div class="cfgrow">
          <span>换底牌喝</span>
          <div class="seg">
            <button
              :disabled="!host || S.config.swapCommunityUnits <= 1"
              aria-label="减少换底牌份数"
              @click="stepSwapCommunity(-1)"
            >
              －
            </button>
            <b class="seg__val">
              {{ S.config.swapCommunityUnits }} 份 · {{ cups(S.config.swapCommunityUnits * S.config.base) }} 杯
            </b>
            <button
              :disabled="!host || S.config.swapCommunityUnits >= 20"
              aria-label="增加换底牌份数"
              @click="stepSwapCommunity(1)"
            >
              ＋
            </button>
          </div>
        </div>
        <div class="cfgrow">
          <span>回合倒计时</span>
          <div class="seg">
            <button :class="{ 'is-on': S.config.countdown }" :disabled="!host" @click="setCountdown(true)">
              开启
            </button>
            <button :class="{ 'is-on': !S.config.countdown }" :disabled="!host" @click="setCountdown(false)">
              关闭
            </button>
          </div>
        </div>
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
