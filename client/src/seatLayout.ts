/** Fixed chair positions around an oval table; the center stays clear for the cards. */
const SEATS: Record<number, [number, number][]> = {
  1: [[50, 88]],
  2: [[50, 88], [50, 12]],
  3: [[50, 88], [29, 19], [71, 19]],
  4: [[50, 88], [18, 50], [50, 12], [82, 50]],
  5: [[50, 88], [18, 75], [18, 25], [82, 25], [82, 75]],
  6: [[50, 88], [15, 72], [15, 28], [50, 12], [85, 28], [85, 72]],
  7: [[50, 88], [14, 85], [14, 50], [14, 15], [86, 15], [86, 50], [86, 85]],
  8: [[50, 88], [13, 85], [13, 50], [13, 15], [50, 12], [87, 15], [87, 50], [87, 85]],
  // A spectator has no physical seat, so all eight players use this full ring.
  9: [[13, 85], [13, 62], [13, 38], [13, 15], [87, 15], [87, 38], [87, 62], [87, 85]],
};

export function seatLayout(
  i: number,
  total: number,
  meIndex: number,
  feltWidth = 358,
  baseWidth = 124,
  sizeTotal = total,
  topInset = 26,
  round = false,
  feltHeight = feltWidth
) {
  const count = Math.max(1, Math.min(total, 9));
  const offset = ((i - meIndex) % count + count) % count;
  if (round) {
    let radius = Math.max(40, Math.min(feltWidth * 0.43, feltHeight * 0.43, feltWidth / 2 - 6, feltHeight / 2 - 36));
    let chord = 2 * radius * Math.sin(Math.PI / count);
    let width = Math.max(58, Math.min(baseWidth, Math.floor(chord * 0.82)));
    radius = Math.max(40, Math.min(radius, feltWidth / 2 - width / 2 - 6));
    const angle = Math.PI / 2 + (offset * Math.PI * 2) / count;
    chord = 2 * radius * Math.sin(Math.PI / count);
    width = Math.max(58, Math.min(baseWidth, Math.floor(chord * 0.82)));
    const left = 50 + (Math.cos(angle) * radius * 100) / feltWidth;
    const top = 50 + (Math.sin(angle) * radius * 100) / feltHeight;
    return {
      left: `clamp(${Math.ceil(width / 2)}px, ${left}%, calc(100% - ${Math.ceil(width / 2)}px))`,
      top: `${top}%`,
      zIndex: String(Math.round(10 + Math.sin(angle) * 8)),
      width: `${width}px`,
    };
  }
  const position = count === 9 ? offset - 1 : offset;
  const [left = 50, top = 50] = SEATS[count][position] ?? [];
  // Keep the current 8-player sizing when requested; otherwise let small
  // tables breathe while still shrinking before neighboring seats collide.
  const size = Math.max(2, sizeTotal || count);
  const chord = 0.62 * feltWidth * Math.sin(Math.PI / size);
  const width = Math.max(64, Math.min(baseWidth, Math.round(chord) - 8));

  const halfWidth = Math.ceil(width / 2);
  return {
    left: `clamp(${halfWidth}px, ${left}%, calc(100% - ${halfWidth}px))`,
    top: `clamp(${topInset}px, ${top}%, calc(100% - ${topInset}px))`,
    zIndex: String(Math.max(1, Math.min(20, Math.round(top / 5)))),
    width: `${width}px`,
  };
}
