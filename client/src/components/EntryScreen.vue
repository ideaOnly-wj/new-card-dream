<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import PlayingCard from './PlayingCard.vue';
import { createRoom, joinRoom, S, THEME_LABEL, toast } from '../store';
import { Card } from '../types';

const name = ref(S.name || '阿伟');
const room = ref('');
const busy = ref(false);
const fromInvite = ref(false);
const nameEl = ref<HTMLInputElement | null>(null);

/** 在个人设置里改了昵称，进房页的输入框跟着更新 */
watch(
  () => S.name,
  (v) => (name.value = v || name.value)
);

onMounted(() => {
  const q = new URLSearchParams(location.search).get('r');
  if (q) room.value = q.replace(/\D/g, '').slice(0, 6);
  fromInvite.value = room.value.length >= 4;
  if (fromInvite.value) nameEl.value?.focus();
});

const demo: Array<[string, Card]> = [
  ['手牌', { r: 14, s: 's' }],
  ['底牌', { r: 14, s: 'h' }],
  ['幻想牌', { r: 14, s: 'c' }],
];

const NICKNAMES = [
  '阿伟', '靓仔', '铁柱', '翠花', '二狗', '狗剩', '大聪明', '老六',
  '酒神', '赌圣', '豹子头', '同花顺', '至尊宝', '黑桃K', '红桃A',
  '摆烂王', '干饭人', '摸鱼达人', '散财童子', '逢赌必赢', '再来一瓶',
  '酒蒙子', '千杯不醉', '一杯倒', '醉酒当歌', '醉拳大师', '深夜酒鬼',
  '牌桌战神', '诈唬之王', '稳如老狗', '赌神发哥', '梭哈侠', '豹子专业户',
  '三分醉意', '对子先生', '顺子小姐', '同花顺子', '清一色', '杠上开花',
  '哈哈哈', '笑面虎', '铁公鸡', '小气鬼', '大冤种', '带孝子',
  '全村希望', '气质拿捏', '人气王', '显眼包', '社牛症', '搞笑男',
  '困得要命', '熬夜冠军', '起床困难户', '脑袋空空', '发呆大师', '走神达人',
  '退休干部', '佛系青年', '与世无争', '养生达人', '保温杯泡枸杞',
];

function randomName(): void {
  name.value = NICKNAMES[Math.floor(Math.random() * NICKNAMES.length)];
}

function cleanName(): string {
  return (name.value.trim() || '阿伟').replace(/[<>&"'`]/g, '').slice(0, 8) || '阿伟';
}

function cleanRoom(): string {
  return (room.value.trim() || '').replace(/\D/g, '').slice(0, 6);
}

function onCreate(): void {
  if (busy.value) return;
  busy.value = true;
  createRoom(cleanName());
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
      <h1>梦幻炸金花</h1>
    </header>

    <div class="entry__demo">
      <div class="demo__row">
        <template v-for="([label, card], i) in demo" :key="label">
          <span v-if="i > 0" class="demo__op">+</span>
          <div class="demo__cell">
            <PlayingCard :card="card" size="demo" :fantasy="label === '幻想牌'" />
            <span>{{ label }}</span>
          </div>
        </template>
      </div>
    </div>

    <div class="entry__form">
      <label class="field">
        <span>昵称</span>
        <input ref="nameEl" v-model="name" maxlength="8" autocomplete="off" />
        <button type="button" class="btn btn--ghost btn--sm field__random" @click="randomName">
          🎲 随机
        </button>
      </label>
      <label class="field">
        <span>房间号</span>
        <input
          v-model="room"
          inputmode="numeric"
          maxlength="6"
          autocomplete="off"
          placeholder="加入时填"
          :readonly="fromInvite"
        />
      </label>
      <template v-if="fromInvite">
        <button class="btn btn--primary btn--block" :disabled="busy" @click="onJoin">
          加入房间 {{ room }}
        </button>
        <button class="btn btn--ghost btn--block btn--sm" :disabled="busy" @click="onCreate">
          自己建一个新房间
        </button>
      </template>
      <template v-else>
        <button class="btn btn--primary btn--block" :disabled="busy" @click="onCreate">新建房间</button>
        <button class="btn btn--ghost btn--block" :disabled="busy" @click="onJoin">加入房间</button>
      </template>
    </div>

    <div class="entry__foot">
      <ul class="entry__rules">
        <li>每人 1 张手牌 + 1 张明底牌 + 1 张幻想牌</li>
        <li>过免费；换手牌、换底牌按房主设定的份数喝</li>
        <li>一圈全过就开牌（换底牌会重新计圈），最小的人按约定份数喝</li>
      </ul>

      <div class="entry__tools">
        <button type="button" class="rulesbtn" @click="S.rulesOpen = true">规则与牌型 ›</button>
        <button
          type="button"
          class="rulesbtn"
          :aria-label="`选择主题，当前${THEME_LABEL[S.theme]}`"
          @click="S.themeOpen = true"
        >
          主题 · {{ THEME_LABEL[S.theme] }}
        </button>
      </div>
    </div>
  </section>
</template>
