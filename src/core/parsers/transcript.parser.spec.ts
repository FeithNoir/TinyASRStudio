import { formatTimestamp, joinWords } from './transcript.parser';

describe('transcript parser', () => {
  it('joins words with spaces and honors join markers', () => {
    expect(
      joinWords([
        { text: 'Hola', start: 0, end: 0.2 },
        { text: ',', start: 0.2, end: 0.2, join: true },
        { text: 'mundo', start: 0.3, end: 0.6 },
      ]),
    ).toBe('Hola, mundo');
  });

  it('keeps paragraph breaks without adding spaces', () => {
    expect(
      joinWords([
        { text: 'Uno.', start: 0, end: 0.4 },
        { text: '\n\n', start: 0.4, end: 0.4 },
        { text: 'Dos.', start: 0.5, end: 0.8 },
      ]),
    ).toBe('Uno.\n\nDos.');
  });

  it('formats timestamps with tabular minutes and seconds', () => {
    expect(formatTimestamp(65.2)).toBe('01:05.20');
  });
});
