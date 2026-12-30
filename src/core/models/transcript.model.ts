export interface TranscriptWord {
  text: string;
  start: number;
  end: number;
  join?: boolean;
}

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface CanonicalTranscript {
  language: string;
  duration: number;
  text: string;
  words: TranscriptWord[];
  segments: TranscriptSegment[];
}

export interface LanguageDetection {
  language: string;
  probability: number;
  ranked: { lang: string; p: number }[];
}

export interface EngineHealth {
  status: 'ok' | 'degraded';
  engine: 'ready' | 'unavailable';
  languages: string[];
}

export type LiveEvent =
  | { type: 'ready'; language: string }
  | { type: 'partial'; open?: TranscriptWord[]; tail?: TranscriptWord[] }
  | { type: 'commit'; words?: TranscriptWord[] }
  | { type: 'eou'; at?: number; p?: number }
  | { type: 'replace'; text?: string }
  | { type: 'error'; message?: string }
  | { type: 'done'; language?: string };

export const MODEL_LANGUAGES = [
  { code: 'auto', label: 'Detect language' },
  { code: 'es', label: 'Spanish' },
  { code: 'en', label: 'English' },
  { code: 'it', label: 'Italian' },
  { code: 'pt', label: 'Portuguese' },
] as const;

export type LanguageChoice = (typeof MODEL_LANGUAGES)[number]['code'];
