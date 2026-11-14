import { LOCAL_ENDPOINT, localModel, MODEL_CACHE } from "./local-model-catalog.js";

class BrowserEngine {
  constructor() { this.worker = null; this.model = ""; this.active = null; this.queue = []; this.listeners = new Set(); this.status = { model: "", busy: false, text: "Model unloaded" }; }
  subscribe(listener) { this.listeners.add(listener); listener(this.status); return () => this.listeners.delete(listener); }
  publish(text, progress) {
    this.status = { model: this.model, busy: Boolean(this.active), text, progress };
    for (const listener of this.listeners) { try { listener(this.status); } catch (error) { console.warn(error); } }
  }
  ready(model) { return this.model === model && Boolean(this.worker); }
  forgetSession(sessionId) { this.worker?.postMessage({ action: "forget", sessionId }); }
  unload(reason = "Model unloaded") {
    this.worker?.terminate(); this.worker = null; this.model = "";
    const error = new DOMException(reason, "AbortError");
    const pending = [this.active, ...this.queue].filter(Boolean);
    this.active = null; this.queue = [];
    for (const item of pending) { item.cleanup(); item.reject(error); }
    this.publish(reason);
  }
  load(model, options = {}) {
    if (!localModel(model)) return Promise.reject(Error("Select a supported browser model."));
    if (this.active || this.queue.length) return Promise.reject(Error("Stop active requests before changing models."));
    if (this.ready(model)) return Promise.resolve({ model });
    this.unload();
    this.worker = new Worker(new URL("./local-model-worker.js", import.meta.url), { name: "mllm-local" });
    this.worker.onmessage = ({ data }) => {
      const item = this.active;
      if (!item || item.id !== data.id) return;
      if (data.status) this.publish(data.status, data.progress);
      else if (data.delta) item.onDelta?.(data.delta);
      else {
        this.active = null; item.cleanup();
        if (data.error) {
          if (item.action === "load") { this.worker.terminate(); this.worker = null; this.model = ""; }
          item.reject(Error(data.error));
          if (data.releaseRuntime) { this.unload("Local engine released after an error. Load to resume."); return; }
        } else {
          if (item.action === "load") this.model = item.model;
          item.resolve(data.result);
        }
        this.publish(data.error || (this.model ? "Ready · browser WASM" : "Model unloaded")); this.next();
      }
    };
    this.worker.onerror = (event) => { event.preventDefault(); this.unload(`Local engine stopped: ${event.message || "worker failure"}. Load it again.`); };
    return this.request({ action: "load", model }, options);
  }
  request(payload, { signal, onDelta } = {}) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(signal.reason); return; }
      const item = { ...payload, id: crypto.randomUUID(), resolve, reject, onDelta, cleanup: () => signal?.removeEventListener("abort", abort) };
      const abort = () => {
        if (this.active === item) this.unload("Stopped · model released; load to resume");
        else { this.queue = this.queue.filter((entry) => entry !== item); item.cleanup(); reject(signal.reason || new DOMException("Stopped", "AbortError")); }
      };
      signal?.addEventListener("abort", abort, { once: true });
      this.queue.push(item); this.next();
    });
  }
  next() {
    if (this.active || !this.queue.length) return;
    const item = this.queue.shift();
    if (!this.worker || (item.action !== "load" && item.body.model !== this.model)) {
      item.cleanup(); item.reject(Error("Load the selected model before sending.")); this.next(); return;
    }
    this.active = item; this.publish(item.action === "load" ? "Loading browser model…" : "Generating locally…");
    try { this.worker.postMessage({ id: item.id, action: item.action, model: item.model, body: item.body }); }
    catch (error) { this.active = null; item.cleanup(); item.reject(error); this.next(); }
  }
}

// Same-origin snippet editors borrow the parent's one worker, queue and weights; their transcript stays ephemeral.
let owner = window;
try {
  if (new URL(location.href).searchParams.has("editor") && window.parent !== window && window.parent.location.origin === location.origin) owner = window.parent;
} catch { /* Cross-origin embeddings own their engine; they cannot borrow the parent's state. */ }
export const engine = owner.__mllmEngine ||= new BrowserEngine();
export const ownsEngine = owner === window;
export async function clearModelCache() { if (engine.status.busy) throw Error("Finish loading or generating before clearing the cache."); return caches.delete(MODEL_CACHE); }

export function streamChatCompletion(endpoint, body, options = {}) {
  if (endpoint !== LOCAL_ENDPOINT) throw Error("mllm uses the browser model. Select and load one before sending.");
  if (!engine.ready(body.model)) throw Error("Load the selected browser model before sending.");
  // Preserve image identifiers for the OCR tool; text-only models never receive or pretend to see pixel payloads.
  const messages = body.messages.map((message) => ({ ...message, role: message.role === "developer" ? "system" : message.role, content: Array.isArray(message.content)
    ? message.content.filter((part) => part.type === "text").map((part) => part.text).join("\n") + "\n[Pixels are unavailable to this text model. Use ocr_attachment for text, or ask the user to describe the image.]"
    : message.content }));
  return engine.request({ action: "generate", body: { ...body, messages } }, options);
}
