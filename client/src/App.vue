<script setup lang="ts">
import AdminScreen from './components/AdminScreen.vue';
import EntryScreen from './components/EntryScreen.vue';
import LeaveConfirm from './components/LeaveConfirm.vue';
import LobbyScreen from './components/LobbyScreen.vue';
import ProfileSheet from './components/ProfileSheet.vue';
import ResultScreen from './components/ResultScreen.vue';
import RulesSheet from './components/RulesSheet.vue';
import ShowdownOverlay from './components/ShowdownOverlay.vue';
import TableScreen from './components/TableScreen.vue';
import ThemeSheet from './components/ThemeSheet.vue';
import { finishShowdown, S } from './store';

/** 独立后台入口：/admin，不占玩家座位，不走 socket */
const isAdmin = location.pathname.replace(/\/$/, '') === '/admin';
</script>

<template>
  <div class="app">
    <AdminScreen v-if="isAdmin" />
    <template v-else>
    <!-- 个人设置：所有页面共用的固定入口 -->
    <button type="button" class="settingsfab" aria-label="个人设置" @click="S.profileOpen = true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
        <path d="M19.14 12.94c.04-.3.06-.61.06-.94s-.02-.64-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.61l-1.92-3.32a.5.5 0 0 0-.59-.22l-2.39.96a7 7 0 0 0-1.62-.94L14.4 2.81a.5.5 0 0 0-.48-.41h-3.84a.5.5 0 0 0-.47.41L9.25 5.35a7 7 0 0 0-1.62.94L5.24 5.33a.5.5 0 0 0-.59.22L2.73 8.87a.5.5 0 0 0 .12.61l2.03 1.58c-.04.3-.06.62-.06.94s.02.64.06.94l-2.03 1.58a.5.5 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.04.24.24.41.48.41h3.84c.24 0 .43-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.5.5 0 0 0-.12-.61l-2.03-1.58zM12 15.6a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2z" />
      </svg>
    </button>

    <EntryScreen v-if="S.screen === 'entry'" />
    <LobbyScreen v-else-if="S.screen === 'lobby'" />
    <TableScreen v-else-if="S.screen === 'table'" />
    <ResultScreen v-else-if="S.screen === 'result'" />

    <ShowdownOverlay v-if="S.showdown && S.result" :result="S.result" @done="finishShowdown" />
    <RulesSheet v-if="S.rulesOpen" @close="S.rulesOpen = false" />
    <ThemeSheet v-if="S.themeOpen" @close="S.themeOpen = false" />
    <ProfileSheet v-if="S.profileOpen" @close="S.profileOpen = false" />
    <LeaveConfirm v-if="S.confirmLeave" @cancel="S.confirmLeave = false" />

    <div class="conn" :class="{ 'is-on': S.reconnecting }">重连中…</div>
    <div class="toast" :class="{ show: !!S.toast }" role="status" aria-live="polite">{{ S.toast }}</div>

    </template>

    <div class="rotate">
      <span>请竖屏使用</span>
      <small>梦幻炸金花是手机竖屏游戏</small>
    </div>
  </div>
</template>
