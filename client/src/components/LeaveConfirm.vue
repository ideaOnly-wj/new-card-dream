<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { leaveRoom } from '../store';

const emit = defineEmits<{ (e: 'cancel'): void }>();
const on = ref(false);

function cancel(): void {
  emit('cancel');
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') cancel();
}

onMounted(() => {
  requestAnimationFrame(() => (on.value = true));
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay leaveconfirm" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="确认离开房间">
    <div class="overlay__scrim overlay__scrim--solid" @click="cancel"></div>
    <div class="leaveconfirm__card">
      <h2>离开房间？</h2>
      <p>退出后座位会被移除，想回来要重新输入房间号。</p>
      <div class="leaveconfirm__actions">
        <button type="button" class="btn btn--ghost" @click="cancel">再想想</button>
        <button type="button" class="btn btn--primary" @click="leaveRoom">确认离开</button>
      </div>
    </div>
  </div>
</template>
