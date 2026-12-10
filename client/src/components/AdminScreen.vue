<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import PlayingCard from './PlayingCard.vue';
import { AdminRoom, AdminRound, AdminSnapshot, Card, Suit } from '../types';
import { SUIT_CN, cups, rankLabel } from '../cards';

/** 后台只读看板：手机竖屏查看全部房间的上帝视角、换牌与累计酒量 */
const data = ref<AdminSnapshot | null>(null);
const error = ref('');
const openId = ref(new URLSearchParams(location.search).get('r') || '');
const busyId = ref('');
const authed = ref(false);
const loginUser = ref('');
const loginPass = ref('');
const loginError = ref('');
const logging = ref(false);
const pwdOpen = ref(false);
const oldPass = ref('');
const newPass = ref('');
const confirmPass = ref('');
const pwdError = ref('');
const pwdBusy = ref(false);

const totalCups = (r: AdminRoom): number =>
  Math.round(r.history.reduce((s, h) => s + h.rows.reduce((x, row) => x + row.total, 0), 0) * 100) / 100;

const cupsByPlayer = (r: AdminRoom): Array<{ id: string; name: string; cups: number }> => {
  const map = new Map<string, { id: string; name: string; cups: number }>();
  for (const h of r.history) {
    for (const row of h.rows) {
      const cur = map.get(row.playerId) ?? { id: row.playerId, name: row.name, cups: 0 };
      cur.cups += row.total;
      cur.name = row.name;
      map.set(row.playerId, cur);
    }
  }
  return [...map.values()]
    .map((x) => ({ ...x, cups }))
    .sort((a, b) => b.cups - a.cups);
};

const cardText = (c: Card | null): string => (c ? `${SUIT_CN[c.s as Suit]}${rankLabel(c.r)}` : '—');

const phaseLabel = (p: AdminRoom['phase']): string =>
  p === 'lobby' ? '大厅' : p === 'playing' ? '进行中' : '结算';

async function load(): Promise<void> {
  try {
    const res = await fetch('/api/admin/snapshot', { cache: 'no-store' });
    if (res.status === 401) {
      authed.value = false;
      data.value = null;
      return;
    }
    if (!res.ok) throw new Error(String(res.status));
    data.value = (await res.json()) as AdminSnapshot;
    authed.value = true;
    error.value = '';
  } catch {
    error.value = '连不上服务器，检查同一 WiFi';
  }
}

async function login(): Promise<void> {
  if (logging.value) return;
  logging.value = true;
  loginError.value = '';
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: loginUser.value, password: loginPass.value }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      loginError.value = body.error || '账号或密码不对';
      return;
    }
    loginPass.value = '';
    await load();
  } catch {
    loginError.value = '连不上服务器，检查同一 WiFi';
  } finally {
    logging.value = false;
  }
}

async function logout(): Promise<void> {
  await fetch('/api/admin/logout', { method: 'POST' });
  authed.value = false;
  data.value = null;
}

async function changePassword(): Promise<void> {
  if (pwdBusy.value) return;
  pwdError.value = '';
  if (newPass.value !== confirmPass.value) {
    pwdError.value = '两次输入的新密码不一致';
    return;
  }
  if (newPass.value.trim().length < 4) {
    pwdError.value = '新密码至少 4 位';
    return;
  }
  pwdBusy.value = true;
  try {
    const res = await fetch('/api/admin/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPassword: oldPass.value, newPassword: newPass.value }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      pwdError.value = body.error || '修改失败，请重试';
      return;
    }
    oldPass.value = '';
    newPass.value = '';
    confirmPass.value = '';
    pwdOpen.value = false;
    await logout();
    loginError.value = '密码已修改，请用新密码登录';
  } catch {
    pwdError.value = '连不上服务器，检查同一 WiFi';
  } finally {
    pwdBusy.value = false;
  }
}

async function closeRoom(id: string): Promise<void> {
  if (!confirm(`确认关闭房间 ${id}？所有人会被踢回进房页，记录不可恢复。`)) return;
  busyId.value = id;
  try {
    const res = await fetch(`/api/admin/close/${encodeURIComponent(id)}`, { method: 'POST' });
    if (!res.ok) throw new Error(String(res.status));
    openId.value = '';
    await load();
  } catch {
    error.value = '关房失败，请重试';
  } finally {
    busyId.value = '';
  }
}

const rooms = computed(() => data.value?.rooms ?? []);

/** 已关闭房间的历史归档：按房间号分组 */
const archived = computed(() => {
  const live = new Set(rooms.value.map((r) => r.id));
  const map = new Map<string, AdminRound[]>();
  for (const h of data.value?.history ?? []) {
    if (live.has(h.roomId)) continue;
    const list = map.get(h.roomId) ?? [];
    list.push(h);
    map.set(h.roomId, list);
  }
  return [...map.entries()];
});
let timer: number | undefined;
onMounted(() => {
  load();
  timer = window.setInterval(() => {
    if (authed.value) load();
  }, 3000);
});
onUnmounted(() => window.clearInterval(timer));
</script>

<template>
  <section class="screen screen--admin">
    <form v-if="!authed" class="admin__login" @submit.prevent="login">
      <h1>后台登录</h1>
      <label class="field">
        <span>账号</span>
        <input v-model="loginUser" autocomplete="username" />
      </label>
      <label class="field">
        <span>密码</span>
        <input v-model="loginPass" type="password" autocomplete="current-password" />
      </label>
      <p v-if="loginError" class="admin__error">{{ loginError }}</p>
      <button type="submit" class="btn btn--primary btn--block" :disabled="logging">登录</button>
    </form>

    <template v-else>
      <header class="admin__head">
        <h1>后台看板</h1>
        <div class="admin__actions">
          <button type="button" class="btn btn--ghost btn--sm" @click="load">刷新</button>
          <button type="button" class="btn btn--ghost btn--sm" @click="pwdOpen = true">改密</button>
          <button type="button" class="btn btn--ghost btn--sm" @click="logout">退出</button>
        </div>
      </header>

      <p v-if="error" class="admin__error">{{ error }}</p>

      <div v-if="data" class="admin__summary">
      <div><b>{{ data.totals.rooms }}</b><span>房间</span></div>
      <div><b>{{ data.totals.players }}</b><span>在线真人</span></div>
      <div><b>{{ data.totals.rounds }}</b><span>已结算局</span></div>
      <div><b>{{ data.totals.cups }}</b><span>累计杯数</span></div>
    </div>

    <p v-if="data && !rooms.length" class="admin__empty">当前没有房间。玩家建房后这里会自动出现。</p>

    <article v-for="room in rooms" :key="room.id" class="admin__room">
      <header class="admin__roomhead" @click="openId = openId === room.id ? '' : room.id">
        <div class="admin__roomtitle">
          <b>{{ room.id }}</b>
          <span class="admin__tag" :class="`is-${room.phase}`">{{ phaseLabel(room.phase) }}</span>
          <span class="admin__meta">第 {{ room.round }} 局 · {{ room.players.length }} 人</span>
        </div>
        <span class="admin__chevron">{{ openId === room.id ? '收起' : '展开' }}</span>
      </header>

      <template v-if="openId === room.id">
        <p class="admin__line">房主 {{ room.hostName }} · 发牌 {{ room.dealerName }} · 当前 {{ room.currentName || '—' }}</p>
        <p class="admin__line">底牌 <b>{{ cardText(room.community) }}</b> · 基数 {{ room.config.base }} · 换手牌 {{ room.config.swapHandUnits }}× / 换底牌 {{ room.config.swapCommunityUnits }}×</p>

        <div class="admin__sectiontitle">上帝视角 · 手牌与最优牌型</div>
        <ul class="admin__players">
          <li v-for="p in room.players" :key="p.id" class="admin__player">
            <span class="admin__seat">{{ p.seat }}</span>
            <div class="admin__who">
              <b>{{ p.name }}</b>
              <small v-if="p.isBot">机器人</small>
              <small v-else-if="!p.connected">掉线</small>
              <small v-else>在线</small>
            </div>
            <div class="admin__cards">
              <PlayingCard :card="p.hole" size="result" corner-label="手" />
              <PlayingCard :card="p.best?.fantasy ?? null" size="result" fantasy />
            </div>
            <div class="admin__best">{{ p.best?.label || '未发牌' }}</div>
            <div class="admin__stats">换手 {{ p.swapHandCount }} · 换底 {{ p.swapCommunityCount }} · 罚 {{ p.drinks }}</div>
          </li>
        </ul>

        <div class="admin__sectiontitle">换牌记录（全场）</div>
        <p v-if="!room.swapLog.length" class="admin__line">暂无换牌</p>
        <ul v-else class="admin__log">
          <li v-for="(e, i) in room.swapLog" :key="i">
            {{ e.playerName }} {{ e.type === 'swapHand' ? '换手牌' : '换底牌' }}：{{ cardText(e.before) }} → {{ cardText(e.after) }}
          </li>
        </ul>

        <div class="admin__sectiontitle">累计酒量</div>
        <p v-if="!room.history.length" class="admin__line">本月还没结算</p>
        <ul v-else class="admin__log">
          <li v-for="row in cupsByPlayer(room)" :key="row.id">{{ row.name }}：<b>{{ row.cups }}</b> 杯</li>
        </ul>

        <div class="admin__sectiontitle">历史对局</div>
        <p v-if="!room.history.length" class="admin__line">暂无</p>
        <ul v-else class="admin__log">
          <li v-for="h in room.history" :key="h.round">
            第 {{ h.round }} 局：{{ h.rows.map((r) => `${r.name} ${r.total}`).join(' · ') }}
          </li>
        </ul>

        <button type="button" class="btn btn--ghost btn--sm admin__close" :disabled="busyId === room.id" @click="closeRoom(room.id)">
          关闭房间 {{ room.id }}
        </button>
      </template>
    </article>

      <template v-if="archived.length">
        <div class="admin__sectiontitle admin__archive-title">历史归档（房间已关闭）</div>
        <article v-for="[roomId, list] in archived" :key="roomId" class="admin__room">
          <header class="admin__roomhead">
            <div class="admin__roomtitle">
              <b>{{ roomId }}</b>
              <span class="admin__meta">{{ list.length }} 局已结算</span>
            </div>
          </header>
          <ul class="admin__log">
            <li v-for="h in list" :key="h.round">
              第 {{ h.round }} 局：{{ h.rows.map((r) => `${r.name} ${r.total}`).join(' · ') }}
            </li>
          </ul>
        </article>
      </template>

      <p class="admin__foot">每 3 秒自动刷新 · 仅供可信内网使用</p>
    </template>

    <form v-if="pwdOpen" class="admin__sheet" @submit.prevent="changePassword">
      <div class="admin__sheetbox">
        <h2>修改密码</h2>
        <label class="field">
          <span>旧密码</span>
          <input v-model="oldPass" type="password" autocomplete="current-password" />
        </label>
        <label class="field">
          <span>新密码</span>
          <input v-model="newPass" type="password" autocomplete="new-password" />
        </label>
        <label class="field">
          <span>确认</span>
          <input v-model="confirmPass" type="password" autocomplete="new-password" />
        </label>
        <p v-if="pwdError" class="admin__error">{{ pwdError }}</p>
        <div class="admin__sheetactions">
          <button type="button" class="btn btn--ghost" @click="pwdOpen = false">取消</button>
          <button type="submit" class="btn btn--primary" :disabled="pwdBusy">保存</button>
        </div>
      </div>
    </form>
  </section>
</template>
