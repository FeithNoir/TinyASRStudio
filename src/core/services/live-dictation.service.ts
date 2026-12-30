import { Injectable, inject, signal } from '@angular/core';
import { joinWords } from '../parsers/transcript.parser';
import { resampleLinear } from '../parsers/wav.parser';
import type { LiveEvent, TranscriptWord } from '../models/transcript.model';
import { AsrHttpAdapter } from '../../adapters/asr-http.adapter';

@Injectable({ providedIn: 'root' })
export class LiveDictationService {
  readonly #asr = inject(AsrHttpAdapter);

  readonly recording = signal(false);
  readonly committed = signal<TranscriptWord[]>([]);
  readonly partial = signal<TranscriptWord[]>([]);
  readonly language = signal('');
  readonly error = signal('');
  readonly level = signal(0);

  #socket: WebSocket | null = null;
  #context: AudioContext | null = null;
  #stream: MediaStream | null = null;
  #worklet: AudioWorkletNode | null = null;
  #source: MediaStreamAudioSourceNode | null = null;
  #started = false;
  #resampleRemainder: Float32Array = new Float32Array(0);
  #sendBuffer: Float32Array = new Float32Array(0);

  committedText(): string {
    return joinWords(this.committed());
  }

  partialText(): string {
    return joinWords(this.partial());
  }

  async start(language: string): Promise<void> {
    this.error.set('');
    this.committed.set([]);
    this.partial.set([]);
    this.language.set('');
    this.#started = false;
    this.#resampleRemainder = new Float32Array(0);
    this.#sendBuffer = new Float32Array(0);

    this.#stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
    this.#context = new AudioContext();
    await this.#context.audioWorklet.addModule('/pcm-capture-worklet.js');
    this.#source = this.#context.createMediaStreamSource(this.#stream);
    this.#worklet = new AudioWorkletNode(this.#context, 'pcm-capture');
    this.#worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
      this.#onPcm(event.data, this.#context?.sampleRate ?? 48_000);
    };
    const mute = this.#context.createGain();
    mute.gain.value = 0;
    this.#source.connect(this.#worklet);
    this.#worklet.connect(mute);
    mute.connect(this.#context.destination);

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    this.#socket = new WebSocket(`${protocol}://${window.location.host}/api/live`);
    this.#socket.binaryType = 'arraybuffer';
    this.#socket.addEventListener('message', (event) => this.#onSocketMessage(event.data));
    this.#socket.addEventListener('error', () => {
      this.error.set(this.#asr.readError(new Error('Live dictation socket failed.')));
    });

    await this.#waitForOpen(this.#socket);
    this.#socket.send(JSON.stringify({ type: 'start', language }));
    this.recording.set(true);
  }

  async stop(): Promise<void> {
    if (this.#socket && this.#socket.readyState === WebSocket.OPEN) {
      this.#flushSendBuffer();
      this.#socket.send(JSON.stringify({ type: 'finish' }));
    }
    this.#teardownAudio();
    this.recording.set(false);
  }

  #onPcm(chunk: Float32Array, sampleRate: number): void {
    const merged = concat(this.#resampleRemainder, chunk);
    const ratio = sampleRate / 16_000;
    const usable = Math.floor(merged.length / ratio) * ratio;
    const cut = Math.floor(usable);
    const head = merged.subarray(0, cut);
    this.#resampleRemainder = new Float32Array(merged.subarray(cut));
    const samples = resampleLinear(head, sampleRate, 16_000);
    this.level.set(peak(samples));

    if (!this.#socket || this.#socket.readyState !== WebSocket.OPEN) {
      return;
    }

    this.#sendBuffer = concat(this.#sendBuffer, samples);
    if (this.#sendBuffer.length >= 16000) {
      this.#flushSendBuffer();
    }
  }

  #flushSendBuffer(): void {
    if (!this.#socket || this.#socket.readyState !== WebSocket.OPEN || !this.#sendBuffer.length) {
      return;
    }
    const padded = padToLiveChunk(this.#sendBuffer);
    const payload = padded.buffer.slice(padded.byteOffset, padded.byteOffset + padded.byteLength);
    this.#socket.send(payload as ArrayBuffer);
    this.#sendBuffer = new Float32Array(0);
  }

  #onSocketMessage(data: unknown): void {
    if (typeof data !== 'string') {
      return;
    }
    const event = JSON.parse(data) as LiveEvent;
    if (event.type === 'ready') {
      this.#started = true;
      this.language.set(event.language);
      return;
    }
    if (event.type === 'partial') {
      this.partial.set([...(event.open ?? []), ...(event.tail ?? [])]);
      return;
    }
    if (event.type === 'commit') {
      this.committed.update((words) => [...words, ...(event.words ?? [])]);
      this.partial.set([]);
      return;
    }
    if (event.type === 'replace' && event.text) {
      this.committed.set([{ text: event.text, start: 0, end: 0 }]);
      this.partial.set([]);
      return;
    }
    if (event.type === 'error') {
      this.error.set(event.message || 'Live dictation failed.');
      return;
    }
    if (event.type === 'done') {
      this.partial.set([]);
      this.#socket?.close();
      this.#socket = null;
    }
  }

  #waitForOpen(socket: WebSocket): Promise<void> {
    if (socket.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error('Could not open the live dictation socket.')), {
        once: true,
      });
    });
  }

  #teardownAudio(): void {
    this.#worklet?.disconnect();
    this.#source?.disconnect();
    this.#stream?.getTracks().forEach((track) => track.stop());
    void this.#context?.close();
    this.#worklet = null;
    this.#source = null;
    this.#stream = null;
    this.#context = null;
    this.level.set(0);
  }
}

function concat(left: Float32Array, right: Float32Array): Float32Array {
  const output = new Float32Array(left.length + right.length);
  output.set(left, 0);
  output.set(right, left.length);
  return output;
}

function padToLiveChunk(samples: Float32Array, chunkSize = 16000): Float32Array {
  if (!samples.length || samples.length % chunkSize === 0) {
    return samples;
  }
  const padded = new Float32Array(samples.length + (chunkSize - (samples.length % chunkSize)));
  padded.set(samples);
  return padded;
}

function peak(samples: Float32Array): number {
  let value = 0;
  for (const sample of samples) {
    value = Math.max(value, Math.abs(sample));
  }
  return value;
}
