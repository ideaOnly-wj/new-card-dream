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
    <button type="button" class="settingsfab" aria-label="个人设置" @click="S.profileOpen = true">设</button>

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
