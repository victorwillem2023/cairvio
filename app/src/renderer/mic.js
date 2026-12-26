// Runs beside the page: hands the sound on in pieces of a tenth of a second.
class Pieces extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Float32Array(1600); this.n = 0; }
  process([input]) {
    // a microphone that is quiet can give nothing at all: that is silence too, and a sentence ends by it
    for (const x of input[0] ?? new Float32Array(128)) { this.piece[this.n++] = x; if (this.n === 1600) { this.port.postMessage(this.piece); this.piece = new Float32Array(1600); this.n = 0; } }
    return true;
  }
}
registerProcessor('pieces', Pieces);
