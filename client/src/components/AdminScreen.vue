<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import PlayingCard from './PlayingCard.vue';
import { AdminRoom, AdminSnapshot, Card, Suit } from '../types';
import { SUIT_CN, rankLabel } from '../cards';

/** 后台只读看板：手机竖屏查看全部房间的上帝视角、换牌与累计酒量 */
const data = ref<AdminSnapshot | null>(null);
const adminSection = ref<'rooms' | 'history' | 'business' | 'access'>('rooms');
const screenEl = ref<HTMLElement | null>(null);
const error = ref('');
const openId = ref(new URLSearchParams(location.search).get('r') || '');
const roomQuery = ref('');
const roomPhase = ref('all');
const historyQuery = ref('');
const historyFrom = ref('');
const historyTo = ref('');
const roomPage = ref(1);
const historyPage = ref(1);
const businessPage = ref(1);
const accessPage = ref(1);
const selectedRoundKey = ref('');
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
    .map((x) => ({ ...x }))
    .sort((a, b) => b.cups - a.cups);
};

const cardText = (c: Card | null): string => (c ? `${SUIT_CN[c.s as Suit]}${rankLabel(c.r)}` : '—');

const phaseLabel = (p: AdminRoom['phase']): string =>
  p === 'lobby' ? '大厅' : p === 'playing' ? '进行中' : '结算';

const businessEventLabel = (event: string): string => ({
  'room.create': '创建房间', 'room.join': '加入房间', 'room.leave': '离开房间',
  'room.bot.add': '添加机器人', 'room.player.remove': '移出玩家', 'room.profile.update': '修改个人资料',
  'room.seat.request': '申请换座', 'room.seat.resolve': '处理换座申请', 'room.host.transfer': '转让房主',
  'room.seat.swap': '调整座位', 'room.config.update': '修改房间设置', 'game.start': '开始游戏',
  'game.swapHand': '更换手牌', 'game.swapHandAccept': '确认更换手牌', 'game.swapCommunity': '更换底牌',
  'game.pass': '过牌', 'game.look': '查看手牌', 'game.next': '开始下一局', 'game.lobby': '返回大厅',
} as Record<string, string>)[event] ?? event;
const accessActionLabel = (action: string): string => action === 'create' ? '创建房间' : '加入房间';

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
    error.value = '连不上服务器，检查网络';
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
    loginError.value = '连不上服务器，检查网络';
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
    pwdError.value = '连不上服务器，检查网络';
  } finally {
    pwdBusy.value = false;
  }
}

async function closeRoom(id: string): Promise<void> {
  if (!confirm(`确认关闭房间 ${id}？所有玩家会被移出；已结算历史保留，当前未结算局不会归档。`)) return;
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

const filteredRooms = computed(() => (data.value?.rooms ?? [])
  .filter((r) => roomPhase.value === 'all' || r.phase === roomPhase.value)
  .filter((r) => !roomQuery.value || `${r.id} ${r.hostName} ${r.players.map((p) => p.name).join(' ')}`.toLowerCase().includes(roomQuery.value.trim().toLowerCase()))
  .sort((a, b) => b.lastActivity - a.lastActivity));
const rooms = computed(() => filteredRooms.value.slice((roomPage.value - 1) * 20, roomPage.value * 20));
const roomPages = computed(() => Math.max(1, Math.ceil(filteredRooms.value.length / 20)));
const nextDayStart = (date: string): number => {
  const next = new Date(`${date}T00:00:00`);
  next.setDate(next.getDate() + 1);
  return next.getTime();
};
const filteredHistory = computed(() => (data.value?.history ?? [])
  .filter((h) => !historyQuery.value || `${h.roomId} ${h.rows.map((r) => r.name).join(' ')}`.toLowerCase().includes(historyQuery.value.trim().toLowerCase()))
  .filter((h) => !historyFrom.value || h.at >= new Date(`${historyFrom.value}T00:00:00`).getTime())
  .filter((h) => !historyTo.value || h.at < nextDayStart(historyTo.value))
  .slice().reverse());
const history = computed(() => filteredHistory.value.slice((historyPage.value - 1) * 20, historyPage.value * 20));
const historyPages = computed(() => Math.max(1, Math.ceil(filteredHistory.value.length / 20)));
const businessLogs = computed(() => (data.value?.businessLogs ?? []).slice((businessPage.value - 1) * 20, businessPage.value * 20));
const businessPages = computed(() => Math.max(1, Math.ceil((data.value?.businessLogs.length ?? 0) / 20)));
const roomAccessLogs = computed(() => (data.value?.roomAccessLogs ?? []).slice((accessPage.value - 1) * 20, accessPage.value * 20));
const accessPages = computed(() => Math.max(1, Math.ceil((data.value?.roomAccessLogs.length ?? 0) / 20)));
function switchSection(section: typeof adminSection.value): void {
  adminSection.value = section;
  screenEl.value?.scrollTo(0, 0);
}
watch([roomQuery, roomPhase], () => { roomPage.value = 1; });
watch([historyQuery, historyFrom, historyTo], () => { historyPage.value = 1; });
const timeLabel = (at: number): string => new Date(at).toLocaleString();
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
  <section ref="screenEl" class="screen screen--admin">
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
      <div><b>{{ data.totals.players }}</b><span>真人玩家</span></div>
      <div><b>{{ data.totals.rounds }}</b><span>已结算局</span></div>
      <div><b>{{ data.totals.cups }}</b><span>累计杯数</span></div>
    </div>

    <nav class="admin__nav" aria-label="后台功能">
      <button type="button" :class="{ 'is-active': adminSection === 'rooms' }" @click="switchSection('rooms')">房间管理</button>
      <button type="button" :class="{ 'is-active': adminSection === 'history' }" @click="switchSection('history')">历史对局</button>
      <button type="button" :class="{ 'is-active': adminSection === 'business' }" @click="switchSection('business')">业务日志</button>
      <button type="button" :class="{ 'is-active': adminSection === 'access' }" @click="switchSection('access')">进房日志</button>
    </nav>

    <section v-if="adminSection === 'rooms'" class="admin__panel" aria-label="房间管理">
    <div class="admin__filters admin__filters--rooms">
      <input v-model="roomQuery" aria-label="搜索房间或玩家" placeholder="搜索房间号 / 玩家" />
      <select v-model="roomPhase" aria-label="筛选房间阶段">
        <option value="all">全部阶段</option><option value="lobby">大厅</option><option value="playing">进行中</option><option value="result">结算</option>
      </select>
    </div>

    <p v-if="data && !rooms.length" class="admin__empty">{{ roomQuery || roomPhase !== 'all' ? '没有符合条件的房间。' : '当前没有房间。玩家建房后这里会自动出现。' }}</p>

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
        <p class="admin__line">房主 {{ room.hostName }} · 发牌 {{ room.dealerName }} · 当前 {{ room.currentName || '—' }} · 最近活动 {{ timeLabel(room.lastActivity) }}</p>
        <p class="admin__line">管理视角会显示所有玩家手牌。</p>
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

        <div class="admin__sectiontitle">累计酒量（该房间已归档局）</div>
        <p v-if="!room.history.length" class="admin__line">暂无已归档对局</p>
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
    <div v-if="filteredRooms.length > 20" class="admin__pagination">
      <button class="btn btn--ghost btn--sm" :disabled="roomPage <= 1" @click="roomPage--">上一页</button>
      <span>第 {{ roomPage }} / {{ roomPages }} 页 · {{ filteredRooms.length }} 个房间</span>
      <button class="btn btn--ghost btn--sm" :disabled="roomPage >= roomPages" @click="roomPage++">下一页</button>
    </div>
    </section>

    <section v-if="adminSection === 'history'" class="admin__panel" aria-label="历史对局">
      <div class="admin__sectiontitle admin__archive-title">历史对局 · {{ filteredHistory.length }} 局</div>
      <div class="admin__filters admin__filters--history">
        <input v-model="historyQuery" aria-label="搜索历史房间或玩家" placeholder="按房间号 / 玩家搜索" />
        <label class="admin__date">开始日期<input v-model="historyFrom" type="date" aria-label="历史开始日期" /></label>
        <label class="admin__date">结束日期<input v-model="historyTo" type="date" aria-label="历史结束日期" /></label>
      </div>
      <p v-if="!history.length" class="admin__empty">暂无符合条件的历史对局。</p>
      <article v-for="h in history" :key="`${h.roomId}:${h.round}`" class="admin__room">
        <header class="admin__roomhead" @click="selectedRoundKey = selectedRoundKey === `${h.roomId}:${h.round}` ? '' : `${h.roomId}:${h.round}`">
          <div class="admin__roomtitle"><b>{{ h.roomId }}</b><span class="admin__meta">第 {{ h.round }} 局 · {{ timeLabel(h.at) }}</span></div>
          <span class="admin__chevron">{{ selectedRoundKey === `${h.roomId}:${h.round}` ? '收起' : '复盘' }}</span>
        </header>
        <template v-if="selectedRoundKey === `${h.roomId}:${h.round}`">
          <p class="admin__line">{{ h.rows.map((r) => `${r.name} ${r.total} 杯`).join(' · ') }}</p>
          <template v-if="h.detail">
            <p class="admin__line">基数 {{ h.detail.config.base }} · 最小梯度 {{ h.detail.config.multipliers.join(' / ') }} · 底牌 {{ cardText(h.detail.communityCard) }} · 豹子 {{ h.detail.trips }} · 同花顺 {{ h.detail.straightFlushes }}</p>
            <ul class="admin__players">
              <li v-for="row in h.detail.rows" :key="row.playerId" class="admin__player">
                <div class="admin__who"><b>{{ row.name }}</b><small>{{ row.typeLabel }}{{ row.isMin ? ' · 最小' : '' }}</small></div>
                <div class="admin__cards">
                  <PlayingCard :card="row.hole" size="result" corner-label="手" />
                  <PlayingCard :card="row.community" size="result" corner-label="底" />
                  <PlayingCard :card="row.fantasy" size="result" fantasy />
                </div>
                <div class="admin__stats">换牌 {{ row.swapCups }} 杯 · 开牌 {{ row.minCups }} 杯 · 加底 {{ row.bonus }} 杯 · 合计 {{ row.total }} 杯</div>
              </li>
            </ul>
            <div class="admin__sectiontitle">换牌记录</div>
            <p v-if="!h.detail.swapLog.length" class="admin__line">本局没有换牌。</p>
            <ul v-else class="admin__log"><li v-for="(e, i) in h.detail.swapLog" :key="i">{{ e.playerName }} {{ e.type === 'swapHand' ? '换手牌' : '换底牌' }}：{{ cardText(e.before) }} → {{ cardText(e.after) }}</li></ul>
          </template>
          <p v-else class="admin__line">这是旧版归档记录，只保存了牌型和总酒量，没有牌面与结算拆分。</p>
        </template>
      </article>
      <div v-if="filteredHistory.length > 20" class="admin__pagination">
        <button class="btn btn--ghost btn--sm" :disabled="historyPage <= 1" @click="historyPage--">上一页</button>
        <span>第 {{ historyPage }} / {{ historyPages }} 页</span>
        <button class="btn btn--ghost btn--sm" :disabled="historyPage >= historyPages" @click="historyPage++">下一页</button>
      </div>
    </section>

    <section v-if="adminSection === 'business'" class="admin__panel" aria-label="业务日志">
      <div class="admin__sectiontitle admin__archive-title">业务日志 · 最近 {{ data.businessLogs.length }} 条</div>
      <p v-if="!data.businessLogs.length" class="admin__empty">暂无业务日志。</p>
      <article v-for="entry in businessLogs" :key="`business:${entry.id}`" class="admin__event">
        <div class="admin__eventhead"><b>{{ businessEventLabel(entry.event) }}</b><time>{{ timeLabel(entry.at) }}</time></div>
        <p>{{ entry.playerName || '系统' }}<template v-if="entry.roomId"> · 房间 {{ entry.roomId }}</template></p>
        <small v-if="entry.detail">{{ entry.detail }}</small>
      </article>
      <div v-if="data.businessLogs.length > 20" class="admin__pagination">
        <button class="btn btn--ghost btn--sm" :disabled="businessPage <= 1" @click="businessPage--">上一页</button>
        <span>第 {{ businessPage }} / {{ businessPages }} 页</span>
        <button class="btn btn--ghost btn--sm" :disabled="businessPage >= businessPages" @click="businessPage++">下一页</button>
      </div>
    </section>

    <section v-if="adminSection === 'access'" class="admin__panel" aria-label="创建与加入房间日志">
      <div class="admin__sectiontitle admin__archive-title">创建 / 加入房间日志 · 最近 {{ data.roomAccessLogs.length }} 条</div>
      <p v-if="!data.roomAccessLogs.length" class="admin__empty">暂无创建或加入房间记录。</p>
      <article v-for="entry in roomAccessLogs" :key="`access:${entry.id}`" class="admin__event">
        <div class="admin__eventhead">
          <b>{{ accessActionLabel(entry.action) }} · {{ entry.result === 'success' ? '成功' : '失败' }}</b>
          <time>{{ timeLabel(entry.at) }}</time>
        </div>
        <p>{{ entry.playerName || '未提供昵称' }}<template v-if="entry.roomId"> · 房间 {{ entry.roomId }}</template></p>
        <p>IP {{ entry.ip }} · 位置 {{ entry.location }}</p>
        <p>设备 {{ entry.device }}</p>
        <small v-if="entry.detail">结果：{{ entry.detail }}</small>
        <small v-if="entry.userAgent" class="admin__ua" :title="entry.userAgent">浏览器：{{ entry.userAgent }}</small>
      </article>
      <div v-if="data.roomAccessLogs.length > 20" class="admin__pagination">
        <button class="btn btn--ghost btn--sm" :disabled="accessPage <= 1" @click="accessPage--">上一页</button>
        <span>第 {{ accessPage }} / {{ accessPages }} 页</span>
        <button class="btn btn--ghost btn--sm" :disabled="accessPage >= accessPages" @click="accessPage++">下一页</button>
      </div>
    </section>

      <p class="admin__foot">每 3 秒自动刷新 · 仅限内部使用</p>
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
