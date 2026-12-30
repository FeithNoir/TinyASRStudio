import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  canonicalTranscriptSchema,
  engineHealthSchema,
  languageDetectionSchema,
} from '../core/models/transcript.schema';
import type {
  CanonicalTranscript,
  EngineHealth,
  LanguageDetection,
} from '../core/models/transcript.model';

@Injectable({ providedIn: 'root' })
export class AsrHttpAdapter {
  readonly #http = inject(HttpClient);

  async health(): Promise<EngineHealth> {
    const payload = await firstValueFrom(this.#http.get('/api/health'));
    return engineHealthSchema.parse(payload);
  }

  async detect(wav: ArrayBuffer, candidates = 'es,en,it,pt'): Promise<LanguageDetection> {
    const payload = await firstValueFrom(
      this.#http.post(`/api/detect?lang=${encodeURIComponent(candidates)}`, wav, {
        headers: { 'Content-Type': 'audio/wav' },
      }),
    );
    return languageDetectionSchema.parse(payload);
  }

  async transcribe(wav: ArrayBuffer, language: string): Promise<CanonicalTranscript> {
    const payload = await firstValueFrom(
      this.#http.post(`/api/transcribe?language=${encodeURIComponent(language)}`, wav, {
        headers: { 'Content-Type': 'audio/wav' },
      }),
    );
    return canonicalTranscriptSchema.parse(payload);
  }

  readError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const body = error.error as { error?: string } | string | null;
      if (body && typeof body === 'object' && body.error) {
        return body.error;
      }
      if (typeof body === 'string' && body.trim()) {
        return body;
      }
      if (error.status === 0) {
        return 'The local TinyASR adapter is not reachable. Start it with npm start.';
      }
      return error.message;
    }
    if (error instanceof Error) {
      return error.message;
    }
    return 'Unexpected transcription error.';
  }
}
