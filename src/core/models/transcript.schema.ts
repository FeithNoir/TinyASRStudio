import { z } from 'zod';

export const transcriptWordSchema = z.object({
  text: z.string(),
  start: z.number(),
  end: z.number(),
  join: z.boolean().optional(),
});

export const canonicalTranscriptSchema = z.object({
  language: z.string(),
  duration: z.number(),
  text: z.string(),
  words: z.array(transcriptWordSchema),
  segments: z.array(
    z.object({
      start: z.number(),
      end: z.number(),
      text: z.string(),
    }),
  ),
});

export const languageDetectionSchema = z.object({
  language: z.string(),
  probability: z.number(),
  ranked: z.array(
    z.object({
      lang: z.string(),
      p: z.number(),
    }),
  ),
});

export const engineHealthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  engine: z.enum(['ready', 'unavailable']),
  languages: z.array(z.string()),
});

export const languagesResponseSchema = z.object({
  languages: z.array(z.string()),
});

export const liveEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), language: z.string() }),
  z.object({
    type: z.literal('partial'),
    open: z.array(transcriptWordSchema).optional(),
    tail: z.array(transcriptWordSchema).optional(),
  }),
  z.object({
    type: z.literal('commit'),
    words: z.array(transcriptWordSchema).optional(),
  }),
  z.object({
    type: z.literal('eou'),
    at: z.number().optional(),
    p: z.number().optional(),
  }),
  z.object({ type: z.literal('replace'), text: z.string().optional() }),
  z.object({ type: z.literal('error'), message: z.string().optional() }),
  z.object({ type: z.literal('done'), language: z.string().optional() }),
]);
