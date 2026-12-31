# TinyASR Studio

![Angular](https://img.shields.io/badge/Angular-22-%23DD0031.svg?style=for-the-badge&logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![TinyASR](https://img.shields.io/badge/TinyASR-local-1b2421?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-c56a2d?style=for-the-badge)

TinyASR Studio is a local Angular client for [TinyASR](https://github.com/dkaraush/tinyasr), an on-device speech recognition engine. Drop a recording or dictate from the microphone, and the app returns a transcript with word timings. Audio stays on this machine: the browser never loads the native engine, and a loopback adapter talks to `tinyasr-cli`.

## What it does

| Mode | Input | Result |
| --- | --- | --- |
| **File** | WAV, MP3, M4A, OGG, or WebM | Canonical JSON with `text`, `words`, `segments`, `language`, and `duration` |
| **Live** | Microphone PCM at 16 kHz mono | Partial phrases update in place; committed words stay fixed |
| **Language** | Known code, or automatic detection | One recognizer language per session: `en`, `es`, `it`, or `pt` |

The recognizer does not translate and does not separate speakers. Silence returns empty text rather than an error.

## Screenshots

File transcription of the bundled Spanish sample, with word timings and the canonical JSON payload.

![File transcription on desktop](docs/screenshots/studio-file-desktop.png)

Live dictation keeps the engine local and shows committed versus partial text.

![Live dictation on desktop](docs/screenshots/studio-live-desktop.png)

If Live cannot start, a modal names the failure instead of leaving it only in the browser console.

![Live dictation error modal](docs/screenshots/studio-live-error.png)

The same studio stacks for a phone-width viewport.

![Studio layout on mobile](docs/screenshots/studio-mobile.png)

Unknown addresses fall back to a 404 page with a way back to the studio.

![Not found fallback](docs/screenshots/studio-not-found.png)

## Architecture

```text
Browser (Angular)
    │  WAV 16 kHz / WebSocket PCM
    ▼
Loopback adapter  127.0.0.1:8787
    │  tinyasr-cli serve
    ▼
TinyASR model + tinylid
```

```mermaid
flowchart LR
  UI[Angular studio] -->|HTTP /api| Adapter[Loopback adapter]
  UI -->|WS /api/live| Adapter
  Adapter -->|stdin/stdout| CLI[tinyasr-cli serve]
  CLI --> Model[en-es-it-pt.tzf]
  CLI --> LID[tinylid.bin]
```

| Layer | Role |
| --- | --- |
| `src/pages/studio` | File transcription and live dictation UI |
| `src/pages/not-found` | 404 fallback for unknown routes |
| `src/core` | Transcript models, WAV helpers, theme, audio, and alerts services |
| `src/shared` | Presentational alert modal |
| `src/adapters` | Validated HTTP client for the local API |
| `server/` | Loopback adapter bound to `127.0.0.1` |

The adapter exposes:

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Engine readiness |
| `GET` | `/api/languages` | Loaded recognizer languages |
| `POST` | `/api/detect` | Spoken-language detection |
| `POST` | `/api/transcribe` | File to canonical JSON |
| `WS` | `/api/live` | Dictation events |
| `POST` | `/v1/audio/transcriptions` | OpenAI-compatible transcription |

## Requirements

- Node.js 20+ and npm
- A local TinyASR install with:
  - `tinyasr-cli`
  - `models/en-es-it-pt.tzf`
  - `models/tinylid.bin`

Default paths on this workstation:

```text
D:\Recursos\Rust\tinyasr\cli\tinyasr-cli.exe
D:\Recursos\Rust\tinyasr\models\en-es-it-pt.tzf
D:\Recursos\Rust\tinyasr\models\tinylid.bin
```

Override them with `TINYASR_CLI`, `TINYASR_MODEL`, and `TINYASR_LID` if the install lives elsewhere.

## Quick start

```bash
npm install
npm start
```

`npm start` launches the adapter, waits for `/api/health`, then serves the Angular app at [http://127.0.0.1:4200](http://127.0.0.1:4200) and [http://localhost:4200](http://localhost:4200).

Useful scripts:

| Command | Purpose |
| --- | --- |
| `npm start` | Adapter + Angular dev server |
| `npm run adapter` | Adapter only |
| `npm run start:ui` | Angular only, expects the adapter on port 8787 |
| `npm test` | Unit tests for parsers, UI shell, and adapter helpers |
| `npm run build` | Production build in `dist/tinyasrNg` |

Two sample WAVs ship in `public/samples/` so the studio can be tried without a personal recording.

## Design and engineering notes

- Light and dark themes, mobile-first layout, 44 px touch targets, and keyboard focus rings.
- Failures open a shared modal through the core alerts service, including microphone, adapter, and decode errors.
- Unknown routes render a 404 page instead of silently returning to the studio.
- The browser decodes uploads and resamples to 16 kHz mono before upload, so FFmpeg is not required for common formats.
- Live audio is batched into 1-second PCM chunks before it reaches the CLI. The adapter keeps a single engine process and one live session at a time.
- The dev server and adapter stay on loopback hosts, reject unexpected origins, and send `nosniff`, frame, and referrer protections.
- External adapter responses and live events are validated with Zod.
- No telemetry, no cloud speech API, and no runtime AI SDK.

Project guidelines that still apply:

- [Architecture guidelines](docs/files/architecture_guidelines.md)
- [Design guidelines](docs/files/design_guidelines.md)

## License

This project is released under the [MIT License](LICENSE).

TinyASR and its official models are published under Apache License 2.0. Review third-party CLI licenses before redistributing binaries.

## Author

<table>
<tr>
<td align="center">
  <a href="https://github.com/FeithNoir">
    <img src="https://avatars.githubusercontent.com/FeithNoir" width="120px;" style="border-radius:50%;" alt="FeithNoir"/>
    <br />
    <sub><b>FeithNoir</b></sub>
  </a>
  <br />
  Developer
</td>
</tr>
</table>
