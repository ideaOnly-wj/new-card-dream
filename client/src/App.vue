<script setup lang="ts">
import EntryScreen from './components/EntryScreen.vue';
import LeaveConfirm from './components/LeaveConfirm.vue';
import LobbyScreen from './components/LobbyScreen.vue';
import ResultScreen from './components/ResultScreen.vue';
import ShowdownOverlay from './components/ShowdownOverlay.vue';
import TableScreen from './components/TableScreen.vue';
import { finishShowdown, S } from './store';
</script>

<template>
  <div class="app">
    <EntryScreen v-if="S.screen === 'entry'" />
    <LobbyScreen v-else-if="S.screen === 'lobby'" />
    <TableScreen v-else-if="S.screen === 'table'" />
    <ResultScreen v-else-if="S.screen === 'result'" />

    <ShowdownOverlay v-if="S.showdown && S.result" :result="S.result" @done="finishShowdown" />
    <LeaveConfirm v-if="S.confirmLeave" @cancel="S.confirmLeave = false" />

    <div class="conn" :class="{ 'is-on': S.reconnecting }">重连中…</div>
    <div class="toast" :class="{ show: !!S.toast }">{{ S.toast }}</div>
  </div>
</template>
