import { AudioBufferSource, BufferTarget, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, WebMOutputFormat } from 'mediabunny';
import { FRAMES, type Reel } from '../shared/reel';

export interface Sound { left: Float32Array; right: Float32Array; rate: number }
const PER_SECOND = 30;

/** One film out of the pictures of a video and its sound. The pictures come a second at a time, so a long one fits too. */
export async function filmWithSound(d: string, v: string, reel: Reel, sound: Sound, doing: (done: number) => void): Promise<{ bytes: Uint8Array; kind: 'mp4' | 'webm' }> {
  const { width, height } = FRAMES[reel.frame!], total = Math.round(reel.long * PER_SECOND), size = { width, height, bitrate: 10_000_000 };
  const avc = await getFirstEncodableVideoCodec(['avc'], size), other = avc ? null : await getFirstEncodableVideoCodec(['vp9', 'vp8'], size), voice = await getFirstEncodableAudioCodec(avc ? ['aac', 'opus'] : ['opus'], { numberOfChannels: 2, sampleRate: 48_000 });
  const codec = avc ?? other;
  if (!codec || !voice) throw Error('This computer can’t make a film here.');
  const canvas = new OffscreenCanvas(width, height), pen = canvas.getContext('2d', { alpha: false })!, target = new BufferTarget();
  const output = new Output({ format: avc ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target });
  const seen = new CanvasSource(canvas, { codec, bitrate: size.bitrate }), heard = new AudioBufferSource({ codec: voice, bitrate: 192_000 });
  output.addVideoTrack(seen, { frameRate: PER_SECOND });
  output.addAudioTrack(heard);
  let mine = false;
  try {
    await output.start();
    await heard.add(await at48(sound));
    heard.close();
    const second = (i: number) => (i < total ? window.cairvio.studio.frames(d, v, i, Math.min(total, i + PER_SECOND), PER_SECOND) : null);
    let next = second(0);
    for (let i = 0; next; i += PER_SECOND) {
      const pictures = await next;
      mine = true;
      // the next second is taken while this one goes into the film
      next = second(i + PER_SECOND);
      next?.catch(() => {});
      for (const [j, p] of pictures.entries()) {
        const picture = await createImageBitmap(new Blob([new Uint8Array(p)], { type: 'image/jpeg' }));
        pen.drawImage(picture, 0, 0, width, height);
        picture.close();
        await seen.add((i + j) / PER_SECOND, 1 / PER_SECOND);
      }
      doing(Math.min(1, (i + pictures.length) / total));
    }
    seen.close();
    await output.finalize();
    return { bytes: new Uint8Array(target.buffer!), kind: avc ? 'mp4' : 'webm' };
  } catch (e) { await output.cancel().catch(() => {}); throw e; } finally { if (mine) void window.cairvio.studio.frames(d, v, 0, 0, PER_SECOND).catch(() => {}); }
}
/** Films like their sound at 48000 samples a second. */
function at48({ left, right, rate }: Sound): Promise<AudioBuffer> {
  const from = new AudioBuffer({ length: left.length, numberOfChannels: 2, sampleRate: rate });
  from.copyToChannel(left as Float32Array<ArrayBuffer>, 0); from.copyToChannel(right as Float32Array<ArrayBuffer>, 1);
  const to = new OfflineAudioContext(2, Math.ceil((left.length / rate) * 48_000), 48_000), node = new AudioBufferSourceNode(to, { buffer: from });
  node.connect(to.destination);
  node.start();
  return to.startRendering();
}
