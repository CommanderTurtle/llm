# mllm

`mllm` is the browser-local model edition of [llm](https://github.com/CommanderTurtle/llm), preserving its history and interface. Needle 3 handles structured tool calls; Bonsai/PrismML handles chat and code with ONNX Runtime WASM. Resumable chats, attachments, document conversion, OCR, speech, approvals, revisions and ephemeral editors remain in the page.

The page is intended for `https://mllm.shel.sh/` with base `/`. Workspace data stays in this browser profile's IndexedDB. Model downloads happen on Load; search, Firecrawl and MCP make requests only when invoked. Inference requires no model server or account.

## Start

Serve this directory:

```bash
bun run dev
```

Open `http://127.0.0.1:4173/`, select **Needle 3 + Bonsai 1.7B**, then **Load model**. `Ctrl+Enter` / `Cmd+Enter` sends. **Cancel load**, **Unload**, and **Stop** release the shared model worker; stopping active inference also cancels queued chats. Stopping a queued chat removes only that request. Reload the model to resume; completed downloads remain cached.

There is no install or build step. Publish the repository contents directly when deploying it as a static site.

## Browser models

| Selection | Purpose | Model download |
| --- | --- | --- |
| Needle 3 + Bonsai 1.7B | Needle selects tools; Bonsai supplies ordinary answers and editing | 336 MB |
| Needle 3 | Structured tool calls and visible results | 35 MB |
| Bonsai 1.7B | Chat, code and tool calls | 300 MB |

Needle's published API produces structured calls, rather than ordinary chat or generated code. The paired selection uses Bonsai when Needle selects no call. Each call must match an enabled tool and its JSON schema before reaching llm's existing approval flow. Low-confidence or ungrounded Needle calls stop with a visible explanation.

Both engines use CPU WASM, with no automatic WebGPU or remote-model fallback. Bonsai uses the publisher's `q1` ONNX export, unchanged. Its export name does not imply every operator is one-bit. Weights stay loaded until Unload, Stop, page close or a native evaluation failure; per-generation Bonsai KV is released after completion. Parallel chats share a serial worker queue, keeping one set of weights. Ephemeral editors share that same worker.

Downloads are revision-pinned, size-bounded and SHA-256 checked before caching. Working RAM exceeds download size and grows with context; the context budget defaults to 8192 tokens and can be lowered. Oversized prompts produce an explicit error rather than silent truncation. Sampling controls apply to Bonsai; unsupported reasoning switches are disabled. Images remain available to local OCR and the user, while these text models receive attachment identifiers and extracted text, never claimed pixel understanding.

`src/local-model-catalog.js` records exact files, hashes and URLs. For a self-hosted offline model mirror, place `needle3.cact` in `models/needle3/`, and the listed Bonsai files in `models/bonsai1.7b/`, preserving its `onnx/` subdirectory. These optional weights are gitignored. Cache hits work without a model host; a new page still needs its own static JS/WASM files served locally or available in the browser cache. **Clear model cache** removes only these chat-model downloads, preserving chats, OCR and speech data.

## Minified Build with [Vite](https://github.com/CommanderTurtle/vitality)

For a minified output folder, you can utilize Vitality:

```powershell
# Change base for your folder deployment:
vitality give -d "/path/to/mllm/" -b "/" --inline y --no-public y
cd mywrap
bun install && bun run build
```

## Baseline behavior

- Multiple named, resumable chats with new, switch, rename, and delete actions.
- Automatic IndexedDB persistence for chats, drafts, settings, attachments, tool turns, and integrations.
- Complete workspace JSON import/export and legacy single-conversation import.
- Active-chat Markdown export and browser print/save-to-PDF.
- Browser-local completions with separate reasoning, final text, usage, finish reason and tool calls.
- Generation controls for temperature, top-p, max tokens, context budget and seed.
- Per-turn copy, edit, and delete. The visible edited transcript is the transcript used on later model requests.
- Safe Markdown presentation with tables, lists, links, blockquotes, fenced code, and per-code-block copy.
- Bounded model/tool continuation with approval before every call by default.

Refresh resumes the last workspace. It does not reconnect to a model, Firecrawl, or MCP server and does not issue an unsolicited network request.

## Opt-in feature matrix

Every enhancement below starts disabled and is saved in browser state. **Clear all** restores the request and interaction contract of the last baseline release: the 8192-token output allowance, one foreground generation, the original Markdown renderer and scrolling, the original deletion behavior, and only the previously enabled OCR/Firecrawl/MCP tools. Nothing silently enables a dependent tool; the sole dependency is that write tools also enable their required read tools. Drag across feature rows to paint checkboxes, or Shift-click one checkbox to apply that choice to its small functional group.

| Checkbox | Effect |
| --- | --- |
| Interrupted-response recovery | Distinguishes a real terminal signal from clean premature EOF, empty output, or `finish_reason: length`; preserves partial output and offers **Continue**. It adds no timeout. |
| Autocontinue | Uses that same Continue path automatically on output-limit, missing-terminal, or missing-final responses. At most three automatic continuations per run; repeated empty/identical output, Stop, refusals, and network errors do not retry indefinitely. |
| Model-default output allowance | Uses 1024 new tokens, bounded by remaining context. Turning it off restores the manual allowance. |
| Rich Markdown | Lazily enables syntax highlighting, Mermaid, Temml math (`$`, `$$`, and math fences), task lists, code copy, and lightweight code diagnostics. |
| Advanced linting | Adds local Tree-sitter syntax checks for 59 grammars, including F#, C++, PowerShell and SQL, in a bounded worker. Only needed grammar files load. Diagnostics distinguish syntax from missing snippet context; unsupported languages remain readable. |
| Parallel chats | Lets independent sessions queue while the user switches or starts another chat. One model worker serializes inference; each chat retains its own transcript. Streaming mutates stable text nodes in the active assistant card. |
| Complete Markdown export | Makes download, Copy, and the lazy local a.shel.sh link use one complete Markdown document: every native turn, reasoning block, tool request/result, attachment reference, and compaction record is retained regardless of API projection. Ctrl+click Copy for a lighter transcript: each long Firecrawl result keeps section 1 and an index, omitting later raw sections from the copy only. Context-read results stay complete even when collapsed in chat; ordinary Copy, download, sharing, and saved history are unchanged. |
| Vision resize recovery | Preserved with imported llm settings; browser text models use OCR rather than pixel inference. Stored originals never change. |
| Stable streaming scroll | Follows output only while near the bottom. The growing reasoning node is retained in place, so its disclosure state, selection, and independent scroll position are not destroyed by a new delta. |
| Context meter | Shows a per-session token estimate against the model-advertised or manually entered context window. |
| Composable context controls | Enables separate Soft actions for Firecrawl indexing and completed context-read collapse, plus user-selected Normal summarization. Each Soft action has a per-chat **Auto** checkbox: on the first context-limit error, enabled actions run and the existing Continue path retries once. Each new group composes with earlier active groups instead of reopening them; exact originals stay stored and can be restored independently or together. Indexed sections carry at most two comma-delimited `code`, `table`, or `html_gibberish` tags. |
| Scraped image reads | Exposes source-bound `view_image` only for image URLs discovered in earlier stored Firecrawl results. The approval view shows the source and subsection. |
| Browser read tools | Lets the model read exact transcript/reasoning entries, resources, instructions, and editor documents. Reading a resource section unlocks indexed search for only that resource. |
| Document write tools | Adds revisioned document and `instructions.md` PUT operations. A full document can be written as normal assistant Markdown ending with `DONE` on its own line, then stored with `from_response=true`; small changes retain the precise hashline path. The separate **gate edits with a forced read** checkbox defaults off and is independent of Enable all / Clear all. |
| TODO tool | Adds a visible per-chat checklist that the model and user can update, plus **Clear all but recent**, which keeps the most recently updated item after confirmation. |
| Undo deleted turns | Keeps the last 20 deleted turn groups in a browser-local undo stack. |
| Advanced turn controls | Adds reasoning copy/edit and individual tool-request copy/edit/delete without removing the containing assistant turn. |
| Timeline + search | Adds a color-coded jump timeline, transcript search, and checkbox-selected deletion. With Composable context controls enabled, **soft compact selected** collapses only selected entries without summarization; existing global Soft actions remain separate. Unquoted terms use forgiving fuzzy matching; a whole query in matching quotes is an exact phrase. |

**Enable all** and **Clear all** apply the entire matrix. Parallel chats cannot be disabled while another session is still generating; stop that background request first so its Stop control never becomes unreachable.

### In-place code repair

**Open with the model** opens an ephemeral copy of the chat interface for a code block, diagram or file. Its editable, unsent draft contains the snippet and available diagnostics. Connection settings, enabled tools and local documents carry over; subsequent turns stay inside the window. Close discards that conversation. **Lint** opens the first diagnosed block, or the first block when none has diagnostics.

Choose **Replace original with this block** on any assistant reply block to apply it explicitly. Other blocks and prose stay unchanged; concurrent changes prevent replacement, documents retain revisions, and **Undo lint** restores a replaced message block. Syntax diagnostics describe the snippet, rather than claiming project-wide type correctness.

Selected deletion expands matching tool exchanges so no orphaned tool result is left behind. It also removes any containing compaction summary to avoid retaining deleted text there. **Undo deleted turns**, when enabled, restores nonadjacent selected entries to their original positions. Soft collapse always retains the originals independently of Undo.

## Attachments

Use **+ Files** to attach one or more files to the next user turn.

| Input | Browser-side handling | Model projection |
| --- | --- | --- |
| PNG, JPEG, WebP, GIF, AVIF and other browser image types | Exact bytes retained as a data URL | Filename/id for the local OCR tool; no pixel inference |
| Text, Markdown, HTML, JSON, and common source/config formats | Read as text | Delimited text attachment |
| PDF, DOC/DOCX, ODT, RTF, EPUB, PPT/PPTX, ODP, XLSX, and ODS | Bundled AnyDoc WASM converts to Markdown | Delimited Markdown attachment |
| ZIP | Bundled JSZip reads the archive and creates deterministic `combined.md` | Delimited Markdown attachment |

ZIP combination sorts normalized paths, preserves a heading for every entry, chooses a fenced-code language from the path, and records binary/oversized entries as omitted instead of inserting their bytes. Paths cannot escape the synthetic archive tree. Limits are 128 MiB per selected file, 20,000 archive entries, 8 MiB per text entry, 512 MiB expanded archive data, and 64 MiB combined text.

The complete workspace export retains original attachment data URLs as well as converted text. This makes state files portable, but it also means an export can be large and contains every attached byte.

## Browser tools

Tools are translated into OpenAI function definitions and exposed only when enabled. Calls and results remain visible in the transcript. The default approval mode asks before every invocation; **Allow enabled tools** is an explicit session-wide opt-in. Tool continuation stops at the configured round limit (1–16, default 8).

### Browser workspace

The opt-in browser workspace stores documents, `instructions.md`, TODOs, revisions, diffs, and lint diagnostics inside the current chat. For a full document, the model writes ordinary Markdown or code in its response, ends with a standalone `DONE`, and calls the applicable PUT with `from_response=true`; the page stores the exact response before that marker. The independent forced-read option requires a current read receipt for existing documents. Revision checks and stable per-line hashes still reject stale, ambiguous or overlapping edits. Each accepted write creates an immutable browser-local revision that can be compared as red/green lines.

The context-read tool can reopen the exact content or reasoning of a stored turn. Completed context-read results render as closed disclosures, and **Soft · collapse context reads** removes their matching request/result pairs only from the outbound projection while retaining their exact message ids for later reads. Long Firecrawl results are split losslessly into ordered Markdown sections only when Composable context controls is enabled; the model initially receives an index plus section one and may open later sections individually. Each section is classified with at most two comma-delimited `code`, `table`, or `html_gibberish` tags. Once `context_read` opens a resource section, `resource_search` becomes available for that resource and uses an in-memory word index to return matching section links and short excerpts.

### Local speech

Speech input uses the same **v1 / v2 / off** control: Underdog Bark Base/Plus/Clean, Cactus Whistle, or disabled. The microphone beside Stop shows a live waveform and adds recognized phrases to the draft. Finish recording before sending. Bark is English-only; Whistle supports detection and seven languages.

Every assistant message has **Speak**. The player remembers Paradee 1.3 or full Kokoro, voice, speed and input mode, with play/pause, draggable timeline, ±10 seconds, WAV download and Close. Paradee includes eight voices across English, Hindi, French and Spanish; Kokoro loads only the selected voice. Kokoro Japanese/Chinese require model-native phoneme input.

Speech runtimes are bundled from speakingwasm; selected weights download lazily into the browser cache. Audio remains local. Workers release after synthesis/recording, cancellation or closing. `bun scripts/resources-speech.mjs /path/to/speakingwasm/dist` refreshes the bundled runtime and integrity manifest.

### Local OCR

The Local image OCR switch selects **v1** (Tesseract, the default), **v2** (PPOCR), or **off** (removes `ocr_attachment` from the model's tools). Hover v1/v2 to see the engine name. The choice persists with the workspace.

Both engines run entirely in the browser using bundled workers, WASM and model data. Only the selected engine loads, on the first OCR call; switching engines or turning OCR off releases the previous worker after its current call. The model addresses an attached image by its exact filename or attachment id through the same `ocr_attachment` tool.

### Firecrawl

Enable Firecrawl and enter a private URL such as `http://localhost:3002`. The harness uses the existing service endpoints:

- `POST /v2/search` for `web_search`, requesting web results and main-content Markdown.
- `POST /v2/scrape` for `web_scrape`, requesting main-content Markdown for one HTTP(S) URL.

With **Scraped image reads** enabled, image URLs actually present in a stored Firecrawl section expose `view_image` on later model rounds. Enabling it after a scrape also indexes eligible image references from already-stored Firecrawl tool results. The call is limited to an exact indexed URL; its approval panel shows the page source, section heading/tags, and an excerpt before the browser renders anything. Approved images load in the chat without a referrer. A restored workspace shows a **Load viewed image** button instead of making an unsolicited network request.

The **Test** button performs a one-result search. Firecrawl is separate from MCP and from Firebending; no endpoint is inferred from another integration. See the [Firecrawl search API](https://docs.firecrawl.dev/api-reference/endpoint/search) and [scrape API](https://docs.firecrawl.dev/api-reference/endpoint/scrape) for the service contract.

### MCP Streamable HTTP

Add a browser-reachable local MCP URL, give it a display name, then click **Add and discover**. Connected tools receive stable OpenAI-safe namespaced names so two servers may expose the same native tool name without colliding.

The client first tries current stateless discovery (`2026-07-28`), including servers that omit the optional `server/discover` method, then initialize/session negotiation for `2025-11-25`, `2025-06-18`, and `2025-03-26`. It supports JSON and server-sent-event responses, pagination in `tools/list`, `tools/call`, required name/parameter header mirroring (including `x-mcp-header` schemas), negotiated session headers, and best-effort session deletion. Imported/restored MCP definitions are inert until **Connect** is clicked. See the [current MCP Streamable HTTP specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) and the [initialize-era transport](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports).

### Airgapped scraping

The separate **airgapped scraping** checkbox selects direct browser CORS access instead of Firecrawl. The name denotes a self-contained reader: enabled web tools still access the internet. No proxy, credentials or background crawler is involved. Search uses the selected public index: Wikipedia, GitHub repositories, Hugging Face models, Open Library, Crossref, Europe PMC, Wikidata or npm.

The readable-sources catalog includes raw GitHub files, gists, Hugging Face, Wikimedia, package registries and public file CDNs. It is advisory; other public HTTP(S) URLs are attempted too. Source CORS policies, rate limits and authentication still apply. GitHub blob and Hugging Face blob links become raw URLs; Wikipedia articles use its public API. Blank app shells, blocked responses and binary/oversized files return an actionable request for the user's exact file or pasted section. Existing `web_search` / `web_scrape` schemas, approvals and resource indexing stay intact.

## Endpoint policy and browser boundaries

Firecrawl and MCP fields accept only HTTP(S) destinations that resolve syntactically to one of these local forms:

- `localhost`, `*.localhost`, and `*.local`
- IPv4 loopback, RFC1918 private, or link-local addresses
- IPv6 loopback, unique-local, or link-local addresses
- `host.docker.internal` and `gateway.docker.internal`

Public hostnames, URL credentials, non-HTTP protocols, `0.0.0.0`, and `[::]` are rejected for local integrations before `fetch`. Service paths for Firecrawl and MCP are preserved. Airgapped scraping has its separate public-source path; the model adapter accepts only `browser:wasm`.

Each local service must accept the page's `Origin`, respond to preflight requests and permit its headers. MCP commonly needs `Content-Type`, `MCP-Protocol-Version`, `Mcp-Method`, `Mcp-Name`, `Mcp-Session-Id` and schema-declared `Mcp-Param-*` headers, with `Mcp-Session-Id` exposed to JavaScript. Firecrawl and MCP use the inherited Local Network Access transport. Browser model loading does not discover or contact a local server.

Chromium 142 and newer can grant this permission and then relax mixed-content blocking for a declared HTTP local destination. Browsers without `Request.targetAddressSpace` support can still classify literal private addresses themselves, but may retain ordinary mixed-content restrictions. If a hosted connection reports `ERR_BLOCKED_BY_CLIENT`, the browser stopped it before the endpoint could answer. Set **Local network access** to **Allow** in the site permissions for the hosted origin, reload, and check any content-blocking extension. A public proxy cannot reach the browser machine's `localhost`; the transport alternatives are a trusted HTTPS listener/reverse proxy on that machine or the locally served harness.

MCP tools can be more privileged than this page. Approval controls whether the harness invokes them; the MCP server remains responsible for its own authorization, sandboxing, and effects.

## State and privacy

- IndexedDB contains the workspace only in the current browser profile and origin.
- **Save state** downloads the complete versioned workspace, including attachment bytes.
- **Import state** validates and restores that format without connecting to anything.
- A legacy conversation document or OpenAI-style text-message array imports as a new isolated chat.
- A response interrupted by refresh is recovered as **stopped**, never left permanently **streaming**.
- Image bytes stay in browser state. The local text model gets image identifiers for OCR; converted files enter its context as text/Markdown. Explicitly invoked tools can send their arguments to the selected Firecrawl, public source or MCP service.
- No service worker, analytics beacon, cookies or credential store is used. Model weights are fetched lazily from the same-origin mirror or pinned Hugging Face revisions.
- Compaction never deletes or overwrites a turn. Normal compaction adds a stateless model-generated summary projection; Soft compaction indexes Firecrawl output or collapses completed context-read request/result pairs. Active groups compose, carry deterministic searchable values, and share a color across their originals and summary card. The native entries, reasoning, resources, and revision history remain in the workspace and complete Markdown export.
- Vision retries alter only the outbound in-memory image projection. The exact attached data URL remains in IndexedDB and state exports.
- Rich renderer and a.shel.sh compression modules are bundled and loaded only after their feature is used.
- Context totals are cached per chat and accrue only the newest streaming deltas; closed indexed-resource sections render on first open. Autosave writes the already-normalized workspace instead of reconstructing the full transcript graph.

## Runtime sources

```bash
bun install --ignore-scripts
bun run resources:models
```

This refreshes only the bundled browser runtime, not model weights. `resources/models/runtime.lock.json` records runtime versions, source commit and file hashes. Needle uses Cactus's bundled WASM engine under `resources/speech`; Bonsai uses the pinned [PrismML ONNX export](https://huggingface.co/onnx-community/Bonsai-1.7B-ONNX).

See [ARCHITECTURE.md](./ARCHITECTURE.md) for data flow and invariants.

Dependencies: AnyDoc, JSZip, Tesseract, English tessdata, PPOCR, ONNX Runtime Web, Highlight.js, Mermaid, Temml, Tree-sitter, ln.kr and pako; each ships locally under [resources](./resources) and [src/lnkr](./src/lnkr).

## Source map

- `src/app.js` — UI state, persistence triggers, model/tool loop, imports/exports.
- `src/workspace.js` — versioned multi-session workspace normalization.
- `src/transcript.js` — message contract, OpenAI projection, conversation interchange.
- `src/context.js` — token estimates, exact resource sections, compaction envelopes, and timelines.
- `src/documents.js` — hashline documents, read-before-write revisions, diffs, and diagnostics.
- `src/image-retry.js` — browser-only 128-pixel image projection retries.
- `src/share.js`, `src/lnkr/` — lazy a.shel.sh Markdown-link encoding.
- `src/storage.js` — IndexedDB and serialized debounced writes.
- `src/openai.js` — model discovery, SSE framing, streaming/non-streaming aggregation.
- `src/attachments.js` — file classification and persistent attachment preparation.
- `src/anydoc.js`, `src/archive.js`, `src/ocr.js` — local document, ZIP, and OCR pipelines.
- `src/firecrawl.js`, `src/mcp.js`, `src/tools.js` — browser tool adapters and dispatch.
- `src/local-endpoint.js` — local/private endpoint validation and normalization.
- `src/markdown.js` — baseline DOM-native Markdown plus opt-in lazy rich rendering.
