# Master Software Architecture Guidelines

**Document Version:** 1.0.0

**Language:** English

**Scope:** Project structure, engineering principles, determinism, state & persistence, performance, security, integrations, and testing (implementation-agnostic, with Angular & React conventions).

## 1. Core Engineering Principles

* **SOLID, DRY, and KISS:** Keep modules small, focused, single-purpose, and easy to reason about. Avoid premature abstractions.
* **Domain Isolation (Framework-Agnostic Core):** Place business logic, parsers, simulation loops, validation, and data models in pure TypeScript modules with zero UI, DOM, database, or cloud SDK dependencies.
* **Ports & Adapters:** Decouple external I/O (storage engines, file readers, metadata APIs, auth providers) behind explicit interfaces so adapters can be swapped without modifying domain logic (e.g., `DataEnginePort`, `SourcePort`, `IndexPort`, `MetadataProvider`).
* **100% Free & Open-Source Stack:** Use only free, permissively licensed libraries (MIT, Apache-2.0, BSD, ISC). Pin versions with a lockfile. Require no paid services, paid add-ons, or mandatory cloud hosting.

## 2. Determinism & Zero Runtime AI

* **No Runtime AI:** Do **not** include Gemini, `@google/genai`, Firebase AI Logic, embeddings, vector databases, or semantic search in application code. Remove unused AI template dependencies and environment variables (`GEMINI_API_KEY`, etc.).
* **Deterministic Execution:** Given the same inputs, configuration, versions, and seed/clock, the application must always produce identical outputs.
* **Seeded Procedural Logic:** For simulations or procedural content, use a stored seeded PRNG (e.g., Mulberry32 / SFC32) and tagged data tables so runs are 100% reproducible.
* **Explicit Uncertainty:** Prefer `unknown` states and user review items over guessed statuses, dates, merges, or matches.

## 3. Standard Folder Structure (`core` / `shared` / `pages`)

Organize code by responsibility rather than file type alone:

```text
src/
├── core/
│   ├── entities/          # Domain entities & pure factory functions
│   ├── models/            # Explicit TypeScript interfaces & Zod schemas
│   ├── ports/             # Provider-independent interfaces (Source, Index, Storage)
│   ├── parsers/           # Deterministic importers / formatters / command runners
│   └── services/          # Orchestration, theme, storage, undo, security, simulation
├── adapters/              # Concrete implementations (IndexedDB, SQLite, local FS, APIs)
├── shared/
│   ├── components/ (ui/)  # Reusable, stateless presentational components
│   ├── styles/            # tokens.css, layout.css, modern-css.css, components.css
│   └── utils/             # Pure helpers (normalizers, sanitizers, key guards, CSV escape)
└── pages/ (views/)        # Route-level feature screens (lazy-loaded)
    └── <feature>/
server/                    # Optional loopback-only proxy or local API/MCP server
```

* **Angular Conventions:** Use **Standalone Components**, **Signals**, `inject()`, and zoneless-ready change detection. Lazy-load routes and heavy engines (e.g., Three.js).
* **React Conventions:** Lazy-load heavy apps/routes with `React.lazy` + `Suspense`, and wrap isolated feature modules in **Error Boundaries** so one crash never blanks the whole shell.

## 4. TypeScript Typing & Contracts

* **Strict Typing:** Enable strict TypeScript checks across the project.
* **Explicit Input/Output Interfaces:** Define dedicated, descriptive input and output interfaces for domain functions and services. Avoid unnecessary generic `<T>` helper bloat.
* **Runtime Schema Validation:** Validate all external inputs (JSON imports, backups, API responses, MCP calls, webhooks) with **Zod** (or JSON Schema).
* **Read-Only Sources:** Keep imported/source records read-only inside the app. Store user edits, overrides, and locks in a separate layer with clear precedence (`User Override > Confirmed External Value > Imported Value`).

## 5. Local-First Persistence & Data Portability

* **Storage Hierarchy:**
  * **IndexedDB** (e.g., via Dexie or native wrapper) for structured local data.
  * **OPFS** for large binary assets (images, wallpapers, source sheets).
  * **SQLite** (e.g., `node:sqlite` + FTS5) when running a local server/CLI.
  * **`localStorage`** only for lightweight preferences; always check write return values and surface save failures clearly.
* **Atomic Transactions & Migrations:** Commit imports, snapshot swaps, and restores atomically. Use versioned schemas and step-by-step migrations. Request `navigator.storage.persist()` after significant imports.
* **Portable Backups:** Support lossless JSON export/import with explicit `format` and `schemaVersion` identifiers, preview before applying, and `Merge` / `Replace` options. Keep an Undo stack for destructive operations (imports, merges, deletes, resets).
* **Idempotent Re-Imports:** Match records by stable IDs so importing the same file twice creates zero duplicates and preserves user-authored data.

## 6. Performance & Concurrency

* **Offload Heavy Work:** Run image/contour extraction and large-file parsing inside **Web Workers**. Run heavy 3D rendering (Three.js) outside framework change detection and always call `dispose()` on geometries/textures when unmounting.
* **Media Optimization:** Resize/compress user-uploaded images (e.g., max `1600px`, WebP) before persisting to avoid quota exhaustion. Display remote images with lazy loading and `referrerPolicy="no-referrer"`.
* **Rate Limiting & Retries:** Use per-provider request queues (coordinated with the **Web Locks API** across tabs when applicable), bounded concurrency, and exponential backoff + jitter on `429`/retryable `403`/`5xx` responses—honoring `Retry-After`.
* **Scalable Lists & Grids:** Use pagination or virtual scrolling for large collections (`1,000+` items) and preserve component state when hiding/minimizing panels instead of unmounting them abruptly.

## 7. Security & Privacy Baseline

* **No Dynamic Code Execution:** Never use `eval()`, `Function()`, or unsanitized dynamic expressions in formula parsers, command consoles, or rule engines.
* **Sanitization:** Sanitize all rendered HTML/Markdown using **DOMPurify**; disable raw HTML and script injection. Allow only validated `http(s)` URLs for external links.
* **File & JSON Hardening:**
  * Validate image uploads by **magic bytes** (`PNG`, `JPEG`, `WebP`), enforce file-size caps, and reject SVG uploads.
  * Reject dangerous object keys (`__proto__`, `constructor`, `prototype`) during JSON import.
  * Escape spreadsheet CSV export cells starting with `=`, `+`, `-`, or `@` to prevent formula injection.
* **Local Server & Auth Security:**
  * Bind local APIs/proxies to `127.0.0.1` only. Validate `Host` and `Origin` headers and apply CSRF protection for state-changing requests.
  * Keep OAuth refresh tokens and API secrets strictly on the server (OS keychain or encrypted file)—never in frontend bundles, `localStorage`, URLs, logs, exports, or Git.
  * Enforce read-only source access via endpoint allowlists.
* **Privacy & Telemetry:** Zero telemetry, analytics, or remote error reporting. Keep mature/private/restricted content filtered consistently across UI, search, exports, and integrations.

## 8. Optional Integrations (Disabled by Default)

* **MCP Server:** Read-only by default (`stdio` primary, optional loopback HTTP with Bearer token). Validate all tool inputs with Zod, enforce pagination caps, never leak upstream provider tokens, and return structured JSON errors (never HTML error pages).
* **Webhooks / Automation (e.g., n8n):** Use a transactional outbox with **HMAC-SHA256** signatures (`Timestamp`, `Signature`, `Event-Id`), replay protection, exponential retries, and idempotency keys. Failing integrations must never block or roll back core app operations.

## 9. Testing & Release Hygiene

* **Unit & Determinism Tests (Vitest):** Verify parsers, normalizers, safe formula/command engines, storage adapters, and deterministic replay across shuffled input orders.
* **Integration & E2E Tests (Playwright + `axe-core`):** Verify core flows, offline resilience, backup/restore round-trips, read-only adapter call assertions, and accessibility at `390px` and `1440px`.
* **No-AI Audit:** Before release, confirm `package.json`, environment files, and runtime network requests contain zero AI SDKs or unintended external calls.
* **Documentation & Hygiene:** Maintain a root `README.md` (overview, real screenshots, live demo URL, stack, setup commands, and shortcuts), self-host fonts/icons, and exclude unused template assets from `public/`/`dist/`.