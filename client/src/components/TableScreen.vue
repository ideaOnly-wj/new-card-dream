<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { animalOf, cups } from '../cards';
import { REDUCE, Sound, haptic } from '../sound';
import { useSeatFelt } from '../useSeatFelt';
import { CHAT_MAX, S, act, askLeave, isMyTurn, markLooked, playerById, sendChat, toast } from '../store';
import { bubbleClass } from '../bubbles';
import CardViewer from './CardViewer.vue';
import ChatSheet from './ChatSheet.vue';
import PlayingCard from './PlayingCard.vue';
import SwapLogOverlay from './SwapLogOverlay.vue';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let dealSkip: (() => void) | null = null;

/** 发牌演出等待：快速模式减半，点击牌桌可立即推进当前一步 */
function waitDeal(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let timer = 0;
    const finish = () => {
      clearTimeout(timer);
      if (dealSkip === finish) dealSkip = null;
      resolve();
    };
    timer = window.setTimeout(finish, Math.max(40, ms * (S.fast ? 0.5 : 1)));
    dealSkip = finish;
  });
}

function skipDeal(): void {
  dealSkip?.();
}


const tableEl = ref<HTMLElement | null>(null);
const fxLayerEl = ref<HTMLElement | null>(null);

const dealing = ref(false);
const dealStage = ref('');
const dealtIds = ref<string[]>([]);
const landingIds = ref<string[]>([]);
const sleeveIncoming = ref(false);
const commHidden = ref(false);
const commDealIn = ref(false);

const busy = ref<null | 'deal' | 'swapCommunity'>(null);
const handGlow = ref(false);
const glowComm = ref(false);
const commPhase = ref<'idle' | 'out' | 'in'>('idle');
const commDisplayOld = ref(false);
const commTension = ref(false);

const viewerOpen = ref(false);
const logOpen = ref(false);
const selectedPlayer = ref<(typeof S.players)[number] | null>(null);
/** 手牌是否翻到牌面（点击切换）；翻牌不动长按速览那套 */
const handFlipped = ref(false);
/** 换手牌的新牌飞行中：落地前不亮「闷牌」 */
const handSwapping = ref(false);
let acceptTimer: number | undefined;
let acceptTries = 0;

const peekOn = ref(false);
let holdTimer: number | undefined;
let clock: number | undefined;
let pressed = false;
let pressStart = 0;
let peekActive = false;

const currentPlayer = computed(() => playerById(S.currentPlayerId));
const playingCount = computed(() => S.players.filter((p) => !p.spectating).length);
const now = ref(Date.now());
const turnLeft = computed(() =>
  S.turnDeadline ? Math.max(0, Math.ceil((S.turnDeadline - now.value) / 1000)) : 0
);
const canAct = computed(
  () => isMyTurn() && !busy.value && !dealing.value && !S.pending && !S.offeredCard
);
const canView = computed(
  () =>
    S.screen === 'table' &&
    !S.spectating &&
    !busy.value &&
    !dealing.value &&
    !viewerOpen.value &&
    Boolean(S.myHand)
);

const turnText = computed(() => {
  if (S.spectating) return '观战中 · 有空座时入座';
  if (dealing.value) return '发牌中…';
  if (busy.value === 'swapCommunity') return '换底牌…';
  if (isMyTurn()) {
    if (S.pending === 'pass') return '确认开牌中…';
    return S.pending ? '确认换牌中…' : '轮到你';
  }
  const p = currentPlayer.value;
  return p ? `轮到 ${p.name}` : '等待开牌';
});

/** 「这一过就开牌」按钮和确认框同源，避免两处判断走散 */
const isLastPass = computed(() => S.passStreak + 1 >= playingCount.value);
const passHint = computed(() => (isLastPass.value ? '最后一过 · 开牌' : '不喝'));

const badgeText = computed(() => {
  if (dealing.value) return '';
  // 换手牌的新牌还在飞，先别报「闷牌」，落地再说
  if (handSwapping.value) return '';
  return myLooked.value ? '已看' : '闷牌';
});

const handHint = computed(() => {
  if (dealing.value) return '发牌中…';
  return handFlipped.value ? '点击扣回 · 按住速览' : '点击翻牌 · 按住速览';
});

const confirmInfo = computed(() => {
  if (!S.pending) return null;
  if (S.pending === 'pass') {
    return { text: '这一过将直接开牌，确定吗？', okText: '确认开牌' };
  }
  const mult = S.pending === 'swapHand' ? S.config.swapHandUnits : S.config.swapCommunityUnits;
  const label = S.pending === 'swapHand' ? '换手牌' : '换底牌';
  const okText = `确认${label}`;
  // 「换完还得点过」是这里唯一会咬人的规则，放在动手的那一刻说
  return { text: `${label} · 喝 ${mult} 份（${cups(S.config.base * mult)} 杯）· 抽完仍要点「过」`, okText };
});

/** 座位第二行：本轮杯数 + 换手/换底分开计数，别把「给全场换底」和「给自己换手」混成一个数 */
const seatMeta = (p: { drinks: number; swapHandCount: number; swapCommunityCount: number }) => {
  const bits = [`${cups(p.drinks)}杯`];
  if (p.swapHandCount > 0) bits.push(`换手${p.swapHandCount}`);
  if (p.swapCommunityCount > 0) bits.push(`换底${p.swapCommunityCount}`);
  return bits.join(' ');
};

/** 围桌第一视角：自己固定在下方正中，其余按顺时针绕椭圆依次而坐 */
const seatedPlayers = computed(() => S.players.filter((p) => p.seat > 0));
const seatMeIndex = computed(() => {
  const index = seatedPlayers.value.findIndex((p) => p.id === S.playerId);
  return index >= 0 ? index : seatedPlayers.value.length;
});
/** 座位圈不画自己：自己就是最下面那块操作区 */
const ringSeats = computed(() =>
  seatedPlayers.value.map((p, i) => ({ p, i })).filter(({ p }) => p.id !== S.playerId)
);
const myself = computed(() => playerById(S.playerId));
/** 自己有没有看牌：公开状态，由服务端广播 */
const myLooked = computed(() => Boolean(myself.value?.looked));
/** 真看到牌面时才上报（翻牌 / 按住速览），选择不看就不发 */
function seeHand(): void {
  if (S.myHand && !myLooked.value) markLooked();
}
/** 和座位圈的 is-turn 同一条件，保证高亮同步 */
const myTurnSeat = computed(() => S.currentPlayerId === S.playerId && S.phase === 'playing');
const feltEl = ref<HTMLElement | null>(null);
const { seatStyle } = useSeatFelt(feltEl);

const myDrinks = computed(() => playerById(S.playerId)?.drinks ?? 0);
const myNight = computed(() => S.nightCups[S.playerId] ?? 0);

/* 罚酒归因：谁的杯数涨了，就在座位上飘一下「+0.5 杯」 */
const drinkPops = ref<Record<string, string>>({});
const popTimers = new Map<string, number>();
const prevDrinks = new Map<string, number>();
const prevSwapCounts = new Map<string, { hand: number; community: number }>();

function syncDrinks(force = false): void {
  for (const p of S.players) {
    const prev = prevDrinks.get(p.id);
    const swaps = prevSwapCounts.get(p.id);
    const swapped = Boolean(swaps && (p.swapHandCount > swaps.hand || p.swapCommunityCount > swaps.community));
    prevDrinks.set(p.id, p.drinks);
    prevSwapCounts.set(p.id, { hand: p.swapHandCount, community: p.swapCommunityCount });
    if (swapped) {
      clearTimeout(popTimers.get(p.id));
      const next = { ...drinkPops.value };
      delete next[p.id];
      drinkPops.value = next;
    }
    if (force || prev === undefined || p.drinks <= prev || swapped) continue;
    drinkPops.value = { ...drinkPops.value, [p.id]: `+${cups(p.drinks - prev)} 杯` };
    clearTimeout(popTimers.get(p.id));
    popTimers.set(
      p.id,
      window.setTimeout(() => {
        const next = { ...drinkPops.value };
        delete next[p.id];
        drinkPops.value = next;
      }, 1800)
    );
  }
  for (const id of [...prevDrinks.keys()]) {
    if (!S.players.some((p) => p.id === id)) {
      prevDrinks.delete(id);
      prevSwapCounts.delete(id);
    }
  }
}

watch(
  () => S.players.map((p) => `${p.id}:${p.drinks}`).join('|'),
  () => syncDrinks(),
  { flush: 'post' }
);

/* 局内气泡：事件（换牌）和聊天共用一条栈，但同一个 key 只留最新一条，
   免得连点把气泡堆起来盖住牌桌；聊天只露前 24 字，全文在聊天记录里 */
type BubbleKind = 'event' | 'chat';
type Bubble = { id: number; text: string; kind: BubbleKind; key: string };
const bubbles = ref<Record<string, Bubble[]>>({});
const sayTimers = new Map<number, number>();
let bubbleSeq = 0;
const BUBBLE_KEEP = 3;
const CHAT_PREVIEW = 24;
let seatSnap = new Map<string, { hand: number; comm: number; passed: boolean }>();

function say(who: string, text: string, kind: BubbleKind = 'event', key = ''): void {
  const rest = (bubbles.value[who] ?? []).filter((b) => !key || b.key !== key);
  const chars = Array.from(text);
  const shown =
    kind === 'chat' && chars.length > CHAT_PREVIEW ? `${chars.slice(0, CHAT_PREVIEW).join('')}…` : text;
  const entry = { id: (bubbleSeq += 1), text: shown, kind, key };
  bubbles.value = { ...bubbles.value, [who]: [...rest, entry].slice(-BUBBLE_KEEP) };
  sayTimers.set(
    entry.id,
    window.setTimeout(
      () => {
        sayTimers.delete(entry.id);
        const left = (bubbles.value[who] ?? []).filter((b) => b.id !== entry.id);
        const next = { ...bubbles.value };
        if (left.length) next[who] = left;
        else delete next[who];
        bubbles.value = next;
      },
      // 字越多停得越久，40 字的消息多给两秒才看得完
      2600 + Math.min(chars.length, CHAT_PREVIEW) * 60
    )
  );
}

function clearBubbles(): void {
  sayTimers.forEach((t) => clearTimeout(t));
  sayTimers.clear();
  bubbles.value = {};
}

/** 换牌和「过」都从公开的座位字段里比对出来，别人的动作也能看到；「过」另有座位上的常驻胶囊表示 */
watch(
  () => S.players.map((p) => `${p.id}:${p.swapHandCount}:${p.swapCommunityCount}:${p.passed}`).join('|'),
  () => {
    if (S.phase === 'playing') {
      for (const p of S.players) {
        const prev = seatSnap.get(p.id);
        if (!prev) continue;
        if (p.passed && !prev.passed) say(p.id, '过！', 'event', 'pass');
        if (p.swapHandCount > prev.hand) {
          say(p.id, `换手牌 +${cups(S.config.base * S.config.swapHandUnits)} 杯`, 'event', 'swapHand');
        }
        if (p.swapCommunityCount > prev.comm) {
          say(p.id, `换底牌 +${cups(S.config.base * S.config.swapCommunityUnits)} 杯`, 'event', 'swapCommunity');
        }
      }
    }
    seatSnap = new Map(
      S.players.map((p) => [p.id, { hand: p.swapHandCount, comm: p.swapCommunityCount, passed: p.passed }])
    );
  },
  { flush: 'post' }
);

/* 群聊：谁说话，谁头顶冒一句（和自己的气泡同一个栈，同一个人只留最新一条） */
watch(
  () => S.lastChat.seq,
  () => {
    if (S.lastChat.id && S.lastChat.text) say(S.lastChat.id, S.lastChat.text, 'chat', 'chat');
  },
  { flush: 'post' }
);

const chatOpen = ref(false);
const draft = ref('');

/** 快捷短语常驻在输入框上方，一点就发，和手打消息一样是普通聊天；按常用程度排，横滑看后面 */
const QUICK = ['先过一手', '等我一下', '敬大家一杯 🍻', '手下留情', '开牌吧', '换底你不炸了嘛？', '再来一局', '今晚不醉不归'];

/** 手滑连点别把同一句刷屏 */
let lastPhrase = { text: '', at: 0 };
function sendQuick(text: string): void {
  if (text === lastPhrase.text && Date.now() - lastPhrase.at < 1000) return;
  lastPhrase = { text, at: Date.now() };
  sendChat(text);
}

function send(): void {
  const text = draft.value.trim();
  if (!text) return;
  sendChat(text);
  draft.value = '';
}

/* ---------- 行动 ---------- */
function requestAct(type: 'pass' | 'swapHand' | 'swapCommunity'): void {
  if (!canAct.value) {
    // 按钮用 aria-disabled，点击能进来：只在「单纯没轮到你」时解释，其余状态已有自己的提示
    if (!S.pending && !S.offeredCard && !busy.value && !dealing.value) toast('还没轮到你');
    return;
  }
  Sound.init();
  if (type === 'pass') {
    // 这一过刚好凑满一圈就直接开牌，先确认避免误触
    if (isLastPass.value) {
      S.pending = 'pass';
      Sound.tick(1);
      return;
    }
    Sound.pass();
    haptic(8);
    act('pass');
    return;
  }
  S.pending = type;
  Sound.tick(1);
}

function confirmOk(): void {
  const t = S.pending;
  if (!t) return;
  S.pending = null;
  Sound.init();
  if (t === 'pass') {
    Sound.pass();
    haptic(8);
  }
  act(t);
}

function confirmCancel(): void {
  S.pending = null;
}

/** 轮到自己时给一次声音 + 短震动，手机放桌上也知道该动了；没有震动马达就闪一下边框 */
const nudge = ref(false);
let nudgeTimer: number | undefined;

function alertTurn(): void {
  Sound.turn();
  if (haptic([8, 40, 8])) return;
  clearTimeout(nudgeTimer);
  nudge.value = true;
  nudgeTimer = window.setTimeout(() => (nudge.value = false), 1600);
}

watch(
  () => isMyTurn() && !dealing.value,
  (mine, was) => {
    if (mine && !was) alertTurn();
    else if (!mine && S.pending) S.pending = null;
  }
);

/* ---------- 发牌演出工具（Web Animations，对齐原型） ---------- */
type Box = { x: number; y: number; w: number; h: number };
const doneAnim = (anim?: Animation): Promise<void> =>
  anim ? anim.finished.catch(() => {}) : Promise.resolve();

function boxOf(el: Element | null): Box {
  if (!el) return { x: 0, y: 0, w: 0, h: 0 };
  const r = el.getBoundingClientRect();
  const base = tableEl.value?.getBoundingClientRect();
  if (!base) return { x: r.left, y: r.top, w: r.width, h: r.height };
  return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
}

const centerOf = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

function buildDeck(box: Box): HTMLElement {
  const deck = document.createElement('div');
  deck.className = 'fx-deck';
  deck.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px`;
  for (let i = 0; i < 4; i += 1) {
    const c = document.createElement('div');
    c.className = 'card card--community card--back';
    c.style.cssText = `position:absolute;left:${i * 1.5}px;top:${-i * 2}px;width:100%;height:100%`;
    deck.appendChild(c);
  }
  fxLayerEl.value?.appendChild(deck);
  return deck;
}

function flyGhost(from: Box, to: Box, duration = 440, spin = -8) {
  const ghost = document.createElement('div');
  ghost.className = 'card card--seat card--back fx-ghost';
  ghost.style.cssText = `left:${to.x}px;top:${to.y}px;width:${to.w}px;height:${to.h}px`;
  const dx = centerOf(from).x - centerOf(to).x;
  const dy = centerOf(from).y - centerOf(to).y;
  const scale = from.w / Math.max(to.w, 1);
  const arc = Math.min(44, Math.max(18, Math.hypot(dx, dy) * 0.1));
  fxLayerEl.value?.appendChild(ghost);
  const anim = ghost.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) rotate(${spin}deg) rotateX(-18deg) scale(${scale})`,
        opacity: 0.92,
      },
      {
        transform: `translate(${dx * 0.52}px, ${dy * 0.52 - arc}px) rotate(${spin * 0.45}deg) rotateX(12deg) scale(${Math.sqrt(scale)})`,
        opacity: 1,
        offset: 0.56,
      },
      { transform: 'translate(0, 0) rotate(0deg) rotateX(0deg) scale(1)', opacity: 1 },
    ],
    { duration, easing: 'cubic-bezier(.2, .85, .25, 1)', fill: 'both' }
  );
  return { ghost, anim };
}

function ripple(box: Box): void {
  if (REDUCE) return;
  const { x, y } = centerOf(box);
  // 双圈错峰：内圈先扩散，外圈更大更淡
  [
    { delay: 0, from: 0.26, to: 1.7, alpha: 0.55 },
    { delay: 120, from: 0.26, to: 2.1, alpha: 0.28 },
  ].forEach(({ delay, from, to, alpha }) => {
    const el = document.createElement('span');
    el.className = 'fx-ripple';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    fxLayerEl.value?.appendChild(el);
    el.animate(
      [
        { transform: `translate(-50%, -50%) scale(${from})`, opacity: alpha },
        { transform: `translate(-50%, -50%) scale(${to})`, opacity: 0 },
      ],
      { duration: 720, delay, easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'both' }
    ).finished.then(() => el.remove()).catch(() => {});
  });
}

/* ---------- 发牌 / 换牌动画（由服务端状态驱动） ---------- */
async function runDeal(): Promise<void> {
  if (dealing.value) return;
  Sound.init();
  dealing.value = true;
  busy.value = 'deal';
  handFlipped.value = false;
  dealtIds.value = [];
  landingIds.value = [];
  sleeveIncoming.value = false;
  commHidden.value = true;
  commDealIn.value = false;
  commTension.value = false;
  dealStage.value = '洗牌…';

  const table = tableEl.value;
  const commCard = table?.querySelector<HTMLElement>('.community-card') ?? null;
  const myCard = table?.querySelector<HTMLElement>('.my-card') ?? null;
  // 座位上没有自己，按 id 取牌位，不能用序号
  const seatCardOf = (id: string) =>
    table?.querySelector<HTMLElement>(`.seats .seat[data-id="${id}"] .card`) ?? null;

  if (!table || !commCard || !myCard || !fxLayerEl.value || REDUCE) {
    dealtIds.value = S.players.map((p) => p.id);
    commHidden.value = false;
    dealing.value = false;
    busy.value = null;
    dealStage.value = '';
    return;
  }

  try {
    const sp = S.fast ? 0.5 : 1;
    await waitDeal(220);
    const deckBox = boxOf(commCard);
    const deck = buildDeck(deckBox);
    deck.animate(
      [
        { opacity: 0, transform: 'translateY(10px) scale(.86)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260 * sp, easing: 'ease-out', fill: 'both' }
    );
    Sound.shuffle();
    await doneAnim(
      deck.animate(
        [
          { transform: 'translateX(0) rotate(0)' },
          { transform: 'translateX(-4px) rotate(-2.2deg)' },
          { transform: 'translateX(4px) rotate(2.2deg)' },
          { transform: 'translateX(-2px) rotate(-1deg)' },
          { transform: 'none' },
        ],
        { duration: 920 * sp, easing: 'ease-in-out' }
      )
    );

    const n = S.players.length;
    const myIndex = S.players.findIndex((p) => p.id === S.playerId);
    const di = S.players.findIndex((p) => p.id === S.dealerId);
    const start = di >= 0 ? di : 0;

    for (let k = 1; k <= n; k += 1) {
      const idx = (start + k) % n;
      const player = S.players[idx];
      const target = idx === myIndex ? myCard : seatCardOf(player.id);
      dealStage.value = `发牌中 · ${k}/${n}`;

      const { ghost, anim } = flyGhost(deckBox, boxOf(target), 440 * sp, -8);
      Sound.deal();
      await doneAnim(anim);
      ghost.remove();
      Sound.land();

      dealtIds.value = [...dealtIds.value, player.id];
      landingIds.value = [...landingIds.value, player.id];
      setTimeout(() => {
        landingIds.value = landingIds.value.filter((id) => id !== player.id);
      }, 220 * sp);
      if (idx === myIndex) {
        sleeveIncoming.value = true;
        setTimeout(() => (sleeveIncoming.value = false), 1000 * sp);
      }
      haptic(6);
      await waitDeal(360 + (idx === myIndex ? 140 : 0));
    }

    // 底牌悬念：灯光收紧、牌堆轻抬，再慢慢翻开
    dealStage.value = '底牌翻开';
    commTension.value = true;
    Sound.tension();
    deck.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(-7px) scale(1.03)' },
      ],
      { duration: 900 * sp, easing: 'ease-in-out', fill: 'both' }
    );
    await waitDeal(950);

    commHidden.value = false;
    commDealIn.value = true;
    Sound.reveal();
    haptic(12);
    ripple(deckBox);
    commTension.value = false;
    deck.animate(
      [
        { opacity: 1, transform: 'translateY(-7px) scale(1.03)' },
        { opacity: 0, transform: 'translateY(-22px) scale(1.08)' },
      ],
      { duration: 280 * sp, easing: 'ease-out', fill: 'forwards' }
    ).finished.then(() => deck.remove()).catch(() => {});
    await waitDeal(560);
  } finally {
    landingIds.value = [];
    sleeveIncoming.value = false;
    commTension.value = false;
    commDealIn.value = false;
    dealtIds.value = S.players.map((p) => p.id);
    commHidden.value = false;
    fxLayerEl.value?.querySelectorAll('.fx-ghost, .fx-deck, .fx-ripple').forEach((el) => el.remove());
    dealing.value = false;
    busy.value = null;
    dealStage.value = '';
  }
}

/** 换手牌不再先搓牌：候选牌直接收下（抽了必收），看不看由玩家自己决定 */
function acceptOffer(): void {
  if (!S.offeredCard) return;
  act('swapHandAccept');
  // 弱网丢包时候选牌还挂在服务端，隔一会儿再确认几次；收下后 offeredCard 清空即停
  if (++acceptTries > 3) return;
  clearTimeout(acceptTimer);
  acceptTimer = window.setTimeout(acceptOffer, 1800);
}

/** 新牌和发牌一样从底牌位置飞进手牌位，牌面朝下 */
async function flyHandIn(): Promise<void> {
  handFlipped.value = false;
  handSwapping.value = true;
  S.pending = null;
  handGlow.value = true;
  sleeveIncoming.value = true;
  window.setTimeout(() => (handGlow.value = false), 1300);
  window.setTimeout(() => (sleeveIncoming.value = false), 1000);
  haptic(6);

  const table = tableEl.value;
  const deckBox = boxOf(table?.querySelector<HTMLElement>('.community-card') ?? null);
  const target = table?.querySelector<HTMLElement>('.my-card') ?? null;
  try {
    if (REDUCE || !fxLayerEl.value || !target) return;
    const { ghost, anim } = flyGhost(deckBox, boxOf(target), 440, -8);
    Sound.deal();
    await doneAnim(anim);
    ghost.remove();
    Sound.land();
  } finally {
    handSwapping.value = false;
  }
}

async function runCommunitySwap(): Promise<void> {
  busy.value = 'swapCommunity';
  S.pending = null;
  Sound.drink();
  haptic(24);

  // 翻牌前先量好底牌位置；翻牌中 getBoundingClientRect 会被 3D 变换带偏
  const commBox = boxOf(tableEl.value?.querySelector<HTMLElement>('.community-card') ?? null);

  // 先亮出旧牌，聚光收紧
  commDisplayOld.value = true;
  commPhase.value = 'idle';
  commTension.value = true;
  Sound.open();
  await wait(REDUCE ? 0 : 460);

  // 旧牌翻走
  commPhase.value = 'out';
  Sound.flip();
  await wait(REDUCE ? 0 : 240);

  // 新牌翻入落定
  commDisplayOld.value = false;
  commPhase.value = 'in';
  commTension.value = false;
  Sound.reveal();
  haptic(12);
  ripple(commBox);
  glowComm.value = true;
  await wait(REDUCE ? 0 : 480);

  commPhase.value = 'idle';
  await wait(REDUCE ? 0 : 700);
  glowComm.value = false;
  busy.value = null;
}

watch(
  () => S.lastAction.seq,
  () => {
    const t = S.lastAction.type;
    if (t === 'start' || t === 'next') {
      clearBubbles();
      runDeal();
    } else if (t === 'swapHand') {
      // 收到「收下」的广播：服务端已换牌并罚酒，这里只播反馈（谁换的由座位气泡说）
      Sound.drink();
      haptic(18);
    } else if (t === 'swapCommunity') runCommunitySwap();
  },
  { flush: 'post' }
);

// 候选牌只发给抽牌本人：收到即收下并飞牌，重连时也会走到这里
watch(
  () => S.offeredCard,
  (card) => {
    acceptTries = 0;
    if (!card || S.phase !== 'playing') return;
    acceptOffer();
    flyHandIn();
  },
  { flush: 'post' }
);

/* ---------- 看牌：点击翻牌 / 按住速看（原「点击放大」仍留在 openViewer 里备用） ---------- */
function openViewer(): void {
  if (!canView.value || viewerOpen.value) return;
  Sound.init();
  Sound.open();
  haptic(8);
  seeHand();
  viewerOpen.value = true;
}

function closeViewer(): void {
  if (!viewerOpen.value) return;
  viewerOpen.value = false;
  Sound.mask();
  haptic(6);
}

/** 点一下把牌翻到牌面，再点扣回；翻开就上报已看，扣回不撤销 */
function flipHand(): void {
  if (!S.myHand) return;
  Sound.init();
  handFlipped.value = !handFlipped.value;
  if (handFlipped.value) {
    Sound.open();
    haptic(8);
    seeHand();
  } else {
    Sound.mask();
    haptic(6);
  }
}

function sleeveDown(e: PointerEvent): void {
  if (!canView.value) return;
  e.preventDefault();
  Sound.init();
  pressed = true;
  pressStart = performance.now();
  clearTimeout(holdTimer);
  holdTimer = window.setTimeout(() => {
    if (!pressed) return;
    peekActive = true;
    peekOn.value = true;
    Sound.open();
    haptic(6);
    seeHand();
  }, 170);
  try {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  } catch {
    /* 合成事件无真实指针 */
  }
}

function sleeveUp(): void {
  if (!pressed) return;
  pressed = false;
  clearTimeout(holdTimer);
  if (peekActive) {
    peekActive = false;
    peekOn.value = false;
    return;
  }
  if (performance.now() - pressStart < 900) flipHand();
}

function sleeveCancel(): void {
  pressed = false;
  clearTimeout(holdTimer);
  if (peekActive) {
    peekActive = false;
    peekOn.value = false;
  }
}

/* ---------- 切后台立即遮住 ---------- */
function panicMask(): void {
  if (viewerOpen.value) viewerOpen.value = false;
  handFlipped.value = false;
  peekOn.value = false;
  peekActive = false;
}

function onVisibility(): void {
  if (document.hidden) panicMask();
}
function onBlur(): void {
  if (!document.hidden) panicMask();
}

onMounted(() => {
  Sound.enabled = S.soundOn;
  syncDrinks(true);
  seatSnap = new Map(
    S.players.map((p) => [p.id, { hand: p.swapHandCount, comm: p.swapCommunityCount }])
  );
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', onBlur);
  clock = window.setInterval(() => (now.value = Date.now()), 500);
  // 组件挂载时若已经是发牌状态（首局 / 下一局），此时模板 ref 才可用，再播发牌演出
  const t = S.lastAction.type;
  if (t === 'start' || t === 'next') runDeal();
  else dealtIds.value = S.players.filter((p) => !p.spectating).map((p) => p.id);
  if (S.offeredCard) acceptOffer();
});

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('blur', onBlur);
  clearTimeout(holdTimer);
  clearTimeout(nudgeTimer);
  clearTimeout(acceptTimer);
  clearInterval(clock);
  popTimers.forEach((t) => clearTimeout(t));
  sayTimers.forEach((t) => clearTimeout(t));
});
</script>

<template>
  <section ref="tableEl" class="screen screen--table" :class="{ 'is-nudge': nudge }">
    <header class="tabletop">
      <span>房间 <b>{{ S.roomId }}</b></span>
      <span class="tabletop__tools">
        <button type="button" class="soundbtn" aria-label="怎么玩" @click="S.rulesOpen = true">?</button>
        <button type="button" class="sidebtn" @click="logOpen = true">记录</button>
        <button type="button" class="cornerbtn" @click="askLeave">离开</button>
      </span>
    </header>

    <p class="tabletop__hud">
      <span class="progress">
        <template v-if="dealing">{{ dealStage || '发牌中…' }}</template>
        <template v-else>本圈已过 <b>{{ S.passStreak }}/{{ playingCount }}</b></template>
      </span>
      <span class="progress__dots">
        <i
          v-for="(_, i) in playingCount"
          :key="i"
          :class="{
            on: dealing ? i < dealtIds.length : i < S.passStreak,
            pop: !dealing && i === S.passStreak - 1,
          }"
        ></i>
      </span>
      <span class="tabletop__meta">每份 <b>{{ cups(S.config.base) }}</b> 杯</span>
    </p>

    <div class="table-felt" ref="feltEl">
    <ul class="seats seats--tight">
      <li
        v-for="{ p, i } in ringSeats"
        :key="p.id"
        :data-id="p.id"
        class="seat"
        :style="seatStyle(i, seatedPlayers.length + (S.spectating ? 1 : 0), seatMeIndex, seatedPlayers.length, 56, true)"
        :class="{
          'is-turn': p.id === S.currentPlayerId && S.phase === 'playing',
          'is-passed': p.passed,
          'has-drink': p.drinks > 0,
          'is-offline': !p.connected,
          'is-dealt': landingIds.includes(p.id),
        }"
        role="button"
        tabindex="0"
        :aria-label="`查看${p.name}的玩家详情`"
        @click="selectedPlayer = p"
        @keydown.enter.prevent="selectedPlayer = p"
        @keydown.space.prevent="selectedPlayer = p"
      >
        <span class="seat__main">
          <span class="seat__avatar" aria-hidden="true">{{ animalOf(p.id) }}</span>
          <span class="seat__cardwrap">
            <PlayingCard
              size="seat"
              back
              class="seat-card"
              :class="{
                'is-hidden': !dealtIds.includes(p.id),
                land: landingIds.includes(p.id),
              }"
            />
            <span
              v-if="S.phase === 'playing' && !p.spectating && !dealing"
              class="sleeve__badge seat__cardlook"
              :class="{ 'is-on': p.looked }"
              :title="p.looked ? '已看牌' : '闷牌 · 还没看'"
            ><i></i>{{ p.looked ? '已看' : '闷牌' }}</span>
          </span>
        </span>
        <span class="seat__meta">
          <span class="seat__name">
            <span class="seat__label" :title="p.name">{{ p.name }}<i v-if="p.isBot" class="seat__bot">AI</i></span>
          </span>
          <span
            v-if="p.id === S.currentPlayerId && S.phase === 'playing'"
            class="seat__badge seat__badge--turn"
          >说话中</span>
          <span class="seat__drink">{{ seatMeta(p) }}</span>
        </span>
        <span v-if="drinkPops[p.id]" class="seat__pop">{{ drinkPops[p.id] }}</span>
        <span v-if="bubbles[p.id]" class="bubble-stack">
          <span
            v-for="b in bubbles[p.id]"
            :key="b.id"
            class="bubble seat__bubble"
            :class="b.kind === 'chat' ? bubbleClass(p.bubble) : 'bubble--event'"
          >{{ b.text }}</span>
        </span>
        <span v-if="p.id !== S.currentPlayerId && p.id === S.dealerId && dealing" class="seat__badge">发牌中</span>
        <span v-else-if="p.id !== S.currentPlayerId && p.spectating" class="seat__badge">观战</span>
      </li>
    </ul>

    <div class="table-center">
      <div class="community" :class="{ 'is-tension': commTension }">
        <div class="community__card">
          <span class="community__focus" aria-hidden="true"></span>
          <PlayingCard
            :card="commDisplayOld ? S.lastCommunity : S.community"
            size="community"
            corner-label="底"
            class="community-card"
            :class="{
              'flip-away': commPhase === 'out',
              'deal-in': commDealIn || commPhase === 'in',
              glow: glowComm,
              'is-hidden': commHidden,
            }"
          />
        </div>
      </div>
      <span class="tablemark" aria-hidden="true">梦幻炸金花</span>
    </div>
    </div>

    <footer class="actionbar" :class="{ 'is-turn': myTurnSeat }">
      <!-- 自己的气泡挂在这张黑色卡片的左上角，多句往上叠 -->
      <span v-if="bubbles[S.playerId]" class="bubble-stack bubble-stack--bar">
        <span
          v-for="b in bubbles[S.playerId]"
          :key="b.id"
          class="bubble seat__bubble"
          :class="b.kind === 'chat' ? bubbleClass(myself?.bubble) : 'bubble--event'"
        >{{ b.text }}</span>
      </span>
      <!-- 自己这一座就在最下面：座位号、头像、杯数，和座位圈里其他人一致 -->
      <div class="me" :class="{ 'has-drink': myDrinks > 0 }">
        <button
          type="button"
          class="seat__avatar me__avatar"
          aria-label="修改昵称与气泡"
          @click="S.profileOpen = true"
        >
          {{ animalOf(S.playerId) }}
        </button>
        <span class="me__who">
          <span class="seat__name"><span class="seat__label" :title="myself?.name">{{ myself?.name }}</span></span>
          <span class="seat__drink">
            本轮 {{ cups(myDrinks) }} 杯 · 今晚 {{ cups(myNight) }} 杯<template v-if="myself?.passed"> · 已过</template><template v-if="S.dealerId === S.playerId && dealing"> · 发牌中</template>
          </span>
        </span>
        <span v-if="drinkPops[S.playerId]" class="seat__pop">{{ drinkPops[S.playerId] }}</span>
        <!-- 轮次状态并进这一行：右边本来空着，省掉一整行也不再和「轮到你」角标重复 -->
        <span class="me__status" :class="{ 'is-me': isMyTurn() && !dealing && !busy }">
          <span class="me__status__text">
            {{ turnText }}<span v-if="turnLeft > 0 && !dealing" class="turn__timer"> · {{ turnLeft }}s 后自动过</span>
          </span>
          <!-- 跳过做成行内文字：不额外占行，发牌结束收起时底栏高度不变，座位不会跳 -->
          <button v-if="dealing" type="button" class="turn__skip" @click="skipDeal">跳过 ›</button>
        </span>
      </div>

      <div v-if="confirmInfo" class="confirm">
        <div class="confirm__text">
          <b>{{ confirmInfo.text }}</b>
        </div>
        <button type="button" @click="confirmCancel">再想想</button>
        <button type="button" class="ok" @click="confirmOk">{{ confirmInfo.okText }}</button>
      </div>

      <div v-if="!S.spectating" class="controls">        <div
          class="handzone"
          @pointerdown="sleeveDown"
          @pointerup="sleeveUp"
          @pointercancel="sleeveCancel"
          @contextmenu.prevent
        >
          <button
            type="button"
            class="sleeve"
            :class="{ 'is-hint': canAct, 'is-incoming': sleeveIncoming }"
            :disabled="!canView"
            aria-label="点击翻开手牌，按住快速查看"
          >
            <span class="sleeve__slot" :class="{ 'is-flipped': handFlipped }">
              <PlayingCard
                size="hand"
                back
                class="my-card"
                :class="{
                  glow: handGlow,
                  'is-hidden': !dealtIds.includes(S.playerId),
                  land: landingIds.includes(S.playerId),
                }"
              />
              <PlayingCard
                v-if="S.myHand"
                :card="S.myHand"
                size="hand"
                class="sleeve__face--front"
                :class="{ 'is-hidden': !dealtIds.includes(S.playerId) }"
              />
            </span>
            <span class="peek" :class="{ 'is-on': peekOn }" aria-hidden="true">
              <PlayingCard v-if="S.myHand" :card="S.myHand" size="peek" corner-label="手" />
            </span>
            <span v-if="badgeText" class="sleeve__badge"><i></i>{{ badgeText }}</span>
            <span class="sleeve__pulse" aria-hidden="true"></span>
          </button>
          <span class="handzone__hint">{{ handHint }}</span>
        </div>

        <div class="buttons">
          <button type="button" class="act" :aria-disabled="!canAct" @click="requestAct('swapHand')">
            换手牌<small>+{{ S.config.swapHandUnits }} 份</small>
          </button>
          <button type="button" class="act act--pass" :aria-disabled="!canAct" @click="requestAct('pass')">
            过<small>{{ passHint }}</small>
          </button>
          <button type="button" class="act" :aria-disabled="!canAct" @click="requestAct('swapCommunity')">
            换底牌<small>+{{ S.config.swapCommunityUnits }} 份</small>
          </button>
        </div>
      </div>

      <!-- 群聊：短语常驻一排，下面才是输入条 -->
      <div class="quickphrases">
        <button
          v-for="p in QUICK"
          :key="p"
          type="button"
          class="quickphrase"
          @click="sendQuick(p)"
        >{{ p }}</button>
      </div>
      <form class="chatbar" @submit.prevent="send">
        <button type="button" class="chatbar__log" aria-label="聊天记录" @click="chatOpen = true">
          聊天<i v-if="S.chatUnread" class="chatbar__unread">{{ S.chatUnread > 99 ? '99+' : S.chatUnread }}</i>
        </button>
        <span class="chatbar__field">
          <input
            v-model="draft"
            type="text"
            :maxlength="CHAT_MAX"
            :class="{ 'has-count': draft.length > 0 }"
            placeholder="聊两句…"
            aria-label="聊天输入框"
            enterkeyhint="send"
          />
          <span v-if="draft.length" class="chatbar__count" aria-hidden="true">{{ draft.length }}/{{ CHAT_MAX }}</span>
        </span>
        <button type="submit" class="chatbar__send" :disabled="!draft.trim()">发送</button>
      </form>
    </footer>

    <CardViewer v-if="viewerOpen" :card="S.myHand" @close="closeViewer" />
    <div v-if="selectedPlayer" class="overlay player-detail is-on" role="dialog" aria-modal="true" aria-label="玩家详情">
      <div class="overlay__scrim" @click="selectedPlayer = null"></div>
      <section class="player-detail__panel">
        <button type="button" class="overlay__close" aria-label="关闭玩家详情" @click="selectedPlayer = null">×</button>
        <p class="overlay__eyebrow">玩家详情 · 座位 {{ selectedPlayer.seat || '观战' }}</p>
        <div class="player-detail__identity">
          <span class="seat__avatar">{{ animalOf(selectedPlayer.id) }}</span>
          <h2>{{ selectedPlayer.name }}<small v-if="selectedPlayer.isBot">AI</small></h2>
        </div>
        <dl class="player-detail__stats">
          <div><dt>状态</dt><dd>{{ selectedPlayer.spectating ? '观战中' : selectedPlayer.passed ? '已过' : '游戏中' }}</dd></div>
          <div><dt>连接</dt><dd>{{ selectedPlayer.connected ? '在线' : '重连中' }}</dd></div>
          <div><dt>手牌</dt><dd>{{ selectedPlayer.looked ? '已看牌' : '闷牌' }}</dd></div>
          <div><dt>本轮喝酒</dt><dd>{{ cups(selectedPlayer.drinks) }} 杯</dd></div>
          <div><dt>换手牌</dt><dd>{{ selectedPlayer.swapHandCount }} 次</dd></div>
          <div><dt>换底牌</dt><dd>{{ selectedPlayer.swapCommunityCount }} 次</dd></div>
        </dl>
      </section>
    </div>
    <SwapLogOverlay v-if="logOpen" @close="logOpen = false" />
    <ChatSheet v-if="chatOpen" @close="chatOpen = false" />
    <div ref="fxLayerEl" class="fx-layer"></div>
  </section>
</template>
