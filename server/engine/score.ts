import { compareHands } from './hand';
import { EvaluatedHand, GameConfig, ScorePlayer, ScoreResult, ScoreRow } from './types';

const round = (n: number): number => Math.round(n * 100) / 100;

/**
 * 开牌结算。
 *
 * multipliers 的长度决定「最小几人喝酒」：默认 [6] 只有最小的 1 人喝 6×基数；
 * 设为 [6, 5, 4] 则最小的三人依次喝 6×、5×、4×基数（最小的喝最多）。
 * 若第 k 小出现并列，并列者一并按梯度喝酒。
 *
 * 加底只叠加给命中喝酒的人：每出现一个豹子 +2×基数，每出现一个同花顺 +1×基数。
 * 换牌罚酒已在换牌时即时结清，这里只展示、不重复累加。
 */
export function settle(
  entries: Array<{ player: ScorePlayer; hand: EvaluatedHand }>,
  config: GameConfig
): ScoreResult {
  if (entries.length === 0) {
    throw new Error('settle: 至少需要一名玩家');
  }

  const ascending = [...entries].sort((a, b) => compareHands(a.hand, b.hand));
  const multipliers = config.multipliers.length > 0 ? config.multipliers : [6];
  const k = Math.min(Math.max(1, multipliers.length), ascending.length);

  // 最少 k 人喝酒；若第 k 小与后面并列，则并列者全部纳入
  const threshold = ascending[k - 1].hand;
  const drinkers = ascending.filter((e) => compareHands(e.hand, threshold) <= 0);
  const drinkerOrder = new Map(drinkers.map((e, i) => [e.player.id, i]));

  const trips = entries.filter((e) => e.hand.type === 'trips').length;
  const straightFlushes = entries.filter((e) => e.hand.type === 'straightFlush').length;
  const bonusUnits = trips * 2 + straightFlushes * 1;

  const rows: ScoreRow[] = entries.map(({ player, hand }) => {
    const order = drinkerOrder.get(player.id);
    const isMin = order !== undefined;
    const mult = isMin ? multipliers[Math.min(order, multipliers.length - 1)] : 0;
    const swapCups = round(
      player.swapHandCount * config.base * config.swapHandUnits +
        player.swapCommunityCount * config.base * config.swapCommunityUnits
    );
    const minCups = round(mult * config.base);
    const bonus = isMin ? round(bonusUnits * config.base) : 0;
    return {
      playerId: player.id,
      name: player.name,
      hand,
      isMin,
      mult,
      swapCups,
      minCups,
      bonus,
      total: round(player.drinks + minCups + bonus),
    };
  });

  const minRows = rows
    .filter((r) => r.isMin)
    .sort((a, b) => compareHands(a.hand, b.hand));

  rows.sort((a, b) => b.total - a.total || compareHands(a.hand, b.hand));

  return {
    rows,
    mins: minRows,
    trips,
    straightFlushes,
  };
}
