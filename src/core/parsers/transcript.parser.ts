import type { TranscriptWord } from '../models/transcript.model';

export function joinWords(words: readonly TranscriptWord[]): string {
  let text = '';
  for (const word of words) {
    const piece = word.text ?? '';
    if (!piece) {
      continue;
    }
    if (!text) {
      text = piece;
      continue;
    }
    if (word.join || piece === '\n' || piece === '\n\n' || text.endsWith('\n')) {
      text += piece;
      continue;
    }
    text += ` ${piece}`;
  }
  return text.trim();
}

export function formatTimestamp(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${String(minutes).padStart(2, '0')}:${rest.toFixed(2).padStart(5, '0')}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '0.00 s';
  }
  return `${seconds.toFixed(2)} s`;
}
