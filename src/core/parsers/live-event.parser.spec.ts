import { parseLiveEventText } from './live-event.parser';

describe('live event parser', () => {
  it('reads a ready event', () => {
    expect(parseLiveEventText('{"type":"ready","language":"es"}')).toEqual({
      type: 'ready',
      language: 'es',
    });
  });

  it('rejects malformed JSON', () => {
    expect(() => parseLiveEventText('{')).toThrowError(/malformed event/);
  });

  it('rejects unknown event types', () => {
    expect(() => parseLiveEventText('{"type":"mystery"}')).toThrowError(/unexpected event/);
  });
});
