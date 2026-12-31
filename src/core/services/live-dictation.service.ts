import { Injectable, inject, signal } from '@angular/core';
import { joinWords } from '../parsers/transcript.parser';
import { parseLiveEventText } from '../parsers/live-event.parser';
import { resampleLinear } from '../parsers/wav.parser';
import type { TranscriptWord } from '../models/transcript.model';
import { AsrHttpAdapter } from '../../adapters/asr-http.adapter';

const LIVE_CHUNK = 16_000;
const READY_TIMEOUT_MS = 20_000;

@Injectable({ providedIn: 'root' })
export class LiveDictationService {
  readonly #asr = inject(AsrHttpAdapter);

  readonly recording = signal(false);
  readonly starting = signal(false);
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
  #closing = false;
  #resampleRemainder: Float32Array = new Float32Array(0);
  #sendBuffer: Float32Array = new Float32Array(0);
  #readyWait: { resolve: () => void; reject: (error: Error) => void } | null = null;

  committedText(): string {
    return joinWords(this.committed());
  }

  partialText(): string {
    return joinWords(this.partial());
  }

  async start(language: string): Promise<void> {
    if (this.recording() || this.starting()) {
      throw new Error('Live dictation is already running.');
    }
    this.#assertLiveSupport();
    this.error.set('');
    this.committed.set([]);
    this.partial.set([]);
    this.language.set('');
    this.#started = false;
    this.#closing = false;
    this.#resampleRemainder = new Float32Array(0);
    this.#sendBuffer = new Float32Array(0);
    this.starting.set(true);

    try {
      this.#stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      this.#context = new AudioContext();
      if (this.#context.state === 'suspended') {
        await this.#context.resume();
      }
      await this.#context.audioWorklet.addModule('/pcm-capture-worklet.js');
      this.#source = this.#context.createMediaStreamSource(this.#stream);
      this.#worklet = new AudioWorkletNode(this.#context, 'pcm-capture');
      this.#worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
        try {
          this.#onPcm(event.data, this.#context?.sampleRate ?? 48_000);
        } catch (error) {
          this.#fail(error instanceof Error ? error.message : 'Live audio capture failed.');
        }
      };
      this.#worklet.onprocessorerror = () => {
        this.#fail('The microphone processor stopped unexpectedly.');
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
        this.#fail(this.#asr.readError(new Error('Live dictation socket failed.')));
      });
      this.#socket.addEventListener('close', () => {
        if (!this.#closing && (this.recording() || this.starting())) {
          this.#fail('Live dictation disconnected before the session finished.');
        }
      });

      await this.#waitForOpen(this.#socket);
      const ready = this.#waitForReady();
      this.#socket.send(JSON.stringify({ type: 'start', language }));
      this.recording.set(true);
      await ready;
    } catch (error) {
      this.#teardownAudio();
      this.#closeSocket();
      this.recording.set(false);
      const message = describeLiveError(error);
      this.error.set(message);
      throw new Error(message);
    } finally {
      this.starting.set(false);
    }
  }

  async stop(): Promise<void> {
    this.#closing = true;
    if (this.#socket && this.#socket.readyState === WebSocket.OPEN) {
      this.#flushSendBuffer();
      this.#socket.send(JSON.stringify({ type: 'finish' }));
      await this.#waitForDone(this.#socket);
    }
    this.#teardownAudio();
    this.#closeSocket();
    this.recording.set(false);
    this.starting.set(false);
  }

  #assertLiveSupport(): void {
    if (typeof window === 'undefined') {
      throw new Error('Live dictation is only available in the browser.');
    }
    if (!window.isSecureContext) {
      throw new Error('Live dictation needs a secure context. Open the studio from localhost or HTTPS.');
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser cannot access the microphone.');
    }
    if (typeof AudioWorkletNode === 'undefined') {
      throw new Error('This browser does not support AudioWorklet live capture.');
    }
  }

  #onPcm(chunk: Float32Array, sampleRate: number): void {
    if (!(chunk instanceof Float32Array) || !chunk.length) {
      return;
    }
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
    if (this.#sendBuffer.length >= LIVE_CHUNK) {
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
    try {
      const event = parseLiveEventText(data);
      if (event.type === 'ready') {
        this.#started = true;
        this.language.set(event.language);
        this.#readyWait?.resolve();
        this.#readyWait = null;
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
        this.#fail(event.message || 'Live dictation failed.');
        return;
      }
      if (event.type === 'done') {
        this.partial.set([]);
        this.#closeSocket();
      }
    } catch (error) {
      this.#fail(error instanceof Error ? error.message : 'Live dictation failed.');
    }
  }

  #waitForOpen(socket: WebSocket): Promise<void> {
    if (socket.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('The live dictation socket timed out while connecting.'));
      }, 8_000);
      socket.addEventListener(
        'open',
        () => {
          window.clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      socket.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          reject(new Error('Could not open the live dictation socket. Check that npm start is running.'));
        },
        { once: true },
      );
    });
  }

  #waitForReady(): Promise<void> {
    if (this.#started) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.#readyWait = null;
        reject(new Error('Live dictation did not become ready. Speak for a moment, or choose a language and try again.'));
      }, READY_TIMEOUT_MS);
      this.#readyWait = {
        resolve: () => {
          window.clearTimeout(timer);
          resolve();
        },
        reject: (error) => {
          window.clearTimeout(timer);
          reject(error);
        },
      };
    });
  }

  #waitForDone(socket: WebSocket): Promise<void> {
    if (socket.readyState !== WebSocket.OPEN) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => resolve(), 8_000);
      const finish = () => {
        window.clearTimeout(timer);
        resolve();
      };
      socket.addEventListener('close', finish, { once: true });
      socket.addEventListener('message', (event) => {
        if (typeof event.data === 'string' && event.data.includes('"type":"done"')) {
          finish();
        }
      });
    });
  }

  #fail(message: string): void {
    this.#closing = true;
    this.error.set(message);
    this.#readyWait?.reject(new Error(message));
    this.#readyWait = null;
    this.#teardownAudio();
    this.#closeSocket();
    this.recording.set(false);
    this.starting.set(false);
  }

  #closeSocket(): void {
    if (!this.#socket) {
      return;
    }
    const socket = this.#socket;
    this.#socket = null;
    this.#closing = true;
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      socket.close();
    }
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

function padToLiveChunk(samples: Float32Array, chunkSize = LIVE_CHUNK): Float32Array {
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

function describeLiveError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Allow the microphone for this site and try again.';
    }
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
      return 'No microphone was found. Connect a microphone and try again.';
    }
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
      return 'The microphone is busy or unavailable. Close other apps that are using it and try again.';
    }
    if (error.name === 'SecurityError') {
      return 'The browser blocked microphone access for this page.';
    }
    return error.message || 'Microphone access failed.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Live dictation failed.';
}
