# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Angular 22 SPA with a loopback Node adapter. Inferred from the existing Angular scaffold and `docs/files/INTEGRACION_TINYASR.md`: the browser cannot load TinyASR native libraries, so the UI talks HTTP/WebSocket to a local adapter that owns the CLI process.

## Users

Inferred: a developer or operator on this Windows machine who needs to turn speech into text with TinyASR without sending audio to a cloud API. Primary jobs: transcribe a local recording, detect the spoken language, and dictate live from the microphone.

## Product Purpose

TinyASR Studio is a local Angular client for the on-device TinyASR engine. Success means a user can load audio or speak into the microphone and receive canonical transcript JSON (`text`, `words`, `language`, `duration`) while the native engine stays behind a loopback adapter.

## Positioning

The UI never imports TinyASR, never launches the native binary, and never uploads audio off the machine. Language is always resolved to exactly one recognizer code before transcription.

## Operating Context

- Local TinyASR install: `D:\Recursos\Rust\tinyasr\` (`tinyasr-cli`, `en-es-it-pt.tzf`, `tinylid.bin`, sample WAVs).
- Adapter binds to `127.0.0.1`.
- Browser captures or decodes audio, resamples to 16 kHz mono, and sends PCM/WAV to the adapter.
- Supported recognizer languages: English, Spanish, Italian, Portuguese.

## Capabilities and Constraints

Confirmed by the integration brief:

- File transcription and live dictation.
- Language known in advance, or detected once with tinylid, then passed as a single code.
- Canonical output with word timestamps; silence yields empty text, not an error.
- Live events: `partial` replaces the draft, `commit` appends, `eou` closes a turn, `replace` rewrites the session block, `error` surfaces and does not retry blindly.
- TinyASR transcribes; it does not translate or diarize speakers.
- No runtime cloud AI, telemetry, or paid services.

Open / inferred:

- UI language is English.
- Sample WAVs may be bundled for a first-run demo.
- FFmpeg is not required if the browser decodes the file and the adapter receives 16 kHz WAV.

## Brand Commitments

Product name in the repo: TinyASR Studio / tinyasrNg. Author: FeithNoir. No existing logo beyond the request to create an application icon.

## Evidence on Hand

- Integration contract in `docs/files/INTEGRACION_TINYASR.md`.
- Architecture and design guidelines in `docs/files/`.
- Real sample audio: `frase-limpia.wav`, `hola-tinyasr.wav`.
- No testimonials, usage metrics, or public demo URL.

## Product Principles

- Keep the engine local and the UI replaceable.
- Prefer explicit language and reviewable timestamps over guessed output.
- Show engine state, empty audio, and errors without hiding the recovery step.
- Design for a task surface: scan, act, read the transcript.

## Accessibility & Inclusion

Follow WCAG AA contrast, keyboard access, 44px touch targets, visible focus, and `prefers-reduced-motion`. Light and dark themes. No emoji in UI copy.
