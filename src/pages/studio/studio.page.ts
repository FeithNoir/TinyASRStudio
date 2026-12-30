import { JsonPipe, isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { AsrHttpAdapter } from '../../adapters/asr-http.adapter';
import { AudioDecodeService } from '../../core/services/audio-decode.service';
import { LiveDictationService } from '../../core/services/live-dictation.service';
import { MODEL_LANGUAGES, type CanonicalTranscript, type LanguageChoice } from '../../core/models/transcript.model';
import { formatDuration, formatTimestamp } from '../../core/parsers/transcript.parser';
import { downsamplePeaks } from '../../core/parsers/wav.parser';

type StudioMode = 'file' | 'live';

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

  constructor() {
    if (isPlatformBrowser(this.#platformId)) {
      void this.refreshHealth();
    }
  }

  formatDuration = formatDuration;
  formatTimestamp = formatTimestamp;

  async refreshHealth(): Promise<void> {
    try {
      const health = await this.#asr.health();
      this.engineState.set(health.engine === 'ready' ? 'ready' : 'unavailable');
      if (health.engine !== 'ready') {
        this.error.set('TinyASR engine is unavailable. Check the local CLI and model paths.');
      }
    } catch (error) {
      this.engineState.set('unavailable');
      this.error.set(this.#asr.readError(error));
    }
  }

  setMode(mode: StudioMode): void {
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
    const response = await fetch(`/samples/${name}`);
    const blob = await response.blob();
    await this.loadFile(new File([blob], name, { type: 'audio/wav' }));
  }

  async loadFile(file: File): Promise<void> {
    this.error.set('');
    this.notice.set('');
    this.busy.set(true);
    try {
      this.#clip = await this.#audio.decodeFile(file);
      this.clipReady.set(true);
      this.fileName.set(file.name);
      this.clipDuration.set(this.#clip.duration);
      this.peaks.set(downsamplePeaks(this.#clip.samples, 96));
      this.transcript.set(null);
      this.detectionNote.set('');
      requestAnimationFrame(() => this.drawWaveform());
    } catch {
      this.#clip = null;
      this.clipReady.set(false);
      this.error.set('This file could not be decoded. Use WAV, MP3, M4A, OGG, or WebM audio.');
    } finally {
      this.busy.set(false);
    }
  }

  async transcribe(): Promise<void> {
    if (!this.#clip) {
      this.error.set('Choose an audio file first.');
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
      this.error.set(this.#asr.readError(error));
      this.notice.set('');
    } finally {
      this.busy.set(false);
    }
  }

  async toggleLive(): Promise<void> {
    this.error.set('');
    try {
      if (this.live.recording()) {
        await this.live.stop();
        this.notice.set('Dictation stopped.');
      } else {
        await this.live.start(this.language());
        this.notice.set('Listening. Partial words stay muted until they commit.');
      }
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Microphone access failed.');
    }
  }

  async copyText(): Promise<void> {
    const text = this.mode() === 'live' ? `${this.liveText()} ${this.livePartial()}`.trim() : this.transcript()?.text;
    if (!text) {
      return;
    }
    await navigator.clipboard.writeText(text);
    this.notice.set('Transcript copied.');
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
      return;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'transcript.json';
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
}
