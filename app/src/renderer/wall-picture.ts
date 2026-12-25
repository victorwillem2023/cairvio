import type { Spot } from '../shared/storm';
import { readPicture } from './Notes';

const { cairvio } = window;
/** How a picture stands on the board: small, so the board stays quick. */
async function smallOf(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file), k = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * k)); c.height = Math.max(1, Math.round(bitmap.height * k));
  const pen = c.getContext('2d')!;
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, c.width, c.height); pen.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return c.toDataURL('image/jpeg', 0.82);
}
/** Puts a picture on the board, and then looks what makes it work. */
export async function bring(project: string, f: File, at: Spot) {
  const [p, small] = await Promise.all([readPicture(f), smallOf(f)]);
  const name = f.name && !/^image\.\w+$/i.test(f.name) ? f.name.replace(/\.\w+$/, '') : 'Something like this';
  const id = await cairvio.storm.picture(project, { jpg: p.jpg!, colours: p.measured.match(/#[\da-f]{6}/gi) ?? [] }, small, name, at);
  await cairvio.storm.look(project, id);
}
