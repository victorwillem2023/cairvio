import { setTimeout as wait } from 'node:timers/promises';
import type { ApkMade } from '../shared/apk';
import type { Making } from './apk';

/** The practice stand-in: the same steps on the screen, and no program runs. */
export const practiceApk = async ({ signal, tell }: Pick<Making, 'signal' | 'tell'>): Promise<ApkMade> => {
  for (const step of ['Copying your app', 'Getting the packages of your app', 'Getting the Android part ready']) { tell(step); await wait(700, null, { signal }); }
  for (let i = 0; i < 20; i++) { tell('Building your app', i / 20); await wait(250, null, { signal }); }
  tell('Signing your app');
  await wait(500, null, { signal });
  return { name: 'Loops in Bruges', at: Date.now(), bytes: 37_400_000, version: 1, package: 'dev.cairvio.test.practice' };
};
/** No door opens in practice: this address leads nowhere. */
export const PRACTICE_DOOR = 'http://192.0.2.1/practice';
