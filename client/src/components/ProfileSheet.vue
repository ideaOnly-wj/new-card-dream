<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { BUBBLE_STYLES, bubbleClass } from '../bubbles';
import { Sound } from '../sound';
import { randomNickname, S, playerById, saveProfile, setSound, setTheme, THEMES, THEME_LABEL, toast } from '../store';

const emit = defineEmits<{ (e: 'close'): void }>();
const on = ref(false);
const me = playerById(S.playerId);
const name = ref(me?.name ?? S.name);
const pick = ref(me?.bubble ?? 'gold');

function close(): void {
  emit('close');
}

function save(): void {
  const value = name.value.trim();
  if (!value) return;
  saveProfile(value.slice(0, 8), pick.value);
  toast('昵称与气泡已更新');
  close();
}

/** 音效只影响本机，点了立刻生效，不用按保存 */
function toggleSound(): void {
  setSound(!S.soundOn);
  Sound.enabled = S.soundOn;
  if (S.soundOn) {
    Sound.init();
    Sound.tick(2);
  }
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') close();
}

onMounted(() => {
  requestAnimationFrame(() => (on.value = true));
  document.addEventListener('keydown', onKey);
});
onBeforeUnmount(() => document.removeEventListener('keydown', onKey));
</script>

<template>
  <div class="overlay profile" :class="{ 'is-on': on }" role="dialog" aria-modal="true" aria-label="个人设置">
    <div class="overlay__scrim" @click="close"></div>

    <div class="profile__panel">
      <button type="button" class="overlay__close" aria-label="关闭" @click="close">×</button>
      <p class="overlay__eyebrow">个人设置</p>
      <h2 class="profile__title">昵称、气泡、桌布</h2>

      <!-- 内容区自己滚，保存按钮常驻底部 -->
      <div class="profile__body">
        <label class="profile__field">
          <span>昵称</span>
          <input v-model="name" type="text" maxlength="8" placeholder="最多 8 个字" />
          <button
            type="button"
            class="btn btn--ghost btn--sm field__random"
            @click="name = randomNickname(name)"
          >
            🎲 随机
          </button>
        </label>

        <p class="profile__label">气泡样式</p>
        <div class="profile__grid">
          <button
            v-for="b in BUBBLE_STYLES"
            :key="b.id"
            type="button"
            class="profile__item"
            :class="{ 'is-on': pick === b.id }"
            :aria-pressed="pick === b.id"
            @click="pick = b.id"
          >
            <span class="profile__preview bubble" :class="bubbleClass(b.id)">干杯 🍻</span>
            <span class="profile__name">{{ b.label }}</span>
          </button>
        </div>

        <p class="profile__label">桌布主题（点一下立刻生效，只改本机）</p>
        <div class="theme__grid">
          <button
            v-for="t in THEMES"
            :key="t"
            type="button"
            class="theme__item"
            :class="{ 'is-on': S.theme === t }"
            :aria-pressed="S.theme === t"
            @click="setTheme(t)"
          >
            <span class="theme__swatch" :class="`theme__swatch--${t}`"></span>
            <span class="profile__name">{{ THEME_LABEL[t] }}</span>
          </button>
        </div>

        <p class="profile__label">本机偏好（点一下立刻生效）</p>
        <div class="profile__prefs">
          <button
            type="button"
            class="profile__pref"
            :class="{ 'is-on': S.soundOn }"
            :aria-pressed="S.soundOn"
            @click="toggleSound"
          >
            音效 <b>{{ S.soundOn ? '开' : '关' }}</b>
          </button>
        </div>

        <p class="profile__hint">昵称和气泡同桌可见 · 音效和桌布只改本机</p>
      </div>

      <div class="profile__foot">
        <button type="button" class="btn btn--primary btn--block" :disabled="!name.trim()" @click="save">
          保存
        </button>
      </div>
    </div>
  </div>
</template>
