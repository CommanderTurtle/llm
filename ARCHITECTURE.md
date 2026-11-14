# Architecture

This is llm's browser-local edition. Its workspace and tool contracts remain compatible; local model loading and direct CORS reading replace only their transport boundaries.

`mllm` is a static ES-module application. Its trusted core is the browser page itself. JS/WASM runtimes are bundled; model weights load on explicit request from a same-origin mirror, browser cache or pinned model host.

## System shape

```text
local files ──> attachment preparation ──> session attachment store
                    │                          │
                    ├─ image: exact data URL ──┤
                    ├─ document: AnyDoc WASM ──┤
                    └─ ZIP: JSZip/combined.md ─┘
                                               │
IndexedDB <── versioned workspace <── UI ──> feature-gated projection
                    │                          │
          exact originals/revisions            v
                    │              browser-local model worker
                    └─ compaction/resources ────┤
                                               │
                                  assistant function-tool requests
                                               │
                         approval + bounded browser tool dispatcher
                    │           │              │                │
              context/docs   Tesseract   Firecrawl /v2    MCP HTTP server(s)
```

Model downloads, direct CORS reading and configured integrations cross the page boundary. AnyDoc, ZIP processing, Markdown rendering, state normalization, and OCR execute in the browser.

## Persistent data model

The root object is `workspace-v2`:

```text
workspace
├── activeSessionId
├── sessions[]
│   ├── id, title, titleLocked
│   ├── endpoint, model, systemPrompt, parameters
│   ├── messages[]
│   ├── attachments[]
│   ├── todos[], documents[], resources[]
│   ├── compactions[], activeCompactionId
│   ├── undo[]
│   ├── pendingAttachmentIds[]
│   └── draft, createdAt, updatedAt
└── integrations
    ├── approval, maxToolRounds
    ├── features{}
    ├── derived localTools{}
    ├── ocr
    ├── firecrawl
    ├── rawWeb
    └── mcpServers[]
```

`src/workspace.js` is the only constructor/normalizer for this shape. It rejects unknown workspace schemas, future versions, empty session lists, and more than 1,000 sessions. Every imported session is reconstructed rather than trusted as a live object. Attachment references that do not resolve inside their session are removed. A `workspace-v1` import migrates to v2 with every new feature disabled.

The persisted feature matrix is wholly opt-in. Its default is eighteen `false` values. Derived local-tool flags are rebuilt from it rather than trusted from imported JSON. Write tools imply read tools because their optimistic-concurrency contract requires a current read receipt. Feature rows support pointer painting and grouped Shift-click without changing their ordinary keyboard checkbox behavior.

The IndexedDB database `mllm-shel-harness`, object store `state`, key `workspace` contains one normalized snapshot, isolated from llm on the same origin. `src/storage.js` serializes debounced writes so an older asynchronous transaction cannot overwrite a later one. The `pagehide` handler flushes the latest queued snapshot. A persisted response with state `streaming` is recovered as `stopped`/`interrupted`.

The downloaded workspace document and IndexedDB snapshot use the same schema. A single `conversation-v2`, legacy `conversation-v1`, or plain OpenAI-style text-message array imports as a newly isolated session rather than replacing the workspace.

## Message invariants

`src/transcript.js` owns message construction and projection.

- Roles are limited to `system`, `developer`, `user`, `assistant`, and `tool`.
- Message ids are stable across persistence and export.
- Tool calls use OpenAI's function-call shape and tool results carry the matching `tool_call_id`.
- Deleting one side of a tool exchange repairs the other side before a later request.
- Edits update the stored message itself. There is no hidden immutable transcript sent to the model.
- Empty transport-error placeholders are not projected into a later request.
- An assistant tool-call message is immediately followed by the corresponding visible tool results before continuation.

Images linked to a user message retain llm's multipart representation in the workspace. The local adapter removes pixel payloads from the model projection while preserving attachment ids for OCR and explicitly stating that pixel understanding is unavailable. Non-image attachments become named, MIME-typed text delimiters.

## Model transport

`src/local-model.js` accepts only `browser:wasm` and adapts worker events to llm's completion accumulator. The application no longer imports the inherited OpenAI transport. No model discovery or chat HTTP request occurs.

`local-model-catalog.js` pins approved selections and every weight/config URL, byte count and SHA-256. `local-model-assets.js` checks the dedicated model cache, optional same-origin mirror, then the pinned host. Optional library probes cannot fetch arbitrary files or silently change precision. Runtimes are same-origin bundled assets.

`local-model-worker.js` hosts Cactus Needle and/or Transformers.js Bonsai. Cactus's structured calls and Bonsai's streamed tool JSON are validated against enabled JSON schemas before returning them to the approval loop. The paired mode asks Needle first; absent a call, Bonsai renders the ordinary reply. Needle's conversation key includes session, system and exact tool definitions; edited histories, switched sessions or Bonsai prose rebuild its context. Bonsai uses a fresh per-call KV cache and the publisher's unchanged q1 graph with WASM execution. Failed native evaluation releases the worker.

The worker queue serializes requests, sharing one set of model weights with same-origin ephemeral editors. Each request carries a full isolated message projection and session id. Closing an editor or deleting a chat clears its retained Needle conversation; failed turns reset native history too. A queued cancellation removes only that item. Active cancellation, Unload or page close terminates the worker and rejects all its pending requests, releasing synchronous Cactus evaluation as well as ONNX memory. Completed downloads remain cached for a subsequent explicit Load.

By default, the request contract is unchanged: one foreground AbortController blocks session switching, creation, deletion, and import until it finishes or is stopped. With Parallel chats enabled, a request map gives each generating session its own AbortController and updates that session object directly even while another chat is visible. A generating session cannot be deleted, and Parallel chats cannot be disabled while a background request exists. Import remains blocked until every request stops.

There is no generation timeout. Interrupted-response recovery only inspects terminal evidence already supplied by the endpoint: `[DONE]`, a finish reason, empty output, and `finish_reason: length`. When enabled, suspicious completion is stored as `interrupted`, partial text is retained, and **Continue** adds a transient continuation instruction without adding that instruction to persistent history. Assistant reasoning is replayed only where it is needed for an opted-in tool-call continuation. With recovery disabled, completion classification matches the baseline behavior.

`max_tokens` remains 8192 by default. Model-default output allowance represents Auto as `null`; the local adapter uses 1024. Bonsai caps output to remaining context and rejects an oversized prompt explicitly. Context defaults to 8192 and is configurable from 256 to the export's 32768-token ceiling. Token counts include tool schemas. Seed and sampling apply to Bonsai; native reasoning controls are shown disabled rather than ignored silently.

Autocontinue independently enables interruption detection and reuses the manual Continue branch and AbortController. The transient instruction never enters stored history. It allows at most three automatic continuations, stops repeated empty/identical chunks, and never automatically continues refusals, pending tool calls, user cancellation, or transport errors. It appends to the interrupted assistant entry where the manual path permits it.

### Code diagnostics and repair

Rendered blocks retain their fence ids and asynchronous diagnostic reports. Standard diagnostics remain unchanged; optional Advanced linting loads same-origin Tree-sitter WASM grammars in a serial worker. It limits blocks to 256,000 characters, caps diagnostics at 40 and cached results at 64, and terminates stalled workers after 15 seconds. Grammar failure falls back to standard checks and displays the limitation. No snippet is executed.

**Lint** waits for the displayed reports, then makes an isolated completion containing only selected code blocks and diagnostics, with no tool definitions or conversation history. Mermaid diagnostics come only from actual rendering failures, not inferred patterns. A complete JSON repair response must match each requested fence exactly once, then pass available local checks. Only those source spans are replaced; stale edits and failures keep the original. The prior message content is retained for Undo lint. Advanced snippet actions share this path, but remain model-assisted edits rather than project-aware semantic refactoring.

## Tool loop

For each assistant pass, `src/tools.js` constructs the currently enabled OpenAI functions. Tool definitions are not cached into model history. If the model returns tool calls:

1. Enforce the configured round bound.
2. Ask for approval unless automatic mode was explicitly selected.
3. Dispatch each call to browser workspace tools, OCR, selected web reader, or its namespaced MCP connection.
4. Append the request and each result/error to the visible transcript.
5. Project that transcript into a new model completion.

Denied and failed calls still receive a matching tool-result message containing the error. This preserves the OpenAI tool-message ordering contract and lets the model respond to the failure. Reaching the bound creates matching unexecuted-call errors and stops instead of silently dropping requested calls.

Tool calls execute serially. This produces deterministic transcript order and avoids racing user approval dialogs or multiple side-effecting MCP operations.

`src/raw-web.js` retains Firecrawl's `web_search`/`web_scrape` argument and text-result contract. Its catalog is advisory rather than an allowlist. Direct requests use CORS, omit credentials/referrers, enforce a 30-second timeout and bound decoded text to 8 MB. HTML is parsed in an inert template. Failed, blank or binary responses ask for the exact user-supplied file/section instead of becoming fabricated evidence. Search names its limited index explicitly. Firecrawl and this reader are mutually exclusive, with all choices persisted in workspace state.

### Browser-local context and documents

Feature-gated local tools add no network service. `context_read` exposes a timeline, an exact original message, separately stored reasoning, a compaction record, or one numbered resource section. Long Firecrawl output is normalized once, preserved exactly after that normalization, and divided at readable boundaries; concatenating its sections reproduces the stored resource byte-for-byte. Derived section metadata contains at most two `code`, `table`, or `html_gibberish` tags and source-bound image URLs. Reading one section records a capability receipt that exposes `resource_search` only for that resource; the in-memory inverted word index returns section anchors and excerpts without rewriting the stored content.

`view_image` is independently feature-gated and appears only after a stored Firecrawl resource exposes at least one exact image URL. Enabling the feature also hydrates image-bearing resources from existing Firecrawl result turns that predate the checkbox. The section may be supplied or resolved from that URL. The approval dialog validates the tuple before showing its source page, subsection metadata, and excerpt. An accepted result gets an ephemeral load receipt so the image appears immediately; persisted history requires a fresh click after reload and therefore does not make an unsolicited image request.

`read_document` and `instructions_read` return revision metadata, stable FNV-derived line hashes, and diagnostics. A successful read records an in-memory receipt for that session and revision. For a full replacement, `put_document` and `instructions_put` can consume the same assistant turn's ordinary text before a required standalone final `DONE` line via `from_response=true`; the large document is not duplicated inside JSON tool arguments. Existing documents still require their current read receipt. Small edits retain stable hashline ranges. Stale revisions and ambiguous or overlapping ranges fail, and every accepted change appends an immutable content snapshot. The UI can compare adjacent revisions as context, removed, and added lines.

The lightweight browser linter validates JSON, balances common code delimiters while respecting strings/comments, and checks Markdown fences plus supported fenced languages. It is deliberately a local diagnostic layer, not a replacement for a language compiler or LSP.

TODO entries are session-local structured records with stable ids, checked state, and timestamps. The visible checklist and model tool operate on the same records.

### Composable context controls

Compaction changes only API projection:

- **Soft** identifies fresh Firecrawl search/scrape turns or completed context-read request/result pairs, then projects a lossless index with exact ids.
- **Normal** lets the user select completed entries, expands tool-call/result groups, and runs a separate stateless model call with an editable summarizer prompt.
- **soft compact selected** expands tool groups but makes no model call; a deterministic envelope points to retained originals. It does not replace either global Soft action.

Timeline deletion is a separate operation: checkbox selection expands complete tool exchanges, optional Undo records original noncontiguous positions and attachments, and affected compaction records are removed so their summaries cannot retain deleted content. Undo restores message ordering, not removed summaries.

Each new group excludes already compacted entries and composes with every earlier active group. Their envelopes are concatenated into one projected system turn and include the summary, deterministic searchable values, and ids/order of every collapsed original. Originals, reasoning, attachments, and resources remain in the session. UI originals and their synthetic summary share a stable color; one group or all groups can be restored, then reapplied together. The context meter uses projected estimates while any compaction is active rather than an old server usage count.

Each Soft action has a persisted, per-session Auto choice. The first thrown token/context-capacity error in one generation may apply the selected fresh Soft groups and re-enter the existing Continue path once. Other failures, a second capacity error, and a capacity error with nothing new to compact remain terminal for that run.

## OCR

`src/ocr.js` lazily loads the bundled Tesseract browser bundle, worker, best available SIMD/LSTM core, and `eng.traineddata.gz`. One worker is reused for later calls and can be terminated explicitly. The tool accepts only an image attachment that already belongs to the session; it cannot read arbitrary filesystem paths.

## Document and archive conversion

`src/anydoc.js` initializes the bundled AnyDoc WASM module once. Format detection uses the filename first and file bytes second; `toMarkdownBytes` performs the conversion.

`src/archive.js` treats ZIPs as synthetic source trees:

- Normalize separators, drive prefixes, control characters, `.` and `..` components.
- Sort paths before reading and rendering.
- Omit known binary extensions and content that looks binary.
- Decode UTF-8 and BOM-marked UTF-16 text.
- Fence each included file with a delimiter longer than any backtick run inside it.
- Emit an explicit `(omitted — reason, size)` body for every omitted file.
- Enforce entry, file, expanded-byte, and combined-text bounds.

The result is deterministic for the same logical archive regardless of ZIP member order.

## Firecrawl

`src/firecrawl.js` preserves a configured service path, adds `/v2` once, and calls only `/search` or `/scrape`. Search requests web sources plus main-content Markdown; scrape requests main-content Markdown. Error responses retain a bounded diagnostic body for the UI without writing it into another service.

This is a direct browser integration. It does not use the Firecrawl CLI and does not modify the Firecrawl service. Any multilingual behavior installed into that service's `/v2` endpoints remains a server-side concern and can be reached through the same adapter when its API contract exposes it.

## MCP HTTP

`src/mcp.js` supports two transports over direct browser `fetch`:

- Current stateless MCP: `server/discover`, current metadata, then `tools/list`/`tools/call`.
- Initialize/session era: negotiate `initialize`, send `notifications/initialized`, retain `Mcp-Session-Id`, and use the negotiated protocol header.

Responses may be JSON or SSE. Current discovery is optional, so a failed `server/discover` is followed by a current-version `tools/list` probe before initialize-era fallback. Tool listing rejects repeated cursors, applies page/tool bounds, and excludes invalid `x-mcp-header` schemas. `tools/call` mirrors valid schema-designated primitive arguments into encoded `Mcp-Param-*` headers, and non-ASCII `Mcp-Name` values use the specification's Base64 sentinel form. MCP-native names are mapped to stable OpenAI-safe names using a sanitized server/tool prefix plus an FNV-1a-derived suffix. Dispatch reverses that mapping against the live connection; a model cannot invent a callable endpoint merely by guessing a name.

Connection objects and session ids are runtime-only. Persisted MCP records contain configuration and discovered schemas for display, but restore/import does not reconnect. A manual **Connect** creates a fresh transport instance.

## Rendering boundary

The baseline path in `src/markdown.js` creates DOM nodes directly and assigns model text through `textContent`. It supports the original bounded Markdown subset and permits only HTTP(S), `mailto:`, and validated local section-fragment links; HTTP(S) links open with `noopener noreferrer`. Resource-search fragments open their target disclosure and jump without smooth-scroll behavior. Code copy uses the Clipboard API with a textarea fallback.

Rich Markdown is a separate opt-in path. Highlight.js, Mermaid, and Temml are bundled and imported lazily. Highlight and math output is generated by those local renderers; Mermaid diagrams are produced in an isolated render host after a message stops streaming. Task lists and diagnostics remain ordinary DOM. Disabling Rich Markdown returns immediately to the baseline parser.

The whole-chat download, copy, and share paths derive from the same complete Markdown projection. It always includes every native turn even when API context is compacted, plus reasoning/tool disclosures, compaction records, and exact attachment links/content. Share lazily imports the bundled ln.kr/ha.nr codec: small Markdown uses its V1 text encoder and larger Markdown uses its deflate-backed V4 encoder, then opens the canonical `https://a.shel.sh/#m:` URL. No remote compression request is made.

Streaming output coalesces browser paints and mutates only stable content/reasoning/tool nodes inside the active assistant article rather than reconstructing the card, transcript, or session list per token. Expensive rich highlighting waits until the message is terminal. Context totals are cached per session; while the terminal assistant turn grows, the meter measures only appended text instead of serializing the full projected history twice per second. Closed context-read and indexed-resource disclosures render their Markdown on first open. Stable streaming scroll retains the reasoning disclosure and its independent scroll position in place, and follows output only while the reader is near the bottom. With the box clear, the original forced-follow behavior remains.

Vision resize recovery catches only recognizable image-dimension `ValueError`s before substantive output exists. All referenced image projections are proportionally reduced by exactly 128 pixels on the longest side using canvas, then the same request is retried. Each retry derives from the previous projection. Stored attachment bytes and exports are never modified.

User messages are rendered as pre-wrapped text. Tool outputs and assistant messages use the same Markdown renderer. Reasoning and tool payloads live in native `<details>` elements. Advanced turn controls edit reasoning independently and edit or remove one tool request with its matching result without deleting the assistant text. Timeline + search presents role/state/compaction-colored jump nodes and uses fuzzy token matching unless the entire query is quoted for an exact phrase.

## Static-host constraints

The model and tool servers—not the page—must supply compatible CORS and Private Network Access responses. An HTTPS deployment calling plain HTTP on another LAN host may be blocked as mixed content. The harness cannot and should not bypass those browser controls.

The site must serve `.wasm` as `application/wasm`, `.js` as JavaScript, and `.gz` as a retrievable binary. The included development and fixture servers provide those MIME mappings.

## Module ownership

| Module | Owns | Does not own |
| --- | --- | --- |
| `app.js` | DOM coordination and request lifecycle | Transport parsing or file conversion |
| `workspace.js` | Multi-session state normalization | IndexedDB I/O |
| `storage.js` | IndexedDB transactions and write ordering | Schema interpretation |
| `transcript.js` | Message schemas and API/export projections | Network calls |
| `openai.js` | `/v1` transport and completion aggregation | UI state |
| `context.js` | Token estimates, resources, compaction envelopes, timelines | Persistent storage or model calls |
| `documents.js` | Hashlines, revisions, diffs, lightweight diagnostics | UI or filesystem writes |
| `image-retry.js` | Browser image projection resizing | Stored attachment mutation |
| `share.js`, `lnkr/` | Lazy a.shel.sh-compatible Markdown encoding | URL navigation policy |
| `attachments.js` | Classification and one attachment record | Archive/document internals |
| `archive.js` | Safe deterministic ZIP-to-Markdown | Generic file selection |
| `anydoc.js` | AnyDoc WASM lifecycle | Attachment persistence |
| `ocr.js` | Tesseract lifecycle | Model tool orchestration |
| `firecrawl.js` | `/v2` request/response contract | Research strategy |
| `mcp.js` | MCP transport and name mapping | Tool approval |
| `tools.js` | OpenAI definitions and dispatch | Model transport |
| `markdown.js` | Baseline and opt-in rich presentation | Transcript storage |

## Verification layers

- Unit tests cover endpoint policy, workspace/conversation interchange and migration, feature-default invariants, multimodal projection, terminal evidence, image-retry dimensions, exact context segmentation, compaction projection, hashline write conflicts, revisions/diffs, a.shel.sh round trips, streaming tool calls, archive rendering, attachment preparation, Firecrawl contracts, and both MCP transport modes.
- `scripts/check.mjs` builds the browser graph in memory, verifies every required local asset, and runs a real AnyDoc WASM conversion.
- `scripts/browser-fixture.mjs` exposes deterministic OpenAI, Firecrawl, and MCP surfaces for an actual-browser smoke test without contacting public services.
