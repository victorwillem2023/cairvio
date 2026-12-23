import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';

/**
 * The person's messages, taken in as they are sent. An agent takes a while to start, and works through what waits one by one, so
 * a press on Stop has to reach the words that weren't given to it yet as well.
 */
export class Heard {
  private stops = 0;
  constructor(private readonly prompt: AsyncIterable<SDKUserMessage>) {}
  stop() { this.stops++; }
  /** Each message, with whether the person pressed Stop after they sent it. */
  all(): AsyncGenerator<{ message: SDKUserMessage; off: () => boolean }, void> {
    const waiting: { message: SDKUserMessage; off: () => boolean }[] = [];
    let wake: () => void = () => undefined;
    let over = false;
    let failed: { why: unknown } | null = null;
    void (async () => {
      for await (const message of this.prompt) { const at = this.stops; waiting.push({ message, off: () => at !== this.stops }); wake(); }
    })().catch((why: unknown) => { failed = { why }; }).finally(() => { over = true; wake(); });
    return (async function* () {
      for (;;) {
        while (waiting.length) yield waiting.shift()!;
        if (failed) throw (failed as { why: unknown }).why;
        if (over) return;
        await new Promise<void>((r) => { wake = r; });
      }
    })();
  }
}
