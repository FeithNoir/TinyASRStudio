import { liveEventSchema } from '../models/transcript.schema';
import type { LiveEvent } from '../models/transcript.model';

export function parseLiveEvent(payload: unknown): LiveEvent {
  return liveEventSchema.parse(payload);
}

export function parseLiveEventText(raw: string): LiveEvent {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new Error('The live dictation service sent a malformed event.');
  }
  try {
    return parseLiveEvent(payload);
  } catch {
    throw new Error('The live dictation service sent an unexpected event.');
  }
}
