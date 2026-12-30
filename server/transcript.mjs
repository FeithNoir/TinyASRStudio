export function joinWords(words) {
  let text = '';
  for (const word of words) {
    const piece = String(word?.text ?? '');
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

export function wordsToSegments(words) {
  const segments = [];
  let current = [];

  const flush = () => {
    if (!current.length) {
      return;
    }
    segments.push({
      start: current[0].start,
      end: current[current.length - 1].end,
      text: joinWords(current),
    });
    current = [];
  };

  for (const word of words) {
    current.push(word);
    if (/[.!?…]["')\]]?$/.test(word.text) || word.text === '\n' || word.text === '\n\n') {
      flush();
    }
  }
  flush();
  return segments;
}

export function toCanonicalTranscript({ language, duration, words }) {
  const safeWords = Array.isArray(words) ? words.map(normalizeWord) : [];
  return {
    language: language || '',
    duration: Number.isFinite(duration) ? roundTime(duration) : 0,
    text: joinWords(safeWords),
    words: safeWords,
    segments: wordsToSegments(safeWords),
  };
}

export function normalizeWord(word) {
  const normalized = {
    text: String(word?.text ?? ''),
    start: roundTime(Number(word?.start ?? 0)),
    end: roundTime(Number(word?.end ?? 0)),
  };
  if (word?.join) {
    normalized.join = true;
  }
  return normalized;
}

export function pickDetectedLanguage(langs, allowed) {
  const allowedSet = new Set(allowed);
  const ranked = Array.isArray(langs) ? langs : [];
  for (const item of ranked) {
    const code = String(item?.lang ?? '');
    if (code && code !== 'other' && allowedSet.has(code)) {
      return { language: code, probability: Number(item?.p ?? 0), ranked };
    }
  }
  return { language: allowed[0] || 'es', probability: 0, ranked };
}

function roundTime(value) {
  return Math.round(value * 1000) / 1000;
}
