<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { animalOf, cups } from '../cards';
import { useSeatFelt } from '../useSeatFelt';
import {
  addBot,
  askLeave,
  hostSwapSeats,
  isHost,
  kickPlayer,
  removeBot,
  requestSeatSwap,
  resolveSeatSwap,
  S,
  startGame,
  THEME_LABEL,
  transferHost,
  updateConfig,
} from '../store';

const host = computed(isHost);
const players = computed(() => S.players);
const hasBot = computed(() => players.value.some((p) => p.isBot));
const transferTargets = computed(() => players.value.filter((p) => p.id !== S.playerId && !p.isBot));
const seatRequest = computed(() => S.seatRequest);
const seatRequestText = computed(() => {
  const req = seatRequest.value;
  if (!req) return '';
  const from = players.value.find((p) => p.id === req.fromId)?.name ?? '有人';
  const to = players.value.find((p) => p.id === req.toId)?.name ?? '空位';
  return `${from} 想和 ${to} 换座`;
});
const baseOptions = [0.5, 1, 2];

/** 围桌第一视角：自己固定在下方正中，其余按顺时针绕椭圆依次而坐（与局内一致） */
const meIndex = computed(() =>
  Math.max(0, (players.value.find((p) => p.id === S.playerId)?.seat ?? 1) - 1)
);
/** 大厅固定摆 8 个座位（服务端上限），空位用骨架占着，一眼看出还能坐几人 */
const slots = computed(() =>
  Array.from({ length: 8 }, (_, i) => players.value.find((p) => p.seat === i + 1) ?? null)
);
const feltEl = ref<HTMLElement | null>(null);

/** 房主摆座位：先点中一位，再点另一位互换；其他人点 ⇄ 是发起申请 */
const pick = ref<string | null>(null);

const configOpen = ref(false);
const configOn = ref(false);
function openConfig(): void {
  configOpen.value = true;
  requestAnimationFrame(() => (configOn.value = true));
}
function closeConfig(): void {
  configOpen.value = false;
  configOn.value = false;
}

/** 移出玩家前二次确认，避免右上角小按钮误触 */
const kickTarget = ref<{ id: string; name: string } | null>(null);
function askKick(p: { id: string; name: string }): void {
  kickTarget.value = { id: p.id, name: p.name };
}
function confirmKick(): void {
  if (kickTarget.value) kickPlayer(kickTarget.value.id);
  kickTarget.value = null;
}

/** 转让房主前二次确认，避免把房主交错了人 */
const transferTarget = ref<{ id: string; name: string } | null>(null);
function askTransfer(p: { id: string; name: string }): void {
  transferTarget.value = { id: p.id, name: p.name };
}
function confirmTransfer(): void {
  if (transferTarget.value) transferHost(transferTarget.value.id);
  transferTarget.value = null;
}

function onKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return;
  if (kickTarget.value) kickTarget.value = null;
  else if (transferTarget.value) transferTarget.value = null;
  else if (configOpen.value) closeConfig();
}
onMounted(() => document.addEventListener('keydown', onKey));
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));

const seatHint = computed(() => {
  if (!host.value) return '点 ⇄ 申请换座（等房主确认）';
  const p = players.value.find((x) => x.id === pick.value);
  return p ? `已选中 ${p.name}，再点 ⇄ 换位` : '点 ⇄ 选中一位，再点另一位换位';
});
function onSwapTap(id: string): void {
  if (!host.value) {
    requestSeatSwap(id);
    return;
  }
  if (pick.value === id) {
    pick.value = null;
    return;
  }
  if (pick.value) {
    hostSwapSeats(pick.value, id);
    pick.value = null;
    return;
  }
  pick.value = id;
}
watch(
  () => players.value.map((p) => p.id).join(),
  () => (pick.value = null)
);
const { seatStyle } = useSeatFelt(feltEl);

const dealerLabel = computed(() => {
  const id = S.dealerId || S.hostId;
  const p = players.value.find((x) => x.id === id);
  if (!p) return '房主';
  return p.id === S.playerId ? '你' : p.name;
});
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
    <button type="button" class="cornerbtn" @click="askLeave">离开</button>
    <div class="lobby__scroll">
      <div class="lobby__top">
        <header class="lobby__head">
          <p class="eyebrow">房间已建好 · {{ players.length }} 人</p>
          <h2 class="roomno">{{ S.roomId }}</h2>
          <p class="lobby__hint">把房间号和二维码给同桌的人</p>
        </header>
        <div class="qr" :class="{ 'qr--loading': !S.qrDataUrl }">
          <img v-if="S.qrDataUrl" :src="S.qrDataUrl" alt="房间二维码" />
          <span v-else>二维码生成中…</span>
        </div>
        <p class="qr__url">{{ S.joinUrl || '—' }}</p>
      </div>

      <div class="lobby__tools">
        <button type="button" class="rulesbtn" @click="S.rulesOpen = true">规则 ›</button>
        <button
          type="button"
          class="rulesbtn"
          :aria-label="`选择主题，当前${THEME_LABEL[S.theme]}`"
          @click="S.themeOpen = true"
        >
          主题 · {{ THEME_LABEL[S.theme] }}
        </button>
        <button type="button" class="rulesbtn" @click="openConfig">本局设置 ›</button>
      </div>

      <p class="seats__hint">围桌顺时针座次 · {{ seatHint }}</p>
      <p class="lobby__dealer">发牌者 <b>{{ dealerLabel }}</b>（之后由上一局最小者发牌）</p>
      <div ref="feltEl" class="table-felt lobby__felt">
        <ul class="seats seats--tight">
          <li
            v-for="(p, i) in slots"
            :key="p?.id ?? `empty-${i}`"
            class="seat seat--lobby"
            :class="{ 'is-me': p?.id === S.playerId, 'is-empty': !p, 'is-picked': p?.id === pick }"
            :style="seatStyle(i, slots.length, meIndex)"
            :aria-hidden="!p"
          >
            <template v-if="p">
              <span class="seat__order">{{ p.seat }}</span>
              <span class="seat__avatar" aria-hidden="true">{{ animalOf(p.id) }}</span>
              <span class="seat__name" :title="p.name">{{ p.name }}</span>
              <span
                v-if="p.id === S.dealerId || p.id === S.hostId"
                class="seat__badge"
              >{{ p.id === S.dealerId ? '发牌' : '房主' }}</span>
              <span v-if="host || p.id !== S.playerId" class="seat__ops">
                <button
                  type="button"
                  class="seatbtn"
                  :class="{ 'is-picked': pick === p.id }"
                  :title="host ? `换「${p.name}」的座位` : `申请和 ${p.name} 换座`"
                  aria-label="换座"
                  @click="onSwapTap(p.id)"
                >
                  ⇄
                </button>
                <button
                  v-if="host && p.id !== S.playerId"
                  type="button"
                  class="kickbtn"
                  :title="`把 ${p.name} 移出房间`"
                  aria-label="移出房间"
                  @click="askKick(p)"
                >
                  ×
                </button>
              </span>
            </template>
            <span v-else class="seat__empty">空位</span>
          </li>
        </ul>
      </div>

      <div v-if="seatRequest" class="seatreq">
        <span class="seatreq__text">{{ seatRequestText }}</span>
        <div v-if="host" class="seatreq__ops">
          <button type="button" class="seatreq__ok" @click="resolveSeatSwap(true)">同意</button>
          <button type="button" class="seatreq__no" @click="resolveSeatSwap(false)">拒绝</button>
        </div>
        <span v-else class="seatreq__wait">等房主确认</span>
      </div>

      <Teleport to=".app">
        <div v-if="configOpen" class="overlay theme" :class="{ 'is-on': configOn }" role="dialog" aria-modal="true" aria-label="本局设置">
          <div class="overlay__scrim" @click="closeConfig"></div>
          <div class="lobby__config theme__panel">
            <button type="button" class="overlay__close" aria-label="关闭本局设置" @click="closeConfig">×</button>
            <p class="overlay__eyebrow">本局设置</p>
            <h2 class="theme__title">{{ host ? '房主可改' : '房主设置' }}</h2>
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
        <div v-if="host && transferTargets.length" class="cfgrow">
          <span>转让房主</span>
          <div class="seg seg--wrap">
            <button v-for="p in transferTargets" :key="p.id" type="button" @click="askTransfer(p)">
              {{ p.name }}
            </button>
          </div>
        </div>
          </div>
        </div>

        <div v-if="kickTarget" class="overlay leaveconfirm is-on" role="dialog" aria-modal="true" aria-label="确认移出玩家">
          <div class="overlay__scrim overlay__scrim--solid" @click="kickTarget = null"></div>
          <div class="leaveconfirm__card">
            <h2>移出「{{ kickTarget.name }}」？</h2>
            <p>移出后他会离开这张桌子，想回来要重新进房。</p>
            <div class="leaveconfirm__actions">
              <button type="button" class="btn btn--ghost" @click="kickTarget = null">再想想</button>
              <button type="button" class="btn btn--primary" @click="confirmKick">确认移出</button>
            </div>
          </div>
        </div>

        <div v-if="transferTarget" class="overlay leaveconfirm is-on" role="dialog" aria-modal="true" aria-label="确认转让房主">
          <div class="overlay__scrim overlay__scrim--solid" @click="transferTarget = null"></div>
          <div class="leaveconfirm__card">
            <h2>把房主转给「{{ transferTarget.name }}」？</h2>
            <p>转让后对方可以改设置和发牌，你就变成普通玩家。</p>
            <div class="leaveconfirm__actions">
              <button type="button" class="btn btn--ghost" @click="transferTarget = null">再想想</button>
              <button type="button" class="btn btn--primary" @click="confirmTransfer">确认转让</button>
            </div>
          </div>
        </div>
      </Teleport>
    </div>

    <div class="lobby__foot">
      <button v-if="host" class="btn btn--primary btn--block" :disabled="!startable" @click="startGame">
        {{ players.length < 2 ? '等够 2 人开牌' : '发牌' }}
      </button>
      <button v-else class="btn btn--primary btn--block" disabled>等房主发牌</button>
    </div>
  </section>
</template>
