import test from 'node:test';
import assert from 'node:assert/strict';
import { joinWords, pickDetectedLanguage, toCanonicalTranscript } from './transcript.mjs';
import { decodeWav, isWavBuffer } from './wav.mjs';
import { readFileSync } from 'node:fs';

test('joinWords honors join markers', () => {
  assert.equal(
    joinWords([
      { text: 'Hola', start: 0, end: 0.2 },
      { text: ',', start: 0.2, end: 0.2, join: true },
      { text: 'mundo', start: 0.3, end: 0.5 },
    ]),
    'Hola, mundo',
  );
});

test('pickDetectedLanguage skips other', () => {
  const picked = pickDetectedLanguage(
    [
      { lang: 'other', p: 0.6 },
      { lang: 'es', p: 0.3 },
    ],
    ['en', 'es', 'it', 'pt'],
  );
  assert.equal(picked.language, 'es');
});

test('canonical transcript includes text and segments', () => {
  const result = toCanonicalTranscript({
    language: 'es',
    duration: 1.2,
    words: [
      { text: 'Buenos', start: 0.1, end: 0.4 },
      { text: 'días.', start: 0.4, end: 0.8 },
    ],
  });
  assert.equal(result.text, 'Buenos días.');
  assert.equal(result.segments.length, 1);
});

test('sample wav decodes to 16 kHz mono', () => {
  const buffer = readFileSync(new URL('../public/samples/frase-limpia.wav', import.meta.url));
  assert.equal(isWavBuffer(buffer), true);
  const decoded = decodeWav(buffer);
  assert.equal(decoded.sampleRate, 16000);
  assert.ok(decoded.duration > 8);
});
