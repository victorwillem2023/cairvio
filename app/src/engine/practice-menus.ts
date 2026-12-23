import { menusFor } from './menus';

/** The practice app is big enough to gain from a debug menu. */
export const practiceMenus = menusFor({ game: false, states: 34, screens: 12, files: 41, lines: 5200, menu: false, hook: false, opens: true, where: ['src/web/list.ts', 'src/routes/options.ts'] });

/** What a debug menu could offer in the practice app, on the page itself: Cairvio reads it from there. */
export const PRACTICE_INSIDE = `<script>(() => {
  let offline = false, slow = false, tries = 1, ms = 340;
  const rows = () => [...document.querySelectorAll('nav button')];
  const show = (on) => rows().forEach((b) => { b.style.display = on ? '' : 'none'; });
  setInterval(() => { ms = Math.round((slow ? 1900 : 340) + Math.random() * (slow ? 700 : 90)); }, 600);
  window.__cairvio = {
    state: () => ({ place: 'Bruges', routes: rows().filter((b) => b.style.display !== 'none').map((b) => b.innerText), picked: [...document.querySelectorAll('ellipse')].some((e) => e.style.opacity === '1'), planner: { answerTimeInMs: ms, tries, waiting: slow && ms > 2200 }, signIn: { token: 'practice-only' } }),
    actions: [
      { name: 'No internet', on: () => offline, run: () => { offline = !offline; document.querySelector('svg').style.filter = offline ? 'grayscale(1) opacity(.35)' : ''; } },
      { name: 'Slow answers', on: () => slow, run: () => { slow = !slow; tries++; } },
      { name: 'Empty list', run: () => show(false) },
      { name: 'Full list', run: () => show(true) },
      { name: 'First visit', run: () => location.reload() },
    ],
  };
})()</script>`;
