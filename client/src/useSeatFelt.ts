import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import { seatLayout } from './seatLayout';

/** 测量牌桌容器宽度，让座位宽度随屏幕收缩，8 人时也不互相遮挡 */
export function useSeatFelt(felt: Ref<HTMLElement | null>) {
  const feltWidth = ref(0);
  const feltHeight = ref(0);
  let ro: ResizeObserver | null = null;

  onMounted(() => {
    if (!felt.value) return;
    feltWidth.value = felt.value.clientWidth;
    feltHeight.value = felt.value.clientHeight;
    ro = new ResizeObserver(() => {
      feltWidth.value = felt.value?.clientWidth ?? 0;
      feltHeight.value = felt.value?.clientHeight ?? 0;
    });
    ro.observe(felt.value);
  });

  onBeforeUnmount(() => ro?.disconnect());

  const seatStyle = (i: number, total: number, meIndex: number, sizeTotal?: number, topInset?: number, round = false) => {
    const inset = topInset === undefined
      ? undefined
      : Math.min(topInset, Math.max(24, Math.round((feltHeight.value || 358) * 0.18)));
    return seatLayout(i, total, meIndex, feltWidth.value || 358, 124, sizeTotal, inset, round, feltHeight.value || 358);
  };

  return { seatStyle };
}
