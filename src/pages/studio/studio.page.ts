import { JsonPipe, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { AsrHttpAdapter } from '../../adapters/asr-http.adapter';
import { AudioDecodeService } from '../../core/services/audio-decode.service';
import { AlertsService } from '../../core/services/alerts.service';
import { LiveDictationService } from '../../core/services/live-dictation.service';
import { MODEL_LANGUAGES, type CanonicalTranscript, type LanguageChoice } from '../../core/models/transcript.model';
import { formatDuration, formatTimestamp } from '../../core/parsers/transcript.parser';
import { downsamplePeaks } from '../../core/parsers/wav.parser';

type StudioMode = 'file' | 'live';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

@Component({
  selector: 'app-studio-page',
  imports: [JsonPipe],
  templateUrl: './studio.page.html',
  styleUrl: './studio.page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StudioPage {
  readonly #platformId = inject(PLATFORM_ID);
  readonly #asr = inject(AsrHttpAdapter);
  readonly #audio = inject(AudioDecodeService);
  readonly #alerts = inject(AlertsService);
  readonly live = inject(LiveDictationService);

  readonly languages = MODEL_LANGUAGES;
  readonly mode = signal<StudioMode>('file');
  readonly language = signal<LanguageChoice>('auto');
  readonly engineState = signal<'checking' | 'ready' | 'unavailable'>('checking');
  readonly busy = signal(false);
  readonly dragActive = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly fileName = signal('');
  readonly clipDuration = signal(0);
  readonly peaks = signal<number[]>([]);
  readonly transcript = signal<CanonicalTranscript | null>(null);
  readonly detectionNote = signal('');

  readonly waveCanvas = viewChild<ElementRef<HTMLCanvasElement>>('waveCanvas');

  readonly liveText = computed(() => this.live.committedText());
  readonly livePartial = computed(() => this.live.partialText());
  readonly clipReady = signal(false);
  readonly canTranscribe = computed(
    () => this.clipReady() && !this.busy() && this.engineState() === 'ready',
  );

  #clip: { wav: ArrayBuffer; samples: Float32Array; duration: number } | null = null;
  #shownLiveError = '';

  constructor() {
    if (isPlatformBrowser(this.#platformId)) {
      void this.refreshHealth();
    }
    effect(() => {
      const message = this.live.error();
      if (message && message !== this.#shownLiveError) {
        this.#shownLiveError = message;
        this.error.set(message);
        void this.#alerts.error(message, 'Live dictation failed');
      }
      if (!message) {
        this.#shownLiveError = '';
      }
    });
  }

  formatDuration = formatDuration;
  formatTimestamp = formatTimestamp;

  async refreshHealth(): Promise<void> {
    try {
      const health = await this.#asr.health();
      this.engineState.set(health.engine === 'ready' ? 'ready' : 'unavailable');
      if (health.engine !== 'ready') {
        await this.#fail('TinyASR engine is unavailable. Check the local CLI and model paths.');
      }
    } catch (error) {
      this.engineState.set('unavailable');
      await this.#fail(this.#asr.readError(error));
    }
  }

  async setMode(mode: StudioMode): Promise<void> {
    if (mode === this.mode()) {
      return;
    }
    if (this.live.recording() || this.live.starting()) {
      const confirmed = await this.#alerts.confirm({
        title: 'Stop live dictation',
        message: 'Switching modes stops the microphone and keeps the committed transcript.',
        confirmLabel: 'Stop and switch',
        cancelLabel: 'Keep dictating',
      });
      if (!confirmed) {
        return;
      }
      await this.live.stop();
    }
    this.mode.set(mode);
    this.error.set('');
    this.notice.set('');
  }

  onLanguageChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as LanguageChoice;
    this.language.set(value);
  }

  onFileInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      void this.loadFile(file);
    }
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(true);
  }

  onDragLeave(): void {
    this.dragActive.set(false);
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) {
      void this.loadFile(file);
    }
  }

  async loadSample(name: 'frase-limpia.wav' | 'hola-tinyasr.wav'): Promise<void> {
    try {
      const response = await fetch(`/samples/${name}`);
      if (!response.ok) {
        throw new Error('The sample recording could not be loaded.');
      }
      const blob = await response.blob();
      await this.loadFile(new File([blob], name, { type: 'audio/wav' }));
    } catch (error) {
      await this.#fail(error instanceof Error ? error.message : 'The sample recording could not be loaded.');
    }
  }

  async loadFile(file: File): Promise<void> {
    this.error.set('');
    this.notice.set('');
    if (file.size > MAX_UPLOAD_BYTES) {
      await this.#fail('This file is larger than 25 MB. Choose a shorter recording.');
      return;
    }
    this.busy.set(true);
    try {
      this.#clip = await this.#audio.decodeFile(file);
      if (this.#clip.duration > 15 * 60) {
        throw new Error('Audio duration exceeds the 15 minute limit.');
      }
      this.clipReady.set(true);
      this.fileName.set(file.name);
      this.clipDuration.set(this.#clip.duration);
      this.peaks.set(downsamplePeaks(this.#clip.samples, 96));
      this.transcript.set(null);
      this.detectionNote.set('');
      requestAnimationFrame(() => this.drawWaveform());
    } catch (error) {
      this.#clip = null;
      this.clipReady.set(false);
      const message =
        error instanceof Error && error.message.includes('15 minute')
          ? error.message
          : 'This file could not be decoded. Use WAV, MP3, M4A, OGG, or WebM audio.';
      await this.#fail(message);
    } finally {
      this.busy.set(false);
    }
  }

  async transcribe(): Promise<void> {
    if (!this.#clip) {
      await this.#fail('Choose an audio file first.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    this.notice.set('Transcribing on this machine…');
    try {
      if (this.language() === 'auto') {
        const detected = await this.#asr.detect(this.#clip.wav);
        this.detectionNote.set(
          `Detected ${detected.language} (${Math.round(detected.probability * 100)}%).`,
        );
      } else {
        this.detectionNote.set('');
      }
      const result = await this.#asr.transcribe(this.#clip.wav, this.language());
      this.transcript.set(result);
      this.notice.set(result.text ? 'Transcript ready.' : 'No speech was detected in this audio.');
    } catch (error) {
      await this.#fail(this.#asr.readError(error));
      this.notice.set('');
    } finally {
      this.busy.set(false);
    }
  }

  async toggleLive(): Promise<void> {
    this.error.set('');
    try {
      if (this.live.recording() || this.live.starting()) {
        await this.live.stop();
        this.notice.set('Dictation stopped.');
      } else {
        this.notice.set(
          this.language() === 'auto'
            ? 'Starting the microphone and detecting language…'
            : 'Starting the microphone…',
        );
        await this.live.start(this.language());
        this.notice.set('Listening. Partial words stay muted until they commit.');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Microphone access failed.';
      await this.#fail(message, 'Live dictation failed');
    }
  }

  async copyText(): Promise<void> {
    const text = this.mode() === 'live' ? `${this.liveText()} ${this.livePartial()}`.trim() : this.transcript()?.text;
    if (!text) {
      await this.#alerts.info('There is no transcript text to copy yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      this.notice.set('Transcript copied.');
    } catch {
      await this.#fail('The browser blocked clipboard access. Copy the transcript manually.');
    }
  }

  downloadJson(): void {
    const payload =
      this.mode() === 'live'
        ? {
            language: this.live.language(),
            text: `${this.liveText()} ${this.livePartial()}`.trim(),
            words: this.live.committed(),
          }
        : this.transcript();
    if (!payload) {
      void this.#alerts.info('Transcribe a file or dictate first, then download the JSON.');
      return;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'transcript.json';
    link.rel = 'noopener';
    link.click();
    URL.revokeObjectURL(url);
  }

  drawWaveform(): void {
    const canvas = this.waveCanvas()?.nativeElement;
    if (!canvas) {
      return;
    }
    const peaks = this.peaks();
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 320;
    const height = canvas.clientHeight || 88;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.scale(ratio, ratio);
    ctx.clearRect(0, 0, width, height);
    const styles = getComputedStyle(document.documentElement);
    ctx.fillStyle = styles.getPropertyValue('--accent').trim() || '#b85a24';
    const gap = 2;
    const barWidth = Math.max(2, (width - gap * peaks.length) / Math.max(peaks.length, 1));
    peaks.forEach((peak, index) => {
      const barHeight = Math.max(3, peak * (height - 12));
      const x = index * (barWidth + gap);
      const y = (height - barHeight) / 2;
      ctx.fillRect(x, y, barWidth, barHeight);
    });
  }

  async #fail(message: string, title = 'Something went wrong'): Promise<void> {
    this.error.set(message);
    await this.#alerts.error(message, title);
  }
}
