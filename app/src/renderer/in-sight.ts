import { WIDE, type Box } from '../shared/storm';

/** How the board has to stand to show all of these, never closer than their own size. `least`: not smaller than this either, also when not all of it fits then. */
export function inSight(all: Box[], stage: { clientWidth: number; clientHeight: number }, least: number): { k: number; x: number; y: number } {
  const [l, t] = [Math.min(...all.map((b) => b.x)), Math.min(...all.map((b) => b.y))], [r, b] = [Math.max(...all.map((x) => x.x + WIDE)), Math.max(...all.map((x) => x.y + x.tall))];
  // smaller than somebody can zoom by hand when that is what it takes: "Show all" shows all
  const k = Math.max(least, Math.min(1, (stage.clientWidth - 72) / (r - l), (stage.clientHeight - 110) / (b - t)));
  // what is too tall begins at the top, so no first row lies behind the bar
  return { k, x: stage.clientWidth / 2 - ((l + r) / 2) * k, y: Math.max((stage.clientHeight - 30) / 2 - ((t + b) / 2) * k, 40 - t * k) };
}
