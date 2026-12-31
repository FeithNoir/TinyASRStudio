class PcmCaptureProcessor extends AudioWorkletProcessor {
  #pending = new Float32Array(2048);
  #offset = 0;

  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel || !channel.length) {
      return true;
    }
    let index = 0;
    while (index < channel.length) {
      const room = this.#pending.length - this.#offset;
      const take = Math.min(room, channel.length - index);
      this.#pending.set(channel.subarray(index, index + take), this.#offset);
      this.#offset += take;
      index += take;
      if (this.#offset === this.#pending.length) {
        this.port.postMessage(this.#pending.slice(0));
        this.#offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-capture', PcmCaptureProcessor);
