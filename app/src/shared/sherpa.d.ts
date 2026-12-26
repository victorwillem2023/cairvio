declare module 'sherpa-onnx-node' {
  interface Stream { acceptWaveform(w: { samples: Float32Array; sampleRate: number }): void }
  class OfflineRecognizer { constructor(config: object); createStream(names?: string): Stream; decode(s: Stream): void; getResult(s: Stream): { text: string } }
  class Vad { constructor(config: object, seconds: number); acceptWaveform(s: Float32Array): void; isEmpty(): boolean; isDetected(): boolean; pop(): void; front(outside: boolean): { start: number; samples: Float32Array }; flush(): void }
  const all: { OfflineRecognizer: typeof OfflineRecognizer; Vad: typeof Vad };
  export default all;
}
