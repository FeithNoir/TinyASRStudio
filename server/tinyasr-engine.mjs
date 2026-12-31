import { spawn } from 'node:child_process';
import { adapterConfig, missingEngineFiles } from './config.mjs';
import { float32ToBuffer } from './wav.mjs';
import { pickDetectedLanguage, toCanonicalTranscript } from './transcript.mjs';

export class TinyAsrEngine {
  #child = null;
  #buffer = Buffer.alloc(0);
  #pending = [];
  #queue = Promise.resolve();
  #ready = false;
  #languages = ['en', 'es', 'it', 'pt'];
  #live = false;
  #closed = false;
  #startPromise = null;
  #stopping = null;

  get languages() {
    return [...this.#languages];
  }

  get ready() {
    return this.#ready;
  }

  get live() {
    return this.#live;
  }

  async start() {
    if (this.#ready) {
      return;
    }
    if (this.#stopping) {
      await this.#stopping;
    }
    if (this.#ready) {
      return;
    }
    if (!this.#startPromise) {
      this.#startPromise = this.#boot().finally(() => {
        this.#startPromise = null;
      });
    }
    return this.#startPromise;
  }

  async detect(samples, candidates = this.#languages) {
    return this.#enqueue(async () => {
      await this.start();
      const lang = candidates.filter((code) => this.#languages.includes(code)).join(',') || this.#languages.join(',');
      const event = await this.#request(
        { op: 'detect', id: Date.now(), lang, samples: samples.length },
        samples,
      );
      if (event.ev === 'error') {
        throw new Error(event.message || 'Language detection failed.');
      }
      return pickDetectedLanguage(event.langs, this.#languages);
    });
  }

  async transcribe(samples, language) {
    return this.#enqueue(async () => {
      await this.start();
      const lang = this.#assertLanguage(language);
      const id = Date.now();
      const ready = await this.#request(
        {
          op: 'file',
          id,
          model: adapterConfig.modelName,
          lang,
          beam: adapterConfig.beam,
          samples: samples.length,
        },
        samples,
      );
      if (ready.ev === 'error') {
        throw new Error(ready.message || 'TinyASR could not start file recognition.');
      }

      const words = [];
      for (;;) {
        const event = await this.#request({ op: 'next', id });
        if (event.ev === 'error') {
          throw new Error(event.message || 'TinyASR failed while reading the file.');
        }
        if (event.ev === 'file_words' && Array.isArray(event.words)) {
          words.push(...event.words);
        }
        if (event.ev === 'file_done') {
          break;
        }
      }

      return toCanonicalTranscript({
        language: ready.lang || lang,
        duration: ready.duration ?? samples.length / 16_000,
        words,
      });
    });
  }

  async startLive(language) {
    return this.#enqueue(async () => {
      await this.start();
      if (this.#live) {
        await this.#finishLiveUnlocked();
      }
      const lang = this.#assertLanguage(language);
      const event = await this.#request({
        op: 'start',
        model: adapterConfig.modelName,
        lang,
        beam: adapterConfig.beam,
      });
      if (event.ev === 'error') {
        throw new Error(event.message || 'TinyASR could not start live dictation.');
      }
      this.#live = true;
      return { language: event.lang || lang };
    });
  }

  async pushLive(samples) {
    return this.#enqueue(async () => {
      if (!this.#live) {
        throw new Error('Live dictation is not running.');
      }
      if (!samples.length || samples.length % 16000 !== 0) {
        throw new Error('Live audio must be sent in 1-second chunks.');
      }
      const event = await this.#request({ op: 'push', samples: samples.length }, samples);
      if (event.ev === 'error') {
        throw new Error(event.message || 'TinyASR rejected a live audio chunk.');
      }
      return Array.isArray(event.events) ? event.events : [];
    });
  }

  async finishLive() {
    return this.#enqueue(async () => this.#finishLiveUnlocked());
  }

  async stop() {
    if (this.#stopping) {
      return this.#stopping;
    }
    this.#stopping = this.#stopUnlocked().finally(() => {
      this.#stopping = null;
    });
    return this.#stopping;
  }

  async #boot() {
    const missing = missingEngineFiles();
    if (missing.length) {
      throw new Error(`TinyASR files are missing: ${missing.join(', ')}`);
    }
    await this.#spawn();
    await this.#request({ op: 'hello' });
    const loaded = await this.#request({
      op: 'load',
      name: adapterConfig.modelName,
      path: adapterConfig.modelPath.replaceAll('\\', '/'),
      threads: adapterConfig.threads,
      para: true,
    });
    if (Array.isArray(loaded.langs) && loaded.langs.length) {
      this.#languages = loaded.langs;
    }
    await this.#request({
      op: 'load_lid',
      path: adapterConfig.lidPath.replaceAll('\\', '/'),
      threads: adapterConfig.threads,
    });
    this.#ready = true;
  }

  async #finishLiveUnlocked() {
    if (!this.#live) {
      return { language: '', events: [] };
    }
    const event = await this.#request({ op: 'finish' });
    this.#live = false;
    if (event.ev === 'error') {
      throw new Error(event.message || 'TinyASR could not finish live dictation.');
    }
    return {
      language: event.lang || '',
      events: Array.isArray(event.events) ? event.events : [],
    };
  }

  async #stopUnlocked() {
    this.#closed = true;
    this.#ready = false;
    this.#live = false;
    const child = this.#child;
    this.#child = null;
    this.#rejectAll(new Error('TinyASR engine process exited.'));
    if (!child) {
      return;
    }
    try {
      child.stdin.write(`${JSON.stringify({ op: 'quit' })}\n`);
    } catch {
      // The process may already be gone.
    }
    child.kill();
  }

  #assertLanguage(language) {
    const code = String(language || '').trim().toLowerCase();
    if (!this.#languages.includes(code)) {
      throw new Error(`Language must be one of: ${this.#languages.join(', ')}.`);
    }
    return code;
  }

  #enqueue(task) {
    const run = this.#queue.then(task, task);
    this.#queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async #spawn() {
    if (this.#child) {
      return;
    }
    this.#closed = false;
    this.#buffer = Buffer.alloc(0);
    const child = spawn(adapterConfig.cliPath, ['serve'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    this.#child = child;
    child.stdout.on('data', (chunk) => {
      if (this.#child === child) {
        this.#onStdout(chunk);
      }
    });
    child.stderr.on('data', () => undefined);
    child.on('error', (error) => {
      if (this.#child === child) {
        this.#ready = false;
        this.#live = false;
        this.#child = null;
        this.#rejectAll(error instanceof Error ? error : new Error('TinyASR engine failed to start.'));
      }
    });
    child.on('exit', () => {
      if (this.#child === child) {
        this.#ready = false;
        this.#live = false;
        this.#child = null;
        this.#rejectAll(new Error('TinyASR engine process exited.'));
      }
    });
  }

  #onStdout(chunk) {
    this.#buffer = Buffer.concat([this.#buffer, chunk]);
    let index = this.#buffer.indexOf(10);
    while (index !== -1) {
      const line = this.#buffer.subarray(0, index).toString('utf8').trim();
      this.#buffer = this.#buffer.subarray(index + 1);
      if (line) {
        const waiter = this.#pending.shift();
        if (waiter) {
          try {
            waiter.resolve(JSON.parse(line));
          } catch (error) {
            waiter.reject(error);
          }
        }
      }
      index = this.#buffer.indexOf(10);
    }
  }

  #request(payload, samples) {
    if (!this.#child) {
      return Promise.reject(new Error('TinyASR engine is not running.'));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending = this.#pending.filter((item) => item !== waiter);
        reject(new Error(`TinyASR request timed out: ${payload.op}`));
        void this.stop();
      }, adapterConfig.requestTimeoutMs);
      const waiter = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      };
      this.#pending.push(waiter);
      this.#child.stdin.write(`${JSON.stringify(payload)}\n`);
      if (samples) {
        this.#child.stdin.write(float32ToBuffer(samples));
      }
    });
  }

  #rejectAll(error) {
    while (this.#pending.length) {
      this.#pending.shift().reject(error);
    }
  }
}
