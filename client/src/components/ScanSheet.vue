<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

const emit = defineEmits<{ (e: 'code', text: string): void; (e: 'close'): void }>();

interface CodeDetector {
  detect: (src: CanvasImageSource) => Promise<Array<{ rawValue: string }>>;
}
type DetectorCtor = new (opts?: { formats?: string[] }) => CodeDetector;

/** 只有 Chrome/Edge（Android、ChromeOS、macOS）带 BarcodeDetector，没有的话进房页不显示扫码按钮 */
const Detector = (window as any).BarcodeDetector as DetectorCtor | undefined;

const videoEl = ref<HTMLVideoElement | null>(null);
const fileEl = ref<HTMLInputElement | null>(null);
const err = ref('');
let stream: MediaStream | null = null;
let timer = 0;
let busy = false;

function makeDetector(): CodeDetector | null {
  if (!Detector) return null;
  try {
    return new Detector({ formats: ['qr_code'] });
  } catch {
    return new Detector();
  }
}

function pick(errText: string): void {
  err.value = errText;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  fileEl.value?.click();
}

/** http（非 HTTPS）不是安全上下文，拿不到摄像头就退回“拍一张再解码” */
async function live(): Promise<void> {
  const detector = makeDetector();
  if (!detector) return;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  } catch {
    pick('这个浏览器开不了摄像头，拍一张二维码也行');
    return;
  }
  const el = videoEl.value;
  if (el) {
    el.srcObject = stream;
    void el.play().catch(() => {}); // 别 await：play() 没画面时可能一直不 resolve
  }
  timer = window.setInterval(async () => {
    if (busy || !videoEl.value) return;
    busy = true;
    try {
      const codes = await detector.detect(videoEl.value);
      if (codes[0]?.rawValue) emit('code', codes[0].rawValue);
    } catch {
      /* 单帧识别失败就下一帧再来 */
    }
    busy = false;
  }, 300);
}

async function onFile(e: Event): Promise<void> {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  const detector = makeDetector();
  if (!file || !detector) return;
  try {
    const bitmap = await createImageBitmap(file);
    const codes = await detector.detect(bitmap);
    if (codes[0]?.rawValue) emit('code', codes[0].rawValue);
    else err.value = '这张图里没认出二维码，再拍一次';
  } catch {
    err.value = '这张图读不出来，再拍一次';
  }
}

onMounted(() => {
  if (navigator.mediaDevices?.getUserMedia) void live();
  else pick('这个浏览器开不了摄像头，拍一张二维码也行');
});

onBeforeUnmount(() => {
  clearInterval(timer);
  stream?.getTracks().forEach((t) => t.stop());
});
</script>

<template>
  <div class="overlay scan is-on" role="dialog" aria-modal="true" aria-label="扫码加入">
    <div class="overlay__scrim" @click="emit('close')"></div>

    <div class="scan__box">
      <video v-show="!err" ref="videoEl" class="scan__video" autoplay playsinline muted></video>
      <p class="scan__tip">{{ err || '对准房主屏幕上的二维码' }}</p>
      <button type="button" class="btn btn--ghost btn--sm btn--block" @click="fileEl?.click()">
        📷 拍照扫描
      </button>
    </div>

    <button type="button" class="overlay__close" aria-label="关闭扫码" @click="emit('close')">×</button>
    <input ref="fileEl" type="file" accept="image/*" capture="environment" hidden @change="onFile" />
  </div>
</template>
