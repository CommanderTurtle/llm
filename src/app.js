import { formatAttachmentSize, prepareAttachment } from "./attachments.js";
import {
  compactionEnvelope,
  compactionEnvelopes,
  compactionSearchTerms,
  createContextResource,
  estimateTokens,
  firecrawlExportProjection,
  isContextLimitError,
  markResourceSectionRead,
  resourceIndex,
  resourceSearchMarkdown,
  resourceSectionAnchor,
  resourceSectionImage,
  resourceSectionMeta,
  resourceSectionText,
  sessionContextStats,
  timelineMarkdown,
} from "./context.js";
import {
  diffRevision,
  documentDraftFromResponse,
  hashlineDocument,
  languageFromName,
  lintDocument,
  putBrowserDocument,
} from "./documents.js";
import { testFirecrawl } from "./firecrawl.js";
import { downscaleImageOverrides, isImageSizeError } from "./image-retry.js";
import { engine, ownsEngine, clearModelCache, streamChatCompletion } from "./local-model.js";
import { LOCAL_ENDPOINT, LOCAL_MODELS, DEFAULT_LOCAL_MODEL, localModel } from "./local-model-catalog.js";
import { RAW_SOURCES, RAW_SEARCH_INDEXES, rawWebInstructions } from "./raw-web.js";
import { copyText, renderMarkdown } from "./markdown.js";
import { markdownFence, parseCombinedMarkdown } from "./combined-markdown.js";
import { createCombinedBrowser } from "./combined-view.js";
import { McpHttpClient } from "./mcp.js";
import { terminateOcrWorker } from "./ocr.js";
import { ocrMode, ocrSettings } from "./ocr-settings.js";
import { markdownShareUrl } from "./share.js";
import { applyCodeRepairs, fencedBlocks, shouldAutoContinue, expandMessageSelection, removeSelectedEntries, restoreDeletedEntries } from "./turn-actions.js";
import { advancedLint, clearAdvancedLint } from "./advanced-lint.js";
import { loadWorkspace, makeDebouncedSaver, saveWorkspace } from "./storage.js";
import { ephemeral, receiveEditor, openModelEditor, editorReplacement } from "./model-editor.js";
import { createSpeechUI } from "./speech-ui.js";
import {
  apiMessages,
  conversationDocument,
  conversationMarkdown,
  createMessage,
  messageId,
  normalizeParameters,
} from "./transcript.js";
import {
  CONTEXT_TOOL_NAME,
  executeTool,
  openAiTools,
  parseToolArguments,
  PUT_DOCUMENT_TOOL_NAME,
  PUT_INSTRUCTIONS_TOOL_NAME,
  READ_DOCUMENT_TOOL_NAME,
  READ_INSTRUCTIONS_TOOL_NAME,
  RESOURCE_SEARCH_TOOL_NAME,
  TODO_TOOL_NAME,
  VIEW_IMAGE_TOOL_NAME,
} from "./tools.js";
import {
  activeSession,
  createSession,
  createWorkspace,
  FEATURE_KEYS,
  LEGACY_WORKSPACE_SCHEMA,
  parseWorkspaceDocument,
  sessionFromConversation,
  touchSession as markSessionUpdated,
  workspaceDocument,
  WORKSPACE_SCHEMA,
} from "./workspace.js";

const elements = {
  forceRead: document.querySelector("#force-read"),
  newChat: document.querySelector("#new-chat"),
  connect: document.querySelector("#connect-local"),
  status: document.querySelector("#connection-status"),
  unload: document.querySelector("#unload-model"),
  clearModels: document.querySelector("#clear-model-cache"),
  modelProgress: document.querySelector("#model-progress"),
  rawWebEnabled: document.querySelector("#raw-web-enabled"),
  rawWebIndex: document.querySelector("#raw-web-index"),
  rawWebLimit: document.querySelector("#raw-web-limit"),
  model: document.querySelector("#model"),
  modelCount: document.querySelector("#model-count"),
  systemPrompt: document.querySelector("#system-prompt"),
  temperature: document.querySelector("#temperature"),
  topP: document.querySelector("#top-p"),
  maxTokens: document.querySelector("#max-tokens"),
  contextWindowLabel: document.querySelector("#context-window-label"),
  contextWindow: document.querySelector("#context-window"),
  seed: document.querySelector("#seed"),
  reasoningEffort: document.querySelector("#reasoning-effort"),
  enableThinking: document.querySelector("#enable-thinking"),
  help: document.querySelector("#connection-help"),
  connectionDetail: document.querySelector("#connection-detail"),
  sessions: document.querySelector("#sessions"),
  sessionCount: document.querySelector("#session-count"),
  renameChat: document.querySelector("#rename-chat"),
  deleteChat: document.querySelector("#delete-chat"),
  storageStatus: document.querySelector("#storage-status"),
  messages: document.querySelector("#messages"),
  empty: document.querySelector("#empty-state"),
  composer: document.querySelector("#composer"),
  prompt: document.querySelector("#prompt"),
  send: document.querySelector("#send"),
  stop: document.querySelector("#stop"),
  stats: document.querySelector("#conversation-stats"),
  toolCount: document.querySelector("#tool-count"),
  attach: document.querySelector("#attach"),
  attachmentFiles: document.querySelector("#attachment-files"),
  attachmentStatus: document.querySelector("#attachment-status"),
  pendingAttachments: document.querySelector("#pending-attachments"),
  importButton: document.querySelector("#import-state"),
  importFile: document.querySelector("#import-file"),
  exportButton: document.querySelector("#export-state"),
  exportMarkdown: document.querySelector("#export-markdown"),
  copyMarkdown: document.querySelector("#copy-markdown"),
  shareMarkdown: document.querySelector("#share-markdown"),
  undo: document.querySelector("#undo"),
  openWorkspace: document.querySelector("#open-workspace"),
  openNavigator: document.querySelector("#open-navigator"),
  contextMeter: document.querySelector("#context-meter"),
  contextRing: document.querySelector("#context-ring"),
  contextPercent: document.querySelector("#context-percent"),
  printChat: document.querySelector("#print-chat"),
  approval: document.querySelector("#tool-approval"),
  maxToolRounds: document.querySelector("#max-tool-rounds"),
  ocrV1: document.querySelector("#ocr-v1"),
  ocrV2: document.querySelector("#ocr-v2"),
  ocrOff: document.querySelector("#ocr-off"),
  readToolsEnabled: document.querySelector("#read-tools-enabled"),
  writeToolsEnabled: document.querySelector("#write-tools-enabled"),
  todoToolsEnabled: document.querySelector("#todo-tools-enabled"),
  featureStreamRecovery: document.querySelector("#feature-stream-recovery"),
  featureAutoContinue: document.querySelector("#feature-auto-continue"),
  featureAdvancedLint: document.querySelector("#feature-advanced-lint"),
  featureAutoMaxTokens: document.querySelector("#feature-auto-max-tokens"),
  featureRichMarkdown: document.querySelector("#feature-rich-markdown"),
  featureParallelSessions: document.querySelector("#feature-parallel-sessions"),
  featureMarkdownActions: document.querySelector("#feature-markdown-actions"),
  featureVisionRetry: document.querySelector("#feature-vision-retry"),
  featureStableScroll: document.querySelector("#feature-stable-scroll"),
  featureContextMeter: document.querySelector("#feature-context-meter"),
  featureCompaction: document.querySelector("#feature-compaction"),
  featureImageReads: document.querySelector("#feature-image-reads"),
  featureUndoDelete: document.querySelector("#feature-undo-delete"),
  featureTurnControls: document.querySelector("#feature-turn-controls"),
  featureTranscriptNavigator: document.querySelector("#feature-transcript-navigator"),
  featureEnableAll: document.querySelector("#feature-enable-all"),
  featureDisableAll: document.querySelector("#feature-disable-all"),
  firecrawlEnabled: document.querySelector("#firecrawl-enabled"),
  firecrawlUrl: document.querySelector("#firecrawl-url"),
  firecrawlLimit: document.querySelector("#firecrawl-limit"),
  testFirecrawl: document.querySelector("#test-firecrawl"),
  firecrawlStatus: document.querySelector("#firecrawl-status"),
  mcpName: document.querySelector("#mcp-name"),
  mcpUrl: document.querySelector("#mcp-url"),
  addMcp: document.querySelector("#add-mcp"),
  mcpList: document.querySelector("#mcp-list"),
  editDialog: document.querySelector("#edit-dialog"),
  editDialogTitle: document.querySelector("#edit-dialog-title"),
  editDialogHint: document.querySelector("#edit-dialog-hint"),
  editContent: document.querySelector("#edit-content"),
  saveEdit: document.querySelector("#save-edit"),
  toolDialog: document.querySelector("#tool-dialog"),
  toolDialogName: document.querySelector("#tool-dialog-name"),
  toolDialogArguments: document.querySelector("#tool-dialog-arguments"),
  toolDialogContext: document.querySelector("#tool-dialog-context"),
  contextDialog: document.querySelector("#context-dialog"),
  contextDetail: document.querySelector("#context-detail"),
  contextTimeline: document.querySelector("#context-timeline"),
  transcriptSearchSection: document.querySelector("#transcript-search-section"),
  transcriptSearch: document.querySelector("#transcript-search"),
  transcriptSearchResults: document.querySelector("#transcript-search-results"),
  compactionControls: document.querySelector("#compaction-controls"),
  compactSoft: document.querySelector("#compact-soft"),
  autoCompactSoft: document.querySelector("#auto-compact-soft"),
  compactContextReads: document.querySelector("#compact-context-reads"),
  autoCompactContextReads: document.querySelector("#auto-compact-context-reads"),
  compactNormal: document.querySelector("#compact-normal"),
  restoreContext: document.querySelector("#restore-context"),
  compactionPrompt: document.querySelector("#compaction-prompt"),
  compactionMessages: document.querySelector("#compaction-messages"),
  activeCompaction: document.querySelector("#active-compaction"),
  selectOlderContext: document.querySelector("#select-older-context"),
  clearContextSelection: document.querySelector("#clear-context-selection"),
  deleteSelectedContext: document.querySelector("#delete-selected-context"),
  compactSelectedContext: document.querySelector("#compact-selected-context"),
  closeContext: document.querySelector("#close-context"),
  workspaceDialog: document.querySelector("#workspace-dialog"),
  closeWorkspace: document.querySelector("#close-workspace"),
  todoList: document.querySelector("#todo-list"),
  todoWorkspaceSection: document.querySelector("#todo-workspace-section"),
  todoInput: document.querySelector("#todo-input"),
  addTodo: document.querySelector("#add-todo"),
  clearTodosExceptRecent: document.querySelector("#clear-todos-except-recent"),
  documentSelect: document.querySelector("#document-select"),
  newDocument: document.querySelector("#new-document"),
  openInstructions: document.querySelector("#open-instructions"),
  documentRevision: document.querySelector("#document-revision"),
  documentName: document.querySelector("#document-name"),
  documentLanguage: document.querySelector("#document-language"),
  documentContent: document.querySelector("#document-content"),
  documentDiagnostics: document.querySelector("#document-diagnostics"),
  saveDocument: document.querySelector("#save-document"),
  documentDiff: document.querySelector("#document-diff"),
  documentPreview: document.querySelector("#document-preview"),
  documentWorkspaceSection: document.querySelector("#document-workspace-section"),
  toast: document.querySelector("#toast"),
};

const state = {
  workspace: createWorkspace(),
  models: [],
  modelCatalog: [],
  requests: new Map(),
  readReceipts: new Map(),
  connected: false,
  renderFrame: 0,
  renderTimer: 0,
  renderTarget: null,
  lastContextRenderAt: 0,
  toastTimer: 0,
  editTarget: null,
  mcpConnections: new Map(),
  mcpPending: new Set(),
  closing: false,
  mcpStatus: new Map(),
  storageReady: false,
  selectedDocumentId: "",
  approvalTail: Promise.resolve(),
  approvedImageLoads: new Set(),
  contextVersions: new Map(),
  contextStats: new Map(),
};

const STREAM_CHECKPOINT_MS = 8_000;

const speech = createSpeechUI({
  getSettings: () => state.workspace.integrations.speech,
  saveSettings: (value) => { state.workspace.integrations.speech = value; queueSave(); },
  getSession: () => session(),
  busy: () => Boolean(featureEnabled("parallelSessions") ? requestFor() : state.requests.size),
  changed: () => updateGenerationControls(),
  notify: (message) => toast(message, 5_000),
  appendText: (current, text) => {
    if (!state.workspace.sessions.includes(current)) return;
    const draft = current.id === session().id ? elements.prompt.value : current.draft;
    current.draft = draft + (draft && !/\s$/.test(draft) ? " " : "") + text;
    if (current.id === session().id) elements.prompt.value = current.draft;
    touchSession(current, false); queueSave();
  },
});

function invalidateContextStats(current) {
  state.contextVersions.set(current.id, (state.contextVersions.get(current.id) ?? 0) + 1);
  state.contextStats.delete(current.id);
}

function resetContextStats() {
  state.contextVersions.clear();
  state.contextStats.clear();
}

function touchSession(current, contextChanged = true) {
  if (contextChanged) invalidateContextStats(current);
  return markSessionUpdated(current);
}

const featureControls = {
  streamRecovery: elements.featureStreamRecovery,
  autoContinue: elements.featureAutoContinue,
  advancedLint: elements.featureAdvancedLint,
  autoMaxTokens: elements.featureAutoMaxTokens,
  richMarkdown: elements.featureRichMarkdown,
  parallelSessions: elements.featureParallelSessions,
  markdownActions: elements.featureMarkdownActions,
  visionRetry: elements.featureVisionRetry,
  stableScroll: elements.featureStableScroll,
  contextMeter: elements.featureContextMeter,
  compaction: elements.featureCompaction,
  imageReads: elements.featureImageReads,
  readTools: elements.readToolsEnabled,
  writeTools: elements.writeToolsEnabled,
  todoTool: elements.todoToolsEnabled,
  undoDelete: elements.featureUndoDelete,
  turnControls: elements.featureTurnControls,
  transcriptNavigator: elements.featureTranscriptNavigator,
};

function featureEnabled(name) {
  return state.workspace.integrations.features?.[name] === true;
}

function hydrateScrapedImageResources(current) {
  current.resources ??= [];
  const resourceIds = new Set(current.resources.map((resource) => resource.id));
  const calls = new Map();
  for (const message of current.messages ?? []) {
    for (const call of message.toolCalls ?? []) calls.set(call.id, call);
  }
  let changed = false;
  for (const message of current.messages ?? []) {
    if (message.role !== "tool" || !["web_search", "web_scrape"].includes(message.name) || !message.content.trim()) continue;
    if (message.meta?.resourceId && resourceIds.has(message.meta.resourceId)) continue;
    if (message.meta?.imageResourceScanned) continue;
    const call = calls.get(message.toolCallId);
    let args = {};
    try { args = parseToolArguments(call?.function?.arguments); } catch { /* The stored result remains usable without request metadata. */ }
    const label = message.content.match(/^#{1,6}\s+(.+)$/m)?.[1] || "result";
    const resource = createContextResource(message.content, {
      kind: message.name === "web_scrape" ? "firecrawl-scrape" : "firecrawl-search",
      name: message.name === "web_scrape" ? `Scrape: ${args.url || label}` : `Search: ${args.query || label}`,
      sourceTool: message.name,
      ...(message.name === "web_scrape" && args.url ? { sourceUrl: args.url } : {}),
    });
    message.meta = { ...message.meta, imageResourceScanned: true };
    changed = true;
    if (!resource.sectionMeta.some((section) => section.images.length)) continue;
    current.resources.push(resource);
    resourceIds.add(resource.id);
    message.meta.resourceId = resource.id;
  }
  if (changed) invalidateContextStats(current);
  return changed;
}

function deriveLocalTools() {
  const features = state.workspace.integrations.features;
  state.workspace.integrations.localTools = {
    context: features.readTools || features.compaction,
    images: features.imageReads,
    read: features.readTools,
    write: features.writeTools,
    todos: features.todoTool,
  };
}

const persist = makeDebouncedSaver(async (workspaceValue) => {
  if (ephemeral) return;
  try {
    // The live workspace is normalized on creation/import. Re-normalizing its full
    // transcript and resource graph on every autosave doubles the main-thread walk.
    await saveWorkspace(workspaceValue);
    elements.storageStatus.textContent = `Saved locally · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  } catch (error) {
    elements.storageStatus.textContent = `Local save failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}, 350);

function session() {
  return activeSession(state.workspace);
}

function requestFor(sessionId = session().id) {
  return state.requests.get(sessionId) ?? null;
}

function updateGenerationControls() {
  const active = featureEnabled("parallelSessions") ? requestFor() : state.requests.values().next().value ?? null;
  elements.send.disabled = Boolean(active) || speech.active();
  elements.stop.disabled = !active;
  elements.prompt.disabled = Boolean(active);
  elements.stop.title = active ? "Stop this request. Active inference releases the shared worker and cancels queued chats." : "This chat is idle";
  speech.refresh();
}

function queueSave() {
  if (ephemeral) return;
  if (!state.storageReady) return;
  state.workspace.savedAt = new Date().toISOString();
  elements.storageStatus.textContent = "Saving locally…";
  persist(state.workspace);
}

function setConnection(stateName, label, detail = "") {
  elements.status.dataset.state = stateName;
  elements.status.textContent = label;
  if (detail) elements.connectionDetail.textContent = detail;
}

function toast(message, duration = 2_400) {
  window.clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.dataset.show = "true";
  state.toastTimer = window.setTimeout(() => { elements.toast.dataset.show = "false"; }, duration);
}

function parametersFromForm() {
  return normalizeParameters({
    temperature: elements.temperature.value,
    topP: elements.topP.value,
    maxTokens: featureEnabled("autoMaxTokens") ? null : (elements.maxTokens.value || 8192),
    contextWindow: Math.max(256, Math.min(32768, Math.trunc(Number(elements.contextWindow.value) || 8192))),
    seed: elements.seed.value,
    reasoningEffort: elements.reasoningEffort.value,
    enableThinking: elements.enableThinking.checked,
  });
}

function writeParameters(parameters) {
  const value = normalizeParameters(parameters);
  elements.temperature.value = String(value.temperature);
  elements.topP.value = String(value.topP);
  elements.maxTokens.value = featureEnabled("autoMaxTokens") ? "" : String(value.maxTokens ?? 8192);
  elements.contextWindow.value = String(value.contextWindow);
  elements.seed.value = value.seed == null ? "" : String(value.seed);
  elements.reasoningEffort.value = value.reasoningEffort;
  elements.enableThinking.checked = value.enableThinking;
}

function syncSessionFromForm(options = {}) {
  const current = session();
  current.endpoint = LOCAL_ENDPOINT;
  current.model = elements.model.value.trim();
  current.systemPrompt = elements.systemPrompt.value;
  current.parameters = parametersFromForm();
  current.draft = elements.prompt.value;
  touchSession(current, options.contextChanged === true);
}

function syncIntegrationsFromForm() {
  const integrations = state.workspace.integrations;
  integrations.approval = elements.approval.value === "always" ? "always" : "ask";
  integrations.requireRead = elements.forceRead.checked;
  integrations.maxToolRounds = Math.max(1, Math.min(16, Math.trunc(Number(elements.maxToolRounds.value) || 8)));
  const previousOcr = integrations.ocr;
  integrations.ocr = ocrSettings(elements.ocrOff.checked ? "off" : elements.ocrV2.checked ? "v2" : "v1", previousOcr);
  if (previousOcr.enabled && (!integrations.ocr.enabled || previousOcr.engine !== integrations.ocr.engine)) {
    void terminateOcrWorker().catch((error) => console.warn("OCR cleanup failed.", error));
  }
  integrations.features = Object.fromEntries(FEATURE_KEYS.map((key) => [key, featureControls[key].checked]));
  if (integrations.features.writeTools && !integrations.features.readTools) {
    integrations.features.readTools = true;
    elements.readToolsEnabled.checked = true;
  }
  deriveLocalTools();
  integrations.firecrawl.enabled = elements.firecrawlEnabled.checked;
  integrations.firecrawl.url = elements.firecrawlUrl.value.trim() || "http://localhost:3002";
  integrations.firecrawl.limit = Math.max(1, Math.min(10, Math.trunc(Number(elements.firecrawlLimit.value) || 5)));
  integrations.rawWeb = { enabled: elements.rawWebEnabled.checked, index: elements.rawWebIndex.value, limit: Math.max(1, Math.min(10, Math.trunc(Number(elements.rawWebLimit.value) || 5))) };
}

function writeIntegrations() {
  speech.dispose();
  const integrations = state.workspace.integrations;
  elements.forceRead.checked = integrations.requireRead;
  elements.approval.value = integrations.approval;
  elements.maxToolRounds.value = String(integrations.maxToolRounds);
  const mode = ocrMode(integrations.ocr);
  elements.ocrV1.checked = mode === "v1";
  elements.ocrV2.checked = mode === "v2";
  elements.ocrOff.checked = mode === "off";
  void terminateOcrWorker().catch((error) => console.warn("OCR cleanup failed.", error));
  for (const key of FEATURE_KEYS) featureControls[key].checked = integrations.features[key];
  deriveLocalTools();
  if (integrations.features.imageReads) for (const current of state.workspace.sessions) hydrateScrapedImageResources(current);
  elements.firecrawlEnabled.checked = integrations.firecrawl.enabled;
  elements.firecrawlUrl.value = integrations.firecrawl.url;
  elements.firecrawlLimit.value = String(integrations.firecrawl.limit);
  elements.firecrawlStatus.textContent = integrations.firecrawl.enabled ? "Enabled; test when the service is running." : "Disabled.";
  elements.rawWebEnabled.checked = integrations.rawWeb.enabled;
  elements.rawWebIndex.value = integrations.rawWeb.index;
  elements.rawWebLimit.value = integrations.rawWeb.limit;
  applyFeatureVisibility();
}

function applyFeatureVisibility() {
  const hasWorkspace = featureEnabled("todoTool") || featureEnabled("readTools") || featureEnabled("writeTools");
  const hasContext = featureEnabled("contextMeter") || featureEnabled("compaction");
  elements.copyMarkdown.hidden = !featureEnabled("markdownActions");
  elements.shareMarkdown.hidden = !featureEnabled("markdownActions");
  elements.undo.hidden = !featureEnabled("undoDelete");
  elements.openWorkspace.hidden = !hasWorkspace;
  elements.openNavigator.hidden = !featureEnabled("transcriptNavigator");
  elements.contextMeter.hidden = !hasContext;
  elements.contextWindowLabel.hidden = false;
  elements.contextWindow.hidden = false;
  elements.compactionControls.hidden = !featureEnabled("compaction");
  elements.compactSelectedContext.hidden = !featureEnabled("compaction");
  elements.activeCompaction.hidden = !featureEnabled("compaction");
  elements.transcriptSearchSection.hidden = !featureEnabled("transcriptNavigator");
  elements.todoWorkspaceSection.hidden = !featureEnabled("todoTool");
  elements.documentWorkspaceSection.hidden = !(featureEnabled("readTools") || featureEnabled("writeTools"));
  elements.maxTokens.disabled = featureEnabled("autoMaxTokens");
  elements.maxTokens.placeholder = featureEnabled("autoMaxTokens") ? "Auto" : "";
  elements.undo.disabled = !featureEnabled("undoDelete") || !(session().undo?.length);
}

function loadSessionIntoForm() {
  void speech.stopRecording();
  const current = session();
  current.endpoint = LOCAL_ENDPOINT;
  current.model = localModel(current.model) ? current.model : DEFAULT_LOCAL_MODEL;
  populateModels();
  elements.model.value = current.model;
  elements.systemPrompt.value = current.systemPrompt;
  elements.prompt.value = current.draft;
  writeParameters(current.parameters);
  state.models = LOCAL_MODELS.map((item) => item.id);
  state.modelCatalog = LOCAL_MODELS;
  state.connected = engine.ready(current.model);
  state.selectedDocumentId = current.documents[0]?.id ?? "";
  applyFeatureVisibility();
  updateLocalStatus(engine.status);
}

function populateModels() {
  elements.model.replaceChildren();
  for (const { id, label } of LOCAL_MODELS) {
    const option = document.createElement("option");
    option.value = id; option.textContent = label;
    elements.model.append(option);
  }
}

async function connectionMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

let loadController = null;
function updateLocalStatus(status) {
  const selected = localModel(elements.model.value);
  if (!selected) return;
  state.connected = engine.ready(selected.id);
  elements.modelCount.textContent = selected.description;
  elements.connect.disabled = status.busy && !loadController;
  elements.connect.textContent = loadController ? "Cancel load" : state.connected ? "Loaded" : "Load model";
  elements.unload.disabled = !engine.worker;
  elements.model.disabled = status.busy;
  elements.clearModels.disabled = status.busy;
  elements.modelProgress.hidden = !loadController;
  if (Number.isFinite(status.progress)) elements.modelProgress.value = status.progress;
  else elements.modelProgress.removeAttribute("value");
  setConnection(status.busy ? "connecting" : state.connected ? "connected" : "idle", status.busy ? status.text : state.connected ? "Ready · WASM" : "Model unloaded", status.text);
  const needleOnly = selected.id === "needle3";
  elements.temperature.disabled = needleOnly; elements.topP.disabled = needleOnly; elements.seed.disabled = needleOnly;
  elements.enableThinking.disabled = true; elements.reasoningEffort.disabled = true;
}

async function connect() {
  if (loadController) { loadController.abort(); return; }
  if (engine.status.busy) { toast("Stop active requests before loading a model."); return; }
  loadController = new AbortController();
  try {
    syncSessionFromForm(); queueSave();
    await engine.load(session().model, { signal: loadController.signal });
  } catch (error) {
    if (error.name !== "AbortError") { toast(error.message, 7000); elements.help.open = true; }
  } finally {
    loadController = null; updateLocalStatus(engine.status);
  }
}

function sessionMeta(value) {
  const count = value.messages.filter((message) => message.role !== "tool").length;
  const stamp = new Date(value.updatedAt);
  const time = Number.isNaN(stamp.valueOf()) ? "" : stamp.toLocaleDateString([], { month: "short", day: "numeric" });
  const context = featureEnabled("contextMeter") ? ` · ~${contextStatsFor(value).tokens.toLocaleString()} tokens` : "";
  return `${count} message${count === 1 ? "" : "s"}${context}${time ? ` · ${time}` : ""}`;
}

function renderSessions() {
  const fragment = document.createDocumentFragment();
  const sorted = [...state.workspace.sessions].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  for (const item of sorted) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "session-item";
    button.dataset.sessionId = item.id;
    if (featureEnabled("parallelSessions")) button.dataset.generating = String(state.requests.has(item.id));
    button.setAttribute("aria-current", String(item.id === state.workspace.activeSessionId));
    const wrapper = document.createElement("span");
    wrapper.className = "session-item-text";
    const title = document.createElement("span");
    title.className = "session-title";
    title.textContent = item.title;
    const meta = document.createElement("span");
    meta.className = "session-meta";
    meta.textContent = sessionMeta(item);
    wrapper.append(title, meta);
    button.append(wrapper);
    fragment.append(button);
  }
  elements.sessions.replaceChildren(fragment);
  elements.sessionCount.textContent = String(state.workspace.sessions.length);
}

function switchSession(id) {
  if (!featureEnabled("parallelSessions") && state.requests.size) { toast("Stop the current generation before switching chats."); return; }
  if (id === state.workspace.activeSessionId) return;
  syncSessionFromForm();
  state.workspace.activeSessionId = id;
  loadSessionIntoForm();
  renderAll();
  updateGenerationControls();
  queueSave();
}

function newSession() {
  if (!featureEnabled("parallelSessions") && state.requests.size) { toast("Stop the current generation before starting another chat."); return; }
  syncSessionFromForm();
  const created = createSession();
  if (featureEnabled("autoMaxTokens")) created.parameters.maxTokens = null;
  state.workspace.sessions.push(created);
  state.workspace.activeSessionId = created.id;
  loadSessionIntoForm();
  renderAll();
  updateGenerationControls();
  queueSave();
  elements.prompt.focus();
}

function renameSession() {
  const current = session();
  const value = window.prompt("Session name", current.title);
  if (value == null || !value.trim()) return;
  current.title = value.trim().slice(0, 120);
  current.titleLocked = true;
  touchSession(current);
  renderSessions();
  queueSave();
}

function deleteSession() {
  if (!featureEnabled("parallelSessions") && state.requests.size) { toast("Stop the current generation before deleting this chat."); return; }
  const current = session();
  if (state.requests.has(current.id)) { toast("Stop this chat's generation before deleting it."); return; }
  if (!window.confirm(`Delete “${current.title}” and its locally stored attachments?`)) return;
  engine.forgetSession(current.id);
  const index = state.workspace.sessions.findIndex((item) => item.id === current.id);
  state.workspace.sessions.splice(index, 1);
  state.contextVersions.delete(current.id);
  state.contextStats.delete(current.id);
  if (!state.workspace.sessions.length) state.workspace.sessions.push(createSession());
  state.workspace.activeSessionId = state.workspace.sessions[Math.max(0, index - 1)]?.id ?? state.workspace.sessions[0].id;
  loadSessionIntoForm();
  renderAll();
  queueSave();
}

function messageMeta(message) {
  const parts = [];
  if (message.state === "streaming") parts.push("streaming");
  if (message.state === "stopped") parts.push("stopped");
  if (message.state === "interrupted") parts.push("interrupted");
  if (message.meta?.durationMs != null) parts.push(`${(message.meta.durationMs / 1_000).toFixed(1)}s`);
  if (message.meta?.usage?.total_tokens != null) parts.push(`${message.meta.usage.total_tokens} tokens`);
  if (message.meta?.finishReason) parts.push(String(message.meta.finishReason));
  if (message.meta?.edited) parts.push("edited");
  return parts.join(" · ");
}

function isCombinedAttachment(attachment) {
  return attachment.text && (attachment.kind === "archive" || /(?:^|[/\\])combined\.md$/i.test(attachment.name));
}

function openCombinedPreview(text) {
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", "Combined Markdown files");
  dialog.style.cssText = "width:min(1100px,94vw);max-width:94vw";
  const close = disclosureButton("Close", () => dialog.close());
  const preview = document.createElement("div");
  preview.append(documentPreviewContent(text, "combined.md", "markdown"));
  dialog.append(close, preview);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog); dialog.showModal();
}

function attachmentCard(attachment) {
  const card = document.createElement("div");
  card.className = "attachment-card";
  if (attachment.kind === "image" && attachment.dataUrl) {
    const image = document.createElement("img");
    image.src = attachment.dataUrl;
    image.alt = "";
    card.append(image);
  }
  const text = document.createElement("span");
  const name = document.createElement("span");
  name.className = "attachment-name";
  name.textContent = attachment.name;
  const meta = document.createElement("span");
  meta.className = "attachment-meta";
  meta.textContent = `${attachment.kind} · ${formatAttachmentSize(attachment.size)}`;
  text.append(name, meta);
  card.append(text);
  if (isCombinedAttachment(attachment)) card.append(disclosureButton("Browse files", () => openCombinedPreview(attachment.text)));
  if (attachment.text) card.append(disclosureButton("Open with the model", () => openAttachmentChat(attachment)));
  return card;
}

function scrapedImageCard(message) {
  const viewed = message.meta?.viewImage;
  if (!viewed?.url) return null;
  const figure = document.createElement("figure");
  figure.className = "scraped-image";
  const media = document.createElement("div");
  media.className = "scraped-image-media";
  const load = () => {
    const image = document.createElement("img");
    image.src = viewed.url;
    image.alt = viewed.alt || viewed.heading || "Scraped image";
    image.referrerPolicy = "no-referrer";
    image.decoding = "async";
    image.loading = "eager";
    media.replaceChildren(image);
    state.approvedImageLoads.add(message.id);
  };
  if (state.approvedImageLoads.has(message.id)) load();
  else {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Load viewed image";
    button.addEventListener("click", load);
    media.append(button);
  }
  const caption = document.createElement("figcaption");
  const label = document.createElement("span");
  label.textContent = `Section ${viewed.section}${viewed.heading ? ` · ${viewed.heading}` : ""} · `;
  const source = document.createElement("a");
  source.href = viewed.sourceUrl || viewed.url;
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  source.textContent = "Source";
  caption.append(label, source);
  figure.append(media, caption);
  return figure;
}

function disclosureButton(label, action, className = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  if (className) button.className = className;
  button.addEventListener("click", action);
  return button;
}

function reasoningDisclosure(message) {
  const details = document.createElement("details");
  details.className = "reasoning";
  details.dataset.viewKey = "reasoning";
  details.open = message.state === "streaming" && !message.content;
  const summary = document.createElement("summary");
  summary.textContent = `Reasoning · ${message.reasoning.length.toLocaleString()} characters`;
  const pre = document.createElement("pre");
  pre.textContent = message.reasoning;
  details.append(summary);
  if (featureEnabled("turnControls") && message.state !== "streaming") {
    const actions = document.createElement("div");
    actions.className = "disclosure-actions";
    actions.append(
      disclosureButton("Copy reasoning", async () => {
        try { await copyText(message.reasoning); toast("Reasoning copied"); }
        catch (error) { toast(error instanceof Error ? error.message : "Copy failed"); }
      }),
      disclosureButton("Edit reasoning", () => openEdit(message.id, "reasoning")),
    );
    details.append(actions);
  }
  details.append(pre);
  return details;
}

function toolCallText(call) {
  try {
    return JSON.stringify({ name: call.function.name, arguments: parseToolArguments(call.function.arguments) }, null, 2);
  } catch {
    return JSON.stringify({ name: call.function.name, arguments: call.function.arguments }, null, 2);
  }
}

function toolCallDisclosure(message, call, callIndex) {
  const details = document.createElement("details");
  details.className = "tool-call";
  details.dataset.viewKey = `tool-${callIndex}`;
  const summary = document.createElement("summary");
  summary.textContent = `Tool request · ${call.function.name || "pending"}`;
  const pre = document.createElement("pre");
  pre.textContent = toolCallText(call);
  details.append(summary);
  if (featureEnabled("turnControls") && message.state !== "streaming") {
    const actions = document.createElement("div");
    actions.className = "disclosure-actions";
    actions.append(
      disclosureButton("Copy request", async () => {
        try { await copyText(pre.textContent); toast("Tool request copied"); }
        catch (error) { toast(error instanceof Error ? error.message : "Copy failed"); }
      }),
      disclosureButton("Edit request", () => openEdit(message.id, "tool", callIndex)),
      disclosureButton("Delete request", () => deleteToolCall(message.id, callIndex), "danger"),
    );
    details.append(actions);
  }
  details.append(pre);
  return details;
}

function latestContinuableAssistant(current) {
  const index = current.messages.findLastIndex((message) => message.role === "assistant");
  if (index < 0) return null;
  if (current.messages.slice(index + 1).some((message) => message.role === "user" || message.role === "assistant")) return null;
  return current.messages[index];
}

function updatePreformattedText(pre, value) {
  if (pre.textContent === value) return;
  const scrollTop = pre.scrollTop;
  const scrollLeft = pre.scrollLeft;
  const followsTail = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 48;
  pre.textContent = value;
  pre.scrollLeft = scrollLeft;
  pre.scrollTop = followsTail ? pre.scrollHeight : scrollTop;
}

function renderMessage(message, renderContext) {
  const { current, attachmentMap, resourceMap, compactionByMessage, latestContinuableId } = renderContext;
  const resource = (featureEnabled("compaction") || featureEnabled("readTools")) && message.meta?.resourceId
    ? resourceMap.get(message.meta.resourceId)
    : null;
  const article = document.createElement("article");
  article.className = "message";
  article.dataset.messageId = message.id;
  article.dataset.role = message.role;
  article.dataset.state = message.state;
  const compaction = compactionByMessage.get(message.id);
  if (compaction) {
    article.dataset.compactionId = compaction.id;
    article.style.setProperty("--compaction-color", compactionColor(compaction));
  }

  const header = document.createElement("header");
  header.className = "message-header";
  const role = document.createElement("span");
  role.className = "message-role";
  role.textContent = message.role === "tool" ? `tool${message.name ? ` · ${message.name}` : ""}` : message.role;
  const metadata = document.createElement("span");
  metadata.className = "message-meta";
  metadata.textContent = messageMeta(message);
  const actions = document.createElement("span");
  actions.className = "message-actions";

  if (message.role === "assistant" && message.content && message.state !== "streaming") {
    actions.append(disclosureButton("Speak", () => speech.speak(message.content)));
  }

  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy";
  copy.disabled = !message.content;
  copy.addEventListener("click", async () => {
    try { await copyText(message.content); toast("Message copied"); }
    catch (error) { toast(error instanceof Error ? error.message : "Copy failed"); }
  });
  actions.append(copy);

  if ((featureEnabled("streamRecovery") || featureEnabled("autoContinue"))
      && message.role === "assistant"
      && message.state !== "streaming"
      && latestContinuableId === message.id) {
    const resume = document.createElement("button");
    resume.type = "button";
    resume.textContent = "Continue";
    resume.addEventListener("click", () => continueMessage(message.id));
    actions.append(resume);
  }
  if (message.role === "assistant" && message.state !== "streaming" && fencedBlocks(message.content).length
      && (featureEnabled("richMarkdown") || featureEnabled("advancedLint"))) {
    actions.append(disclosureButton("Lint", () => repairMessage(message.id, article)));
    if (typeof message.meta?.lintPreviousContent === "string") actions.append(disclosureButton("Undo lint", () => {
      if (requestFor(current.id)) return;
      message.content = message.meta.lintPreviousContent;
      delete message.meta.lintPreviousContent;
      message.updatedAt = new Date().toISOString();
      touchSession(current); renderAll(); queueSave();
    }));
  }

  if ((message.role === "user" || message.role === "assistant" || (message.role === "tool" && featureEnabled("turnControls")))
      && message.state !== "streaming") {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => openEdit(message.id));
    actions.append(edit);
  }
  if (message.state !== "streaming") {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "Delete";
    remove.className = "danger";
    remove.addEventListener("click", () => deleteMessage(message.id));
    actions.append(remove);
  }
  header.append(role, metadata, actions);
  article.append(header);

  if (message.reasoning) article.append(reasoningDisclosure(message));

  for (const [callIndex, call] of (message.toolCalls ?? []).entries()) {
    article.append(toolCallDisclosure(message, call, callIndex));
  }

  const body = document.createElement("div");
  body.className = "message-body";
  if (resource?.sections.length === 1) body.id = resourceSectionAnchor(resource.id, 0);
  const displayedContent = resource ? resourceIndex(resource) : message.content;
  const contextRead = message.role === "tool" && message.name === CONTEXT_TOOL_NAME && message.state !== "streaming";
  let bodyRendered = false;
  const renderBody = () => {
    if (bodyRendered) return;
    bodyRendered = true;
    if (displayedContent) {
      if (message.state === "streaming") {
        const streaming = document.createElement("p");
        streaming.className = "streaming-content";
        streaming.textContent = displayedContent;
        body.append(streaming);
      } else if (message.role === "assistant" || message.role === "tool") {
        body.append(renderMarkdown(displayedContent, {
          rich: featureEnabled("richMarkdown") && message.state !== "streaming",
          diagrams: message.state !== "streaming",
          advancedLint: featureEnabled("advancedLint"),
          onCodeAction: message.role === "assistant" ? (blockId) => repairMessage(message.id, article, { blockId }) : null,
          onReplace: message.role === "assistant" ? editorReplacement() : null,
          onCopy: (ok, error) => toast(ok ? "Code copied" : error?.message ?? "Copy failed"),
        }));
      } else {
        const paragraph = document.createElement("p");
        paragraph.style.whiteSpace = "pre-wrap";
        paragraph.textContent = message.content;
        body.append(paragraph);
      }
    } else if (message.state === "streaming") {
      const waiting = document.createElement("p");
      waiting.className = "hint";
      waiting.textContent = message.reasoning ? "Waiting for final answer…" : message.toolCalls?.length ? "Preparing tool call…" : "Waiting for model…";
      body.append(waiting);
    }
  };
  if (contextRead) {
    const disclosure = document.createElement("details");
    disclosure.className = "context-read";
    disclosure.dataset.viewKey = "context-read";
    const summary = document.createElement("summary");
    summary.textContent = `Context read · ${message.content.length.toLocaleString()} characters`;
    disclosure.append(summary, body);
    disclosure.addEventListener("toggle", () => { if (disclosure.open) renderBody(); });
    disclosure.renderDeferredContent = renderBody;
    article.append(disclosure);
  } else {
    renderBody();
    article.append(body);
  }

  const viewedImage = state.workspace.integrations.localTools.images ? scrapedImageCard(message) : null;
  if (!resource && message.state !== "streaming" && parseCombinedMarkdown(message.content)) {
    article.append(disclosureButton("Browse files", () => openCombinedPreview(message.content)));
  }
  if (viewedImage) article.append(viewedImage);

  if (resource && resource.sections.length > 1) {
    const list = document.createElement("div");
    list.className = "resource-sections";
    resource.sections.forEach((section, index) => {
      const details = document.createElement("details");
      details.dataset.viewKey = `resource-${resource.id}-${index}`;
      details.id = resourceSectionAnchor(resource.id, index);
      const summary = document.createElement("summary");
      const sectionMeta = resourceSectionMeta(resource, index);
      const tags = sectionMeta.tags.length ? ` · ${sectionMeta.tags.join(", ")}` : "";
      const images = sectionMeta.images.length ? ` · ${sectionMeta.images.length} image${sectionMeta.images.length === 1 ? "" : "s"}` : "";
      summary.textContent = `Section ${index + 1} · ${section.length.toLocaleString()} characters${tags}${images}`;
      const content = document.createElement("div");
      content.className = "message-body";
      details.append(summary, content);
      let rendered = false;
      const renderSection = () => {
        if (rendered) return;
        rendered = true;
        content.append(renderMarkdown(section, { rich: featureEnabled("richMarkdown"), diagrams: false, onCopy: (ok) => ok && toast("Code copied") }));
      };
      details.addEventListener("toggle", () => { if (details.open) renderSection(); });
      details.renderDeferredContent = renderSection;
      list.append(details);
    });
    article.append(list);
  }

  const attachments = (message.attachments ?? []).map((id) => attachmentMap.get(id)).filter(Boolean);
  if (attachments.length) {
    const list = document.createElement("div");
    list.className = "message-attachments";
    for (const attachment of attachments) list.append(attachmentCard(attachment));
    article.append(list);
  }

  if (message.error) {
    const error = document.createElement("p");
    error.className = "message-error";
    error.textContent = message.error;
    article.append(error);
  }
  return article;
}

function compactionColor(compaction) {
  let hash = 2166136261;
  for (const character of String(compaction.id)) {
    hash ^= character.codePointAt(0);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `hsl(${hash % 360} 72% 62%)`;
}

function renderCompactionSummary(compaction) {
  const article = document.createElement("article");
  article.className = "message compaction-summary";
  article.dataset.compactionSummary = compaction.id;
  article.style.setProperty("--compaction-color", compactionColor(compaction));
  const header = document.createElement("header");
  header.className = "message-header";
  const role = document.createElement("span");
  role.className = "message-role";
  role.textContent = compaction.mode === "soft" ? "Soft context index" : "Normal context summary";
  const metadata = document.createElement("span");
  metadata.textContent = `${compaction.messageIds.length} original entries · ${compaction.id}`;
  const actions = document.createElement("span");
  actions.className = "message-actions";
  actions.append(disclosureButton("Restore group", () => restoreCompaction(compaction.id)));
  header.append(role, metadata, actions);
  const body = document.createElement("div");
  body.className = "message-body";
  body.append(renderMarkdown(compaction.summary, {
    rich: featureEnabled("richMarkdown"),
    diagrams: false,
    onCopy: (ok, error) => toast(ok ? "Code copied" : error?.message ?? "Copy failed"),
  }));
  if (compaction.searchTerms?.length) {
    const search = document.createElement("details");
    search.className = "compaction-search-values";
    const summary = document.createElement("summary");
    summary.textContent = `${compaction.searchTerms.length} searchable values`;
    const terms = document.createElement("p");
    terms.textContent = compaction.searchTerms.join(", ");
    search.append(summary, terms);
    body.append(search);
  }
  article.append(header, body);
  return article;
}

function renderMessages() {
  if (state.renderTimer) window.clearTimeout(state.renderTimer);
  if (state.renderFrame) window.cancelAnimationFrame(state.renderFrame);
  state.renderTimer = 0;
  state.renderFrame = 0;
  state.renderTarget = null;
  const current = session();
  const distance = elements.messages.scrollHeight - elements.messages.scrollTop - elements.messages.clientHeight;
  const preserveScroll = featureEnabled("stableScroll");
  const follow = preserveScroll
    ? distance < 140
    : distance < 140 || current.messages.some((message) => message.state === "streaming");
  const previousScrollTop = elements.messages.scrollTop;
  const disclosureState = new Map();
  if (preserveScroll) {
    for (const article of elements.messages.querySelectorAll("article[data-message-id]")) {
      for (const details of article.querySelectorAll("details[data-view-key]")) {
        const pre = details.querySelector("pre");
        disclosureState.set(`${article.dataset.messageId}:${details.dataset.viewKey}`, {
          open: details.open,
          scrollTop: pre?.scrollTop ?? 0,
          scrollLeft: pre?.scrollLeft ?? 0,
        });
      }
    }
  }
  const fragment = document.createDocumentFragment();
  if (!current.messages.length) {
    elements.empty.hidden = false;
    fragment.append(elements.empty);
  } else {
    elements.empty.hidden = true;
    const activeCompactions = activeCompactionsFor(current);
    const messageIndexes = new Map(current.messages.map((message, index) => [message.id, index]));
    const compactionByMessage = new Map();
    for (const compaction of activeCompactions) {
      for (const id of compaction.messageIds) compactionByMessage.set(id, compaction);
    }
    const renderContext = {
      current,
      attachmentMap: new Map(current.attachments.map((item) => [item.id, item])),
      resourceMap: new Map(current.resources.map((item) => [item.id, item])),
      compactionByMessage,
      latestContinuableId: latestContinuableAssistant(current)?.id ?? "",
    };
    const summariesAt = new Map();
    for (const compaction of activeCompactions) {
      const indexes = compaction.messageIds.map((id) => messageIndexes.get(id)).filter((index) => index != null);
      if (!indexes.length) continue;
      const last = Math.max(...indexes);
      const list = summariesAt.get(last) ?? [];
      list.push(compaction);
      summariesAt.set(last, list);
    }
    current.messages.forEach((message, index) => {
      fragment.append(renderMessage(message, renderContext));
      for (const compaction of summariesAt.get(index) ?? []) fragment.append(renderCompactionSummary(compaction));
    });
  }
  elements.messages.replaceChildren(fragment);
  if (preserveScroll) {
    for (const article of elements.messages.querySelectorAll("article[data-message-id]")) {
      for (const details of article.querySelectorAll("details[data-view-key]")) {
        const saved = disclosureState.get(`${article.dataset.messageId}:${details.dataset.viewKey}`);
        if (!saved) continue;
        details.open = saved.open;
        if (saved.open) details.renderDeferredContent?.();
        const pre = details.querySelector("pre");
        if (pre) { pre.scrollTop = saved.scrollTop; pre.scrollLeft = saved.scrollLeft; }
      }
    }
  }
  const visible = current.messages.filter((message) => message.role !== "tool").length;
  elements.stats.textContent = `${visible} message${visible === 1 ? "" : "s"}`;
  if (follow) elements.messages.scrollTop = elements.messages.scrollHeight;
  else if (preserveScroll) elements.messages.scrollTop = previousScrollTop;
  if (featureEnabled("contextMeter") || featureEnabled("compaction")) {
    renderContextMeter();
    state.lastContextRenderAt = performance.now();
  }
}

function activeCompactionsFor(current) {
  if (!featureEnabled("compaction")) return [];
  return (current.compactions ?? []).filter((item) => item.active);
}

function activeCompactionFor(current) {
  return activeCompactionsFor(current).at(-1) ?? null;
}

function compactedMessageIds(current) {
  return new Set(activeCompactionsFor(current).flatMap((item) => item.messageIds ?? []));
}

function projectionOptions(current, imageOverrides = new Map(), reasoningMessageIds = new Set()) {
  const compactions = activeCompactionsFor(current);
  const resourceIndexes = featureEnabled("compaction")
    ? new Map((current.resources ?? []).map((resource) => [resource.id, resourceIndex(resource)]))
    : new Map();
  return {
    imageOverrides,
    resourceIndexes,
    reasoningMessageIds,
    compactedMessageIds: [...new Set(compactions.flatMap((item) => item.messageIds ?? []))],
    compactionEnvelope: compactionEnvelopes(compactions, current.messages),
    preserveToolReasoning: featureEnabled("streamRecovery"),
  };
}

function projectedMessages(current, imageOverrides = new Map(), reasoningMessageIds = new Set()) {
  const system = [current.systemPrompt, state.workspace.integrations.rawWeb.enabled ? rawWebInstructions(state.workspace.integrations.rawWeb.index) : ""].filter(Boolean).join("\n\n");
  return apiMessages(current.messages, system, current.attachments, projectionOptions(current, imageOverrides, reasoningMessageIds));
}

function streamingContextParts(message) {
  if (message?.role !== "assistant" || message.state !== "streaming") return null;
  return [
    message.content || "",
    message.toolCalls?.length && featureEnabled("streamRecovery") ? message.reasoning || "" : "",
    ...(message.toolCalls ?? []).flatMap((call) => [
      call.id || "",
      call.function?.name || "",
      call.function?.arguments || "",
    ]),
  ];
}

function contextStatsFor(current) {
  const version = state.contextVersions.get(current.id) ?? 0;
  const last = current.messages.at(-1) ?? null;
  const stableKey = `${version}:${current.messages.length}:${last?.id ?? ""}:${last?.state ?? ""}`;
  const liveParts = streamingContextParts(last);
  const liveLengths = liveParts?.map((part) => part.length) ?? [];
  const cached = state.contextStats.get(current.id);
  if (cached?.stableKey === stableKey) {
    if (!liveParts || liveLengths.every((length, index) => length === cached.liveLengths[index])) return cached.stats;
    if (liveLengths.some((length, index) => length < (cached.liveLengths[index] ?? 0))) {
      state.contextStats.delete(current.id);
      return contextStatsFor(current);
    }
    const addedTokens = liveParts.reduce((total, part, index) => (
      total + estimateTokens(part.slice(cached.liveLengths[index] ?? 0))
    ), 0);
    const estimatedTokens = Math.max(0, cached.stats.estimatedTokens + addedTokens);
    const activeCompaction = activeCompactionsFor(current).length > 0;
    const tokens = activeCompaction
      ? estimatedTokens
      : Math.max(estimatedTokens, cached.stats.recordedTokens ?? 0);
    cached.liveLengths = liveLengths;
    cached.stats = {
      ...cached.stats,
      tokens,
      estimatedTokens,
      percent: Math.min(999, (tokens / cached.stats.contextWindow) * 100),
    };
    return cached.stats;
  }
  const stats = sessionContextStats(current, projectedMessages(current));
  state.contextStats.set(current.id, { stableKey, liveLengths, stats });
  return stats;
}

function renderContextMeter() {
  if (!featureEnabled("contextMeter") && !featureEnabled("compaction")) return;
  const current = session();
  const stats = contextStatsFor(current);
  const shown = Math.min(100, Math.round(stats.percent));
  elements.contextRing.style.setProperty("--context", `${shown}%`);
  elements.contextPercent.textContent = `${shown}%`;
  elements.contextMeter.title = `${stats.tokens.toLocaleString()} estimated tokens of ${stats.contextWindow.toLocaleString()} · open context controls`;
}

function maybeOfferCompaction(current) {
  if (!featureEnabled("compaction")) return;
  const stats = contextStatsFor(current);
  if (stats.percent < 80 || current.contextOfferAt === current.messages.length) return;
  current.contextOfferAt = current.messages.length;
  if (current.id === session().id) toast(`Context is about ${Math.round(stats.percent)}% full. Open the context ring to choose Soft or Normal compaction.`, 7_000);
}

function renderStreamingMessage(target) {
  const current = session();
  if (!target || target.sessionId !== current.id) return;
  const message = current.messages.find((item) => item.id === target.messageId);
  const existing = elements.messages.querySelector(`article[data-message-id="${CSS.escape(target.messageId)}"]`);
  if (!message || !existing) { renderMessages(); return; }

  const distance = elements.messages.scrollHeight - elements.messages.scrollTop - elements.messages.clientHeight;
  const preserveScroll = featureEnabled("stableScroll");
  const follow = preserveScroll ? distance < 140 : true;
  const previousScrollTop = elements.messages.scrollTop;
  existing.dataset.state = message.state;
  const metadata = existing.querySelector(".message-meta");
  if (metadata) metadata.textContent = messageMeta(message);
  const body = existing.querySelector(":scope > .message-body");

  if (message.reasoning) {
    let details = existing.querySelector('details[data-view-key="reasoning"]');
    if (!details) {
      details = reasoningDisclosure(message);
      existing.insertBefore(details, body);
    } else {
      details.querySelector("summary").textContent = `Reasoning · ${message.reasoning.length.toLocaleString()} characters`;
      updatePreformattedText(details.querySelector("pre"), message.reasoning);
    }
  }

  for (const [callIndex, call] of (message.toolCalls ?? []).entries()) {
    let details = existing.querySelector(`details[data-view-key="tool-${callIndex}"]`);
    if (!details) {
      details = toolCallDisclosure(message, call, callIndex);
      existing.insertBefore(details, body);
      continue;
    }
    details.querySelector("summary").textContent = `Tool request · ${call.function.name || "pending"}`;
    let argumentsText;
    argumentsText = toolCallText(call);
    updatePreformattedText(details.querySelector("pre"), argumentsText);
  }

  if (message.content) {
    let streaming = body.querySelector(".streaming-content");
    if (!streaming) {
      streaming = document.createElement("p");
      streaming.className = "streaming-content";
      body.replaceChildren(streaming);
    }
    if (streaming.textContent !== message.content) streaming.textContent = message.content;
  } else {
    let waiting = body.querySelector(".hint");
    if (!waiting) {
      waiting = document.createElement("p");
      waiting.className = "hint";
      body.replaceChildren(waiting);
    }
    waiting.textContent = message.reasoning ? "Waiting for final answer…" : message.toolCalls?.length ? "Preparing tool call…" : "Waiting for model…";
  }

  if (follow) elements.messages.scrollTop = elements.messages.scrollHeight;
  else elements.messages.scrollTop = previousScrollTop;

  if ((featureEnabled("contextMeter") || featureEnabled("compaction"))
      && performance.now() - state.lastContextRenderAt >= 500) {
    renderContextMeter();
    state.lastContextRenderAt = performance.now();
  }
}

function scheduleRender(current, message) {
  state.renderTarget = { sessionId: current.id, messageId: message.id };
  if (state.renderTimer || state.renderFrame) return;
  state.renderTimer = window.setTimeout(() => {
    state.renderTimer = 0;
    state.renderFrame = window.requestAnimationFrame(() => {
      state.renderFrame = 0;
      const target = state.renderTarget;
      state.renderTarget = null;
      renderStreamingMessage(target);
    });
  }, 32);
}

function renderPendingAttachments() {
  const current = session();
  const map = new Map(current.attachments.map((item) => [item.id, item]));
  const fragment = document.createDocumentFragment();
  for (const id of current.pendingAttachmentIds) {
    const attachment = map.get(id);
    if (!attachment) continue;
    const chip = document.createElement("span");
    chip.className = "attachment-chip";
    const label = document.createElement("span");
    label.textContent = attachment.name;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `Remove ${attachment.name}`);
    remove.addEventListener("click", () => removePendingAttachment(id));
    chip.append(label);
    if (isCombinedAttachment(attachment)) chip.append(disclosureButton("Browse files", () => openCombinedPreview(attachment.text)));
    chip.append(remove);
    fragment.append(chip);
  }
  elements.pendingAttachments.replaceChildren(fragment);
}

function renderMcpList() {
  const fragment = document.createDocumentFragment();
  for (const server of state.workspace.integrations.mcpServers) {
    const card = document.createElement("div");
    card.className = "mcp-card";
    const head = document.createElement("div");
    head.className = "mcp-card-head";
    const enabled = document.createElement("input");
    enabled.type = "checkbox";
    enabled.checked = server.enabled;
    enabled.dataset.action = "toggle";
    enabled.dataset.serverId = server.id;
    enabled.setAttribute("aria-label", `Enable ${server.name}`);
    const name = document.createElement("strong");
    name.textContent = server.name;
    head.append(enabled, name);
    const detail = document.createElement("p");
    detail.className = "hint";
    const runtime = state.mcpStatus.get(server.id);
    detail.textContent = runtime?.message || `${server.tools.length} cached tool${server.tools.length === 1 ? "" : "s"} · not connected`;
    const url = document.createElement("p");
    url.className = "hint";
    url.textContent = server.url;
    const actions = document.createElement("div");
    actions.className = "mcp-card-actions";
    const connectButton = document.createElement("button");
    connectButton.type = "button";
    connectButton.dataset.action = "connect";
    connectButton.dataset.serverId = server.id;
    connectButton.textContent = state.mcpConnections.has(server.id) ? "Reconnect" : "Connect";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.dataset.action = "remove";
    remove.dataset.serverId = server.id;
    remove.textContent = "Remove";
    actions.append(connectButton, remove);
    card.append(head, detail, url, actions);
    fragment.append(card);
  }
  if (!state.workspace.integrations.mcpServers.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "No MCP endpoints configured.";
    fragment.append(empty);
  }
  elements.mcpList.replaceChildren(fragment);
}

function updateToolCount() {
  const count = openAiTools(state.workspace.integrations, state.mcpConnections, { resources: session().resources }).length;
  elements.toolCount.textContent = `${count} browser tool${count === 1 ? "" : "s"}`;
}

function renderAll() {
  applyFeatureVisibility();
  renderSessions();
  renderPendingAttachments();
  renderMcpList();
  updateToolCount();
  renderMessages();
  elements.undo.disabled = !featureEnabled("undoDelete") || !(session().undo?.length);
  updateGenerationControls();
}

const MESSAGE_RENDER_FEATURES = new Set([
  "streamRecovery",
  "autoContinue",
  "advancedLint",
  "richMarkdown",
  "compaction",
  "imageReads",
  "readTools",
  "turnControls",
]);

function refreshFeatureChanges(changed) {
  if (changed.includes("advancedLint") && !featureEnabled("advancedLint")) clearAdvancedLint();
  applyFeatureVisibility();
  if (changed.some((key) => key === "compaction" || key === "streamRecovery")) {
    for (const current of state.workspace.sessions) invalidateContextStats(current);
  }
  if (changed.some((key) => key === "contextMeter" || key === "parallelSessions")) renderSessions();
  if (changed.some((key) => MESSAGE_RENDER_FEATURES.has(key))) renderMessages();
  else if (changed.some((key) => key === "contextMeter" || key === "compaction")) renderContextMeter();
  updateToolCount();
  updateGenerationControls();
  if (elements.contextDialog.open && changed.some((key) => ["contextMeter", "compaction", "transcriptNavigator", "richMarkdown"].includes(key))) {
    renderContextDialog();
  }
  if (elements.workspaceDialog.open && changed.some((key) => ["readTools", "writeTools", "todoTool", "richMarkdown"].includes(key))) {
    renderWorkspaceDialog();
  }
}

function pruneAttachments(current) {
  const used = new Set(current.pendingAttachmentIds);
  for (const message of current.messages) for (const id of message.attachments ?? []) used.add(id);
  current.attachments = current.attachments.filter((attachment) => used.has(attachment.id));
}

function removePendingAttachment(id) {
  const current = session();
  current.pendingAttachmentIds = current.pendingAttachmentIds.filter((value) => value !== id);
  pruneAttachments(current);
  touchSession(current);
  renderPendingAttachments();
  queueSave();
}

async function addAttachments(files) {
  const target = session();
  if (!files.length) return;
  elements.attach.disabled = true;
  elements.attachmentStatus.hidden = false;
  try {
    for (const file of files) {
      elements.attachmentStatus.textContent = `Preparing ${file.name}…`;
      const attachment = await prepareAttachment(file, {
        onProgress: (message) => { elements.attachmentStatus.textContent = message; },
      });
      target.attachments.push(attachment);
      target.pendingAttachmentIds.push(attachment.id);
      touchSession(target);
      if (target.id === session().id) renderPendingAttachments();
      queueSave();
    }
    toast(`${files.length} file${files.length === 1 ? "" : "s"} attached`);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not prepare attachment.", 5_000);
  } finally {
    elements.attachmentStatus.hidden = true;
    elements.attachmentStatus.textContent = "";
    elements.attach.disabled = false;
    elements.attachmentFiles.value = "";
  }
}

function requestBody(model, messages, parameters, tools) {
  const body = {
    model,
    messages,
    temperature: parameters.temperature,
    top_p: parameters.topP,
    chat_template_kwargs: { enable_thinking: parameters.enableThinking },
    context_window: parameters.contextWindow,
  };
  if (parameters.maxTokens != null) body.max_tokens = parameters.maxTokens;
  if (parameters.seed != null) body.seed = parameters.seed;
  if (parameters.reasoningEffort) body.reasoning_effort = parameters.reasoningEffort;
  if (tools.length) {
    body.tools = tools;
    body.tool_choice = "auto";
  }
  return body;
}

function resourceImageSelection(current, args) {
  const resource = current.resources.find((item) => item.id === args.resource_id);
  if (!resource) throw new Error(`Resource ${args.resource_id || "(missing id)"} was not found.`);
  let sectionNumber = Math.trunc(Number(args.section));
  if (!sectionNumber && typeof args.url === "string") {
    const located = resource.sections.findIndex((_section, index) => resourceSectionImage(resource, index, args.url));
    if (located >= 0) sectionNumber = located + 1;
  }
  if (sectionNumber < 1 || sectionNumber > resource.sections.length) {
    throw new Error(`Resource ${resource.id} has sections 1-${resource.sections.length}.`);
  }
  const meta = resourceSectionMeta(resource, sectionNumber - 1);
  const image = resourceSectionImage(resource, sectionNumber - 1, args.url);
  if (!image) throw new Error(`The requested image is not present in ${resource.id} section ${sectionNumber}.`);
  return {
    resource,
    section: sectionNumber,
    heading: meta.heading,
    tags: meta.tags,
    excerpt: resource.sections[sectionNumber - 1].replace(/\s+/g, " ").trim().slice(0, 320),
    image,
    sourceUrl: image.sourceUrl || meta.sourceUrl || resource.sourceUrl || image.url,
  };
}

function renderToolApprovalContext(call, current) {
  elements.toolDialogContext.hidden = true;
  elements.toolDialogContext.replaceChildren();
  if (call.function.name !== VIEW_IMAGE_TOOL_NAME) return;
  try {
    const selected = resourceImageSelection(current, parseToolArguments(call.function.arguments));
    const sourceLine = document.createElement("p");
    sourceLine.append("Source: ");
    const source = document.createElement("a");
    source.href = selected.sourceUrl;
    source.target = "_blank";
    source.rel = "noopener noreferrer";
    source.textContent = selected.sourceUrl;
    sourceLine.append(source);
    const subsection = document.createElement("p");
    subsection.textContent = `Subsection: section ${selected.section}/${selected.resource.sections.length}${selected.heading ? ` · ${selected.heading}` : ""}${selected.tags.length ? ` · ${selected.tags.join(", ")}` : ""}`;
    const excerpt = document.createElement("blockquote");
    excerpt.textContent = selected.excerpt || "(empty section)";
    elements.toolDialogContext.append(sourceLine, subsection, excerpt);
  } catch (error) {
    const invalid = document.createElement("p");
    invalid.className = "message-error";
    invalid.textContent = error instanceof Error ? error.message : String(error);
    elements.toolDialogContext.append(invalid);
  }
  elements.toolDialogContext.hidden = false;
}

function approveToolCall(call, signal, current) {
  if (state.workspace.integrations.approval === "always") return Promise.resolve(true);
  const show = () => new Promise((resolve) => {
    if (signal?.aborted) { resolve(false); return; }
    elements.toolDialogName.textContent = call.function.name;
    try { elements.toolDialogArguments.textContent = JSON.stringify(parseToolArguments(call.function.arguments), null, 2); }
    catch { elements.toolDialogArguments.textContent = call.function.arguments; }
    renderToolApprovalContext(call, current);
    elements.toolDialog.returnValue = "";
    const close = () => {
      signal?.removeEventListener("abort", abort);
      resolve(elements.toolDialog.returnValue === "allow");
    };
    const abort = () => {
      if (elements.toolDialog.open) elements.toolDialog.close("deny");
      else resolve(false);
    };
    elements.toolDialog.addEventListener("close", close, { once: true });
    signal?.addEventListener("abort", abort, { once: true });
    elements.toolDialog.showModal();
  });
  const queued = state.approvalTail.then(show, show);
  state.approvalTail = queued.catch(() => false);
  return queued;
}

function todoMarkdown(current) {
  if (!current.todos.length) return "The TODO checklist is empty.";
  return current.todos.map((item) => `- [${item.done ? "x" : " "}] ${item.text} <!-- ${item.id} -->`).join("\n");
}

function receiptKey(current, documentValue) {
  return `${current.id}:${documentValue.id}`;
}

function findDocument(current, name) {
  const normalized = String(name || "").trim().toLowerCase();
  return current.documents.find((item) => item.name.toLowerCase() === normalized) ?? null;
}

function responseDocumentDraft(current, call) {
  const request = [...current.messages].reverse().find((message) => (
    message.role === "assistant" && message.toolCalls?.some((candidate) => candidate.id === call?.id)
  ));
  if (!request) throw new Error("The response-backed PUT could not locate its assistant tool-call turn.");
  return documentDraftFromResponse(request.content);
}

function executeBrowserTool(current, name, args, call = null) {
  if (name === VIEW_IMAGE_TOOL_NAME) {
    const selected = resourceImageSelection(current, args);
    return {
      content: `Rendered image from ${selected.resource.name}, section ${selected.section}.\n\nImage: ${selected.image.url}\nSource: ${selected.sourceUrl}`,
      meta: {
        viewImage: {
          url: selected.image.url,
          alt: selected.image.alt,
          sourceUrl: selected.sourceUrl,
          resourceId: selected.resource.id,
          section: selected.section,
          heading: selected.heading,
        },
      },
    };
  }

  if (name === RESOURCE_SEARCH_TOOL_NAME) {
    const resource = current.resources.find((item) => item.id === args.resource_id);
    if (!resource) throw new Error(`Resource ${args.resource_id || "(missing id)"} was not found.`);
    if (!resource.readSections?.length) throw new Error(`Read a section of ${resource.id} with context_read before searching it.`);
    return resourceSearchMarkdown(resource, args.query);
  }

  if (name === TODO_TOOL_NAME) {
    const action = args.action || "list";
    if (action === "list") return todoMarkdown(current);
    if (action === "add") {
      if (!String(args.text || "").trim()) throw new Error("todo_update add requires text.");
      current.todos.push({ id: messageId("todo"), text: String(args.text).trim(), done: args.done === true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    } else {
      const item = current.todos.find((candidate) => candidate.id === args.id);
      if (!item) throw new Error(`TODO ${args.id || "(missing id)"} was not found.`);
      if (action === "remove") current.todos = current.todos.filter((candidate) => candidate.id !== item.id);
      else if (action === "set") {
        if (typeof args.text === "string" && args.text.trim()) item.text = args.text.trim();
        if (typeof args.done === "boolean") item.done = args.done;
        item.updatedAt = new Date().toISOString();
      } else throw new Error(`Unknown TODO action ${action}.`);
    }
    touchSession(current);
    queueSave();
    if (current.id === session().id) renderWorkspaceDialog();
    return todoMarkdown(current);
  }

  if (name === CONTEXT_TOOL_NAME) {
    if (args.kind === "timeline") return timelineMarkdown(current);
    if (args.kind === "message" || args.kind === "reasoning") {
      const message = current.messages.find((item) => item.id === args.id);
      if (!message) throw new Error(`Message ${args.id || "(missing id)"} was not found.`);
      if (args.kind === "reasoning") return message.reasoning || "This message has no stored reasoning.";
      const resource = message.meta?.resourceId ? current.resources.find((item) => item.id === message.meta.resourceId) : null;
      if (resource) return resourceIndex(resource);
      return JSON.stringify({
        id: message.id,
        role: message.role,
        content: message.content,
        ...(message.reasoning ? { reasoningAvailable: true } : {}),
        ...(message.name ? { tool: message.name } : {}),
        state: message.state,
      }, null, 2);
    }
    if (args.kind === "compaction") {
      const compaction = current.compactions.find((item) => item.id === args.id) ?? activeCompactionFor(current);
      if (!compaction) throw new Error("No matching compaction exists.");
      return `${compactionEnvelope(compaction, current.messages)}\n\nExact entries are available individually with context_read kind=message.`;
    }
    if (args.kind === "resource") {
      const resource = current.resources.find((item) => item.id === args.id);
      if (!resource) throw new Error(`Resource ${args.id || "(missing id)"} was not found.`);
      const section = Math.trunc(Number(args.section) || 1);
      if (section < 1 || section > resource.sections.length) throw new Error(`Resource ${resource.id} has sections 1-${resource.sections.length}.`);
      const readCount = resource.readSections?.length ?? 0;
      markResourceSectionRead(resource, section - 1);
      if (resource.readSections.length !== readCount) {
        touchSession(current);
        queueSave();
        if (current.id === session().id) updateToolCount();
      }
      return resourceSectionText(resource, section - 1);
    }
    throw new Error(`Unsupported context kind ${args.kind}.`);
  }

  const instructions = name === READ_INSTRUCTIONS_TOOL_NAME || name === PUT_INSTRUCTIONS_TOOL_NAME;
  if (name === READ_DOCUMENT_TOOL_NAME || name === READ_INSTRUCTIONS_TOOL_NAME) {
    const documentValue = findDocument(current, instructions ? "instructions.md" : args.name);
    if (!documentValue) return `${instructions ? "instructions.md" : args.name} does not exist yet.`;
    state.readReceipts.set(receiptKey(current, documentValue), documentValue.revision);
    return hashlineDocument(documentValue);
  }
  if (name === PUT_DOCUMENT_TOOL_NAME || name === PUT_INSTRUCTIONS_TOOL_NAME) {
    const documentName = instructions ? "instructions.md" : args.name;
    if (!String(documentName || "").trim()) throw new Error("put_document requires a document name.");
    const writeArgs = args.from_response === true
      ? { ...args, content: responseDocumentDraft(current, call) }
      : args;
    const existing = findDocument(current, documentName);
    const next = putBrowserDocument(existing, { ...writeArgs, name: documentName }, {
      readRevision: existing ? state.readReceipts.get(receiptKey(current, existing)) : null,
      requireRead: state.workspace.integrations.requireRead,
      actor: "model",
    });
    if (existing) current.documents.splice(current.documents.indexOf(existing), 1, next);
    else current.documents.push(next);
    state.readReceipts.delete(receiptKey(current, next));
    touchSession(current);
    queueSave();
    if (current.id === session().id) {
      state.selectedDocumentId = next.id;
      renderWorkspaceDialog();
    }
    const diagnostics = lintDocument(next.content, next.language);
    return `PUT ${next.name} revision ${next.revision} (${next.content.length} characters). ${diagnostics.length ? `${diagnostics.length} lint diagnostic(s); read the new revision for exact locations.` : "No lint diagnostics."}`;
  }
  throw new Error(`No browser-local handler exists for ${name}.`);
}

async function runAssistantLoop(current, endpoint, model, controller, options = {}) {
  let rounds = 0;
  let currentAssistant = null;
  let lastSaveAt = performance.now();
  let imageOverrides = new Map();
  let continuationTarget = options.continuationTarget ?? null;
  let automaticContextRecoveryUsed = false;
  let automaticContinuations = 0;
  let previousContinuationOutput;
  while (!controller.signal.aborted) {
    const tools = openAiTools(state.workspace.integrations, state.mcpConnections, { resources: current.resources });
    const continuing = continuationTarget;
    const continuationReasoningIds = continuing?.reasoning ? new Set([continuing.id]) : new Set();
    const outbound = projectedMessages(current, imageOverrides, continuationReasoningIds);
    if (continuationTarget) {
      outbound.push({
        role: "user",
        content: "Continue exactly where the interrupted response ended. Do not repeat completed text. Finish the answer or intended tool action.",
      });
      const canAppend = !continuationTarget.toolCalls?.length
        && current.messages.at(-1)?.id === continuationTarget.id
        && ["interrupted", "stopped"].includes(continuationTarget.state);
      if (canAppend) {
        currentAssistant = continuationTarget;
        currentAssistant.state = "streaming";
        currentAssistant.error = "";
        currentAssistant.meta = { ...currentAssistant.meta, resumed: (currentAssistant.meta?.resumed ?? 0) + 1 };
      } else {
        currentAssistant = createMessage("assistant", "", {
          state: "streaming",
          meta: { model, continuationOf: continuationTarget.id },
        });
        current.messages.push(currentAssistant);
      }
      continuationTarget = null;
    } else {
      currentAssistant = createMessage("assistant", "", { state: "streaming", meta: { model } });
      current.messages.push(currentAssistant);
    }
    touchSession(current);
    if (current.id === session().id) renderMessages();

    const startedAt = performance.now();
    try {
      let result;
      while (true) {
        try {
          const retryOutbound = projectedMessages(current, imageOverrides, continuationReasoningIds);
          if (outbound.at(-1)?.role === "user" && outbound.at(-1)?.content?.startsWith("Continue exactly")) retryOutbound.push(outbound.at(-1));
          result = await streamChatCompletion(
            endpoint,
            { ...requestBody(model, retryOutbound, current.parameters, tools), session_id: current.id },
            {
              signal: controller.signal,
              onDelta(delta) {
                currentAssistant.content += delta.content;
                currentAssistant.reasoning += delta.reasoning;
                if (delta.toolCalls) currentAssistant.toolCalls = structuredClone(delta.toolCalls);
                if (current.id === session().id) scheduleRender(current, currentAssistant);
                if (performance.now() - lastSaveAt > STREAM_CHECKPOINT_MS) {
                  lastSaveAt = performance.now();
                  queueSave();
                }
              },
            },
          );
          break;
        } catch (error) {
          const hasPartial = Boolean(currentAssistant.content || currentAssistant.reasoning || currentAssistant.toolCalls.length);
          if (featureEnabled("visionRetry") && !hasPartial && isImageSizeError(error)) {
            const compacted = compactedMessageIds(current);
            const usedIds = new Set(current.messages.filter((message) => !compacted.has(message.id)).flatMap((message) => message.attachments ?? []));
            const next = await downscaleImageOverrides(current.attachments.filter((attachment) => usedIds.has(attachment.id)), imageOverrides);
            imageOverrides = next.overrides;
            const dimensions = next.resized.map((item) => `${item.name} ${item.width}×${item.height}`).join(", ");
            currentAssistant.meta = { ...currentAssistant.meta, imageRetries: (currentAssistant.meta?.imageRetries ?? 0) + 1 };
            if (current.id === session().id) {
              elements.attachmentStatus.hidden = false;
              elements.attachmentStatus.textContent = `Endpoint rejected image dimensions; retrying browser projection at ${dimensions}. Original attachments are unchanged.`;
            }
            continue;
          }
          throw error;
        }
      }
      const noOutput = !result.content.trim() && !result.reasoning.trim() && !result.toolCalls?.length;
      const noFinalAnswer = !result.content.trim() && Boolean(result.reasoning.trim()) && !result.toolCalls?.length;
      const interrupted = (featureEnabled("streamRecovery") || featureEnabled("autoContinue"))
        && (result.finishReason === "length" || !result.terminal || noOutput || noFinalAnswer);
      currentAssistant.state = interrupted ? "interrupted" : "complete";
      currentAssistant.toolCalls = structuredClone(result.toolCalls ?? []);
      currentAssistant.meta = {
        ...currentAssistant.meta,
        model: result.model || model,
        finishReason: result.finishReason,
        usage: result.usage,
        responseId: result.id,
        durationMs: performance.now() - startedAt,
        ...(featureEnabled("streamRecovery") ? { terminalSignal: result.sawDone ? "done" : result.sawFinishReason ? "finish_reason" : "missing" } : {}),
      };
      if (interrupted) {
        currentAssistant.error = noOutput
          ? "The endpoint completed without substantive output. Continue can ask it to resume this turn."
          : noFinalAnswer
            ? "The endpoint returned reasoning without a final answer. Continue preserves that reasoning only for the recovery request."
          : result.finishReason === "length"
            ? "The endpoint reached its output allowance. Continue resumes from the partial response."
            : "The response stream ended without [DONE] or a finish reason. It was preserved as interrupted, not marked complete.";
      }
      currentAssistant.updatedAt = new Date().toISOString();
      if (current.id === session().id) {
        state.connected = true;
        setConnection("connected", interrupted ? "Interrupted" : "Connected", `Last request completed through ${endpoint}.`);
      }
      if (interrupted) {
        if (shouldAutoContinue(result, {
          enabled: featureEnabled("autoContinue"), count: automaticContinuations,
          previousOutput: previousContinuationOutput, aborted: controller.signal.aborted,
        })) {
          automaticContinuations += 1;
          previousContinuationOutput = `${result.content || ""}\0${result.reasoning || ""}`;
          currentAssistant.meta.autoContinued = automaticContinuations;
          continuationTarget = currentAssistant;
          queueSave();
          continue;
        }
        break;
      }
    } catch (error) {
      currentAssistant.meta.durationMs = currentAssistant.meta.durationMs ?? performance.now() - startedAt;
      if (error?.name === "AbortError") {
        currentAssistant.state = "stopped";
        currentAssistant.meta.finishReason = "stopped";
        if (current.id === session().id) setConnection(state.connected ? "connected" : "idle", state.connected ? "Connected" : "Not connected");
      } else {
        currentAssistant.state = featureEnabled("streamRecovery") && (currentAssistant.content || currentAssistant.reasoning) ? "interrupted" : "error";
        currentAssistant.error = await connectionMessage(error, endpoint);
        const automaticCompactions = !automaticContextRecoveryUsed && isContextLimitError(error)
          ? applyAutomaticSoftCompaction(current)
          : [];
        if (automaticCompactions.length) {
          automaticContextRecoveryUsed = true;
          currentAssistant.meta = {
            ...currentAssistant.meta,
            automaticContextRecovery: automaticCompactions.map((compaction) => compaction.id),
          };
          currentAssistant.error = `${currentAssistant.error} Applied ${automaticCompactions.length} enabled Soft context action${automaticCompactions.length === 1 ? "" : "s"}; continuing automatically.`;
          continuationTarget = currentAssistant;
          currentAssistant.updatedAt = new Date().toISOString();
          queueSave();
          if (current.id === session().id) {
            setConnection("connecting", "Compacted · continuing…", "The first context-limit error triggered the enabled Soft action(s) and Continue.");
          }
          continue;
        }
        if (current.id === session().id) {
          state.connected = false;
          setConnection("error", currentAssistant.state === "interrupted" ? "Stream interrupted" : "Request failed", currentAssistant.error);
          elements.help.open = true;
        }
      }
      break;
    }

    if (!currentAssistant.toolCalls.length) break;
    if (rounds >= state.workspace.integrations.maxToolRounds) {
      for (const call of currentAssistant.toolCalls) {
        current.messages.push(createMessage("tool", "Tool error: the configured tool-round limit was reached; this call was not executed.", {
          state: "error",
          toolCallId: call.id,
          name: call.function.name,
        }));
      }
      current.messages.push(createMessage("assistant", "", {
        state: "error",
        error: `Stopped after ${rounds} tool rounds. Raise the limit in Browser tools if this was intentional.`,
      }));
      break;
    }
    rounds += 1;
    for (const call of currentAssistant.toolCalls) {
      let content;
      let resultState = "complete";
      const toolMeta = {};
      try {
        const allowed = await approveToolCall(call, controller.signal, current);
        if (!allowed) throw new Error("The user denied this tool call.");
        if (current.id === session().id) {
          elements.attachmentStatus.hidden = false;
          elements.attachmentStatus.textContent = `Running ${call.function.name}…`;
        }
        const execution = await executeTool(call, {
          attachments: current.attachments,
          integrations: state.workspace.integrations,
          resources: current.resources,
          mcpConnections: state.mcpConnections,
          signal: controller.signal,
          executeLocalTool: (name, args, toolCall) => executeBrowserTool(current, name, args, toolCall),
          storeResource(value, additions) {
            const resource = createContextResource(value, additions);
            const hasImages = resource.sectionMeta.some((section) => section.images.length);
            const retainForImages = hasImages && state.workspace.integrations.localTools.images;
            const retainForContext = state.workspace.integrations.localTools.context
              && (hasImages || (featureEnabled("compaction") && String(value).length >= 24_000));
            if (!retainForImages && !retainForContext) return value;
            current.resources.push(resource);
            toolMeta.resourceId = resource.id;
            return value;
          },
          onProgress(status, progress) {
            const suffix = progress ? ` · ${Math.round(progress * 100)}%` : "";
            if (current.id === session().id) elements.attachmentStatus.textContent = `${call.function.name}: ${status}${suffix}`;
          },
        });
        if (execution && typeof execution === "object" && typeof execution.content === "string") {
          content = execution.content;
          if (execution.meta && typeof execution.meta === "object") Object.assign(toolMeta, execution.meta);
        } else content = String(execution ?? "");
      } catch (error) {
        resultState = "error";
        content = `Tool error: ${error instanceof Error ? error.message : String(error)}`;
      } finally {
        if (current.id === session().id) elements.attachmentStatus.hidden = true;
      }
      const toolMessage = createMessage("tool", content, {
        state: resultState,
        toolCallId: call.id,
        name: call.function.name,
        meta: toolMeta,
      });
      current.messages.push(toolMessage);
      if (toolMeta.viewImage) state.approvedImageLoads.add(toolMessage.id);
      touchSession(current);
      queueSave();
      if (current.id === session().id) { updateToolCount(); renderMessages(); }
    }
  }
}

async function launchGeneration(current, endpoint, model, options = {}) {
  if (state.requests.has(current.id) || (!featureEnabled("parallelSessions") && state.requests.size)) return;
  const controller = new AbortController();
  state.requests.set(current.id, { controller, sessionId: current.id });
  renderSessions();
  if (current.id === session().id) {
    updateGenerationControls();
    setConnection("connecting", state.connected ? "Generating…" : "Contacting local model…");
  }
  try {
    await runAssistantLoop(current, endpoint, model, controller, options);
  } finally {
    state.requests.delete(current.id);
    touchSession(current);
    maybeOfferCompaction(current);
    if (current.id === session().id) {
      elements.attachmentStatus.hidden = true;
      renderAll();
      elements.prompt.focus();
    } else renderSessions();
    queueSave();
  }
}

async function send(event) {
  event.preventDefault();
  if (speech.active()) { toast("Finish microphone input before sending."); return; }
  if (featureEnabled("parallelSessions") ? requestFor() : state.requests.size) return;
  syncSessionFromForm();
  syncIntegrationsFromForm();
  const current = session();
  const prompt = current.draft.trim();
  if (!prompt && !current.pendingAttachmentIds.length) return;
  const endpoint = LOCAL_ENDPOINT;
  const model = current.model.trim();
  if (!engine.ready(model)) {
    toast("Load the selected browser model first.");
    elements.connect.focus();
    return;
  }

  const user = createMessage("user", prompt, { attachments: [...current.pendingAttachmentIds] });
  current.messages.push(user);
  current.pendingAttachmentIds = [];
  current.draft = "";
  elements.prompt.value = "";
  touchSession(current);
  renderAll();
  queueSave();

  await launchGeneration(current, endpoint, model);
}

function stop() {
  requestFor()?.controller.abort();
}

async function continueMessage(id) {
  if (!featureEnabled("streamRecovery") && !featureEnabled("autoContinue")) return;
  const current = session();
  if (state.requests.has(current.id)) return;
  const target = current.messages.find((item) => item.id === id && item.role === "assistant" && item.state !== "streaming");
  if (!target) return;
  if (latestContinuableAssistant(current)?.id !== target.id) { toast("Continue is available only for the latest assistant turn without a newer user turn.", 4_000); return; }
  if (!engine.ready(current.model)) { toast("Load the selected browser model first."); return; }
  await launchGeneration(current, LOCAL_ENDPOINT, current.model, { continuationTarget: target });
}

function openSnippetChat(code, language, diagnostics, title, onReplace) {
  syncSessionFromForm();
  syncIntegrationsFromForm();
  const current = session();
  const draft = [
    "Review this snippet with me. Preserve unrelated behavior. Return proposed changes in a fenced code block.",
    "", "Diagnostics:", diagnostics.length ? diagnostics.map((item) => `L${item.line}:${item.column} ${item.message}`).join("\n") : "No reported diagnostics.",
    "", markdownFence(code, language || "text"),
  ].join("\n");
  const editor = createSession({
    endpoint: current.endpoint, model: current.model, parameters: current.parameters,
    systemPrompt: current.systemPrompt, title, titleLocked: true, draft,
    documents: structuredClone(current.documents), attachments: structuredClone(current.attachments),
    resources: structuredClone(current.resources),
  });
  openModelEditor({
    title, onReplace,
    workspace: workspaceDocument(createWorkspace({ sessions: [editor], integrations: structuredClone(state.workspace.integrations) })),
  });
}

async function snippetDiagnostics(code, language) {
  const basic = lintDocument(code, language);
  if (!featureEnabled("advancedLint") || ["md", "markdown", "json"].includes(language)) return basic;
  try { return (await advancedLint(code, language)).diagnostics; }
  catch (error) { toast(error.message); return basic; }
}

async function openAttachmentChat(attachment) {
  const current = session(), language = languageFromName(attachment.name);
  let source = attachment.text;
  const diagnostics = await snippetDiagnostics(source, language);
  if (current !== session()) { toast("Chat changed; reopen the file in its original chat."); return; }
  const replace = attachment.kind === "text" ? async (code) => {
    const unchanged = () => !requestFor(current.id) && current.attachments.includes(attachment) && attachment.text === source;
    if (!unchanged()) throw Error("File changed; reopen it before replacing.");
    const updated = await prepareAttachment(new File([code], attachment.name, { type: attachment.type }));
    if (!unchanged()) throw Error("File changed; reopen it before replacing.");
    Object.assign(attachment, updated, { id: attachment.id }); source = code;
    touchSession(current); queueSave(); if (current.id === session().id) renderAll();
  } : null;
  openSnippetChat(source, language, diagnostics, attachment.name, replace);
}

async function repairMessage(id, article, action = null) {
  const current = session();
  const message = current.messages.find((item) => item.id === id && item.role === "assistant");
  if (!message || message.state === "streaming") return;
  let source = message.content;
  const reports = await Promise.all([...article.querySelectorAll(".message-body .code-block")].map((block) => block.lintReady));
  if (current !== session()) { toast("Chat changed; reopen the snippet in its original chat."); return; }
  const blocks = fencedBlocks(source);
  const target = action ? blocks.find((block) => block.id === action.blockId)
    : blocks.find((block) => reports.find((report) => report?.id === block.id)?.diagnostics.length) || blocks[0];
  if (!target) return;
  const diagnostics = reports.find((report) => report?.id === target.id)?.diagnostics || [];
  openSnippetChat(target.code, target.language, diagnostics, `Snippet ${target.id + 1} · ${target.language}`, (code) => {
    if (requestFor(current.id) || !current.messages.includes(message) || message.content !== source) throw new Error("Original changed; reopen it before replacing.");
    const corrected = applyCodeRepairs(source, [fencedBlocks(source)[target.id]], JSON.stringify({ repairs: [{ id: target.id, code }] }));
    message.meta = { ...message.meta, edited: true, lintPreviousContent: source };
    source = message.content = corrected;
    message.updatedAt = new Date().toISOString();
    touchSession(current); queueSave();
    if (current.id === session().id) renderMessages();
  });
}

async function openDocumentChat() {
  const current = session();
  let original = selectedDocument(current);
  const name = elements.documentName.value.trim() || "untitled.md";
  const language = elements.documentLanguage.value.trim() || languageFromName(name);
  const code = elements.documentContent.value;
  let revision = original?.revision;
  const diagnostics = await snippetDiagnostics(code, language);
  if (current !== session()) { toast("Chat changed; reopen the document in its original chat."); return; }
  openSnippetChat(code, language, diagnostics, name, (replacement) => {
    const existing = current.documents.find((item) => item.id === original?.id);
    if (requestFor(current.id) || (original && (!existing || existing.revision !== revision))) throw new Error("Document changed; reopen it before replacing.");
    if (!original && current.documents.some((item) => item.name === name)) throw new Error("A document with this name now exists; reopen it first.");
    const next = putBrowserDocument(existing, { name, language, content: replacement, expected_revision: revision }, { actor: "user" });
    if (existing) current.documents.splice(current.documents.indexOf(existing), 1, next);
    else current.documents.push(next);
    original = next;
    revision = next.revision;
    touchSession(current); queueSave();
    if (current.id === session().id) { state.selectedDocumentId = next.id; renderWorkspaceDialog(); }
  });
}

function openEdit(messageIdValue, field = "content", callIndex = -1) {
  const message = session().messages.find((item) => item.id === messageIdValue);
  if (!message) return;
  state.editTarget = { messageId: messageIdValue, field, callIndex };
  if (field === "reasoning") {
    elements.editDialogTitle.textContent = "Edit reasoning block";
    elements.editDialogHint.textContent = "The edited reasoning is retained locally and used only by the same opt-in recovery/tool-continuity paths as the original.";
    elements.editContent.value = message.reasoning;
  } else if (field === "tool") {
    const call = message.toolCalls?.[callIndex];
    if (!call) return;
    elements.editDialogTitle.textContent = "Edit tool request";
    elements.editDialogHint.textContent = "Edit the tool name or arguments object. The call id and matching result relationship remain unchanged.";
    elements.editContent.value = toolCallText(call);
  } else {
    elements.editDialogTitle.textContent = message.role === "tool" ? "Edit tool result" : "Edit transcript message";
    elements.editDialogHint.textContent = "The edited text becomes the exact context sent on future turns.";
    elements.editContent.value = message.content;
  }
  elements.editDialog.showModal();
  elements.editContent.focus();
}

function saveEdit() {
  const target = state.editTarget;
  const message = session().messages.find((item) => item.id === target?.messageId);
  if (!message) return;
  if (target.field === "reasoning") message.reasoning = elements.editContent.value;
  else if (target.field === "tool") {
    let parsed;
    try { parsed = JSON.parse(elements.editContent.value); }
    catch (error) { toast(`Tool request must be valid JSON: ${error.message}`, 5_000); return; }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !String(parsed.name || "").trim()) {
      toast("Tool request JSON requires a non-empty name and an arguments object or string.", 5_000);
      return;
    }
    const call = message.toolCalls?.[target.callIndex];
    if (!call) return;
    const argumentValue = typeof parsed.arguments === "string" ? parsed.arguments : JSON.stringify(parsed.arguments ?? {});
    call.function = { name: String(parsed.name).trim(), arguments: argumentValue };
    for (const result of session().messages) {
      if (result.role === "tool" && result.toolCallId === call.id) result.name = call.function.name;
    }
  } else message.content = elements.editContent.value;
  message.updatedAt = new Date().toISOString();
  message.meta = { ...message.meta, edited: true };
  message.error = "";
  if (message.state === "error") message.state = "complete";
  touchSession(session());
  elements.editDialog.close("save");
  renderAll();
  queueSave();
}

function repairToolHistory(current) {
  const callIds = new Set();
  for (const message of current.messages) for (const call of message.toolCalls ?? []) callIds.add(call.id);
  current.messages = current.messages.filter((message) => message.role !== "tool" || callIds.has(message.toolCallId));
  const resultIds = new Set(current.messages.filter((message) => message.role === "tool").map((message) => message.toolCallId));
  for (const message of current.messages) {
    if (message.role === "assistant" && message.toolCalls?.length) message.toolCalls = message.toolCalls.filter((call) => resultIds.has(call.id));
  }
}

function deleteMessage(id) {
  const current = session();
  const message = current.messages.find((item) => item.id === id);
  if (!message || !window.confirm(`Delete this ${message.role} turn from future model context?`)) return;
  if (!featureEnabled("undoDelete")) {
    const removedCalls = new Set(message.toolCalls?.map((call) => call.id) ?? []);
    current.messages = current.messages.filter((item) => item.id !== id && !removedCalls.has(item.toolCallId));
    repairToolHistory(current);
    pruneAttachments(current);
    touchSession(current);
    renderAll();
    queueSave();
    return;
  }
  const removeIds = new Set([message.id]);
  const relatedCalls = new Set(message.toolCalls?.map((call) => call.id) ?? []);
  if (message.role === "tool") {
    relatedCalls.add(message.toolCallId);
    const request = current.messages.find((item) => item.toolCalls?.some((call) => call.id === message.toolCallId));
    if (request) {
      removeIds.add(request.id);
      for (const call of request.toolCalls) relatedCalls.add(call.id);
    }
  }
  for (const item of current.messages) if (relatedCalls.has(item.toolCallId)) removeIds.add(item.id);
  const indexed = current.messages.map((item, index) => ({ item, index })).filter(({ item }) => removeIds.has(item.id));
  const removedAttachmentIds = new Set(indexed.flatMap(({ item }) => item.attachments ?? []));
  current.undo ??= [];
  current.undo.push({
    type: "delete-message",
    index: Math.min(...indexed.map((entry) => entry.index)),
    messages: indexed.map((entry) => structuredClone(entry.item)),
    attachments: current.attachments.filter((attachment) => removedAttachmentIds.has(attachment.id)).map((attachment) => structuredClone(attachment)),
    createdAt: new Date().toISOString(),
  });
  current.undo = current.undo.slice(-20);
  current.messages = current.messages.filter((item) => !removeIds.has(item.id));
  pruneAttachments(current);
  touchSession(current);
  renderAll();
  queueSave();
}

function deleteToolCall(messageIdValue, callIndex) {
  const current = session();
  const message = current.messages.find((item) => item.id === messageIdValue && item.role === "assistant");
  const call = message?.toolCalls?.[callIndex];
  if (!call || !window.confirm(`Delete only the ${call.function.name || "tool"} request and its matching result?`)) return;
  message.toolCalls.splice(callIndex, 1);
  current.messages = current.messages.filter((item) => item.toolCallId !== call.id);
  message.updatedAt = new Date().toISOString();
  message.meta = { ...message.meta, edited: true };
  repairToolHistory(current);
  touchSession(current);
  renderAll();
  queueSave();
  toast("Tool request and matching result removed; assistant text was kept");
}

function undoDelete() {
  if (!featureEnabled("undoDelete")) return;
  const current = session();
  const entry = current.undo?.pop();
  if (!entry || entry.type !== "delete-message") return;
  const attachmentIds = new Set(current.attachments.map((attachment) => attachment.id));
  for (const attachment of entry.attachments ?? []) {
    if (!attachmentIds.has(attachment.id)) {
      current.attachments.push(structuredClone(attachment));
      attachmentIds.add(attachment.id);
    }
  }
  current.messages = restoreDeletedEntries(current.messages, { ...entry, messages: entry.messages.map((message) => createMessage(message.role, message.content, message)) });
  touchSession(current);
  renderAll();
  queueSave();
  toast("Deleted turn restored");
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportState() {
  syncSessionFromForm();
  syncIntegrationsFromForm();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  download(`llm-state-${stamp}.json`, `${JSON.stringify(workspaceDocument(state.workspace), null, 2)}\n`, "application/json");
  toast("Complete workspace state exported");
}

function exportActiveMarkdown() {
  syncSessionFromForm();
  const title = session().title.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "chat";
  download(`${title}.md`, conversationMarkdown(session(), { complete: featureEnabled("markdownActions") }), "text/markdown;charset=utf-8");
  toast("Conversation Markdown exported");
}

async function copyActiveMarkdown(event) {
  if (!featureEnabled("markdownActions")) return;
  syncSessionFromForm();
  try {
    const collapsed = event?.ctrlKey === true;
    const current = collapsed ? firecrawlExportProjection(session()) : session();
    await copyText(conversationMarkdown(current, { complete: true }));
    toast(collapsed ? "Markdown copied · Firecrawl sections collapsed" : "Conversation Markdown copied");
  } catch (error) {
    toast(error instanceof Error ? error.message : "Copy failed", 5_000);
  }
}

async function shareActiveMarkdown() {
  if (!featureEnabled("markdownActions")) return;
  syncSessionFromForm();
  const popup = window.open("about:blank", "_blank");
  if (popup) popup.opener = null;
  elements.shareMarkdown.disabled = true;
  try {
    const url = await markdownShareUrl(conversationMarkdown(session(), { complete: true }));
    if (popup) popup.location.replace(url);
    else {
      await copyText(url);
      toast("Popup blocked; a.shel.sh link copied instead", 4_000);
    }
  } catch (error) {
    popup?.close();
    toast(error instanceof Error ? error.message : "Could not build a.shel.sh link", 5_000);
  } finally {
    elements.shareMarkdown.disabled = false;
  }
}

const DEFAULT_COMPACTION_PROMPT = `Summarize only the supplied selected conversation entries for faithful continuation.
Preserve decisions, constraints, exact identifiers, unresolved work, tool findings, and user preferences.
Do not invent facts. Do not summarize unselected context. Return clean Markdown with no preamble.`;

function compactionSelection(current) {
  return new Set([...elements.compactionMessages.querySelectorAll("input[type='checkbox']:checked:not(:disabled)")].map((input) => input.value));
}

function expandToolSelection(current, selection) {
  return expandMessageSelection(current, selection);
}

function messageSearchText(message) {
  return [
    message.role,
    message.name,
    message.content,
    message.reasoning,
    ...(message.toolCalls ?? []).map(toolCallText),
  ].filter(Boolean).join("\n");
}

function fuzzySubsequence(needle, value) {
  let cursor = 0;
  for (const character of value) if (character === needle[cursor]) cursor += 1;
  return cursor === needle.length;
}

function transcriptSearchMatches(current, query) {
  const trimmed = String(query || "").trim();
  if (!trimmed) return [];
  const quoted = trimmed.match(/^(["'])([\s\S]+)\1$/);
  const exact = quoted?.[2].toLocaleLowerCase() ?? "";
  const terms = exact ? [] : (trimmed.toLocaleLowerCase().match(/[\p{L}\p{N}_./:@#-]+/gu) ?? []);
  const matches = [];
  current.messages.forEach((message, index) => {
    const source = messageSearchText(message);
    const lowered = source.toLocaleLowerCase();
    let score = 0;
    if (exact) {
      const location = lowered.indexOf(exact);
      if (location < 0) return;
      score = 10_000 - Math.min(location, 9_000);
    } else {
      const words = lowered.match(/[\p{L}\p{N}_./:@#-]+/gu) ?? [];
      for (const term of terms) {
        if (lowered.includes(term)) score += lowered.startsWith(term) ? 120 : 90;
        else if (words.some((word) => word.startsWith(term))) score += 55;
        else if (term.length >= 3 && words.some((word) => fuzzySubsequence(term, word))) score += 20;
        else return;
      }
    }
    const anchor = exact || terms[0] || "";
    const location = lowered.indexOf(anchor);
    const start = Math.max(0, location < 0 ? 0 : location - 75);
    const snippet = source.slice(start, start + 230).replace(/\s+/g, " ").trim();
    matches.push({ message, index, score, snippet });
  });
  return matches.sort((left, right) => right.score - left.score || left.index - right.index).slice(0, 60);
}

function jumpToMessage(messageIdValue) {
  elements.contextDialog.close();
  window.requestAnimationFrame(() => {
    const article = elements.messages.querySelector(`article[data-message-id="${CSS.escape(messageIdValue)}"]`);
    if (!article) return;
    article.scrollIntoView({ block: "center" });
    article.classList.add("message-jump-hit");
    window.setTimeout(() => article.classList.remove("message-jump-hit"), 1_400);
  });
}

function renderTranscriptSearch() {
  const matches = transcriptSearchMatches(session(), elements.transcriptSearch.value);
  const fragment = document.createDocumentFragment();
  for (const match of matches) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "transcript-search-result";
    const label = document.createElement("strong");
    label.textContent = `#${match.index + 1} · ${match.message.role}${match.message.name ? `:${match.message.name}` : ""}`;
    const snippet = document.createElement("span");
    snippet.textContent = match.snippet || "(empty turn)";
    button.append(label, snippet);
    button.addEventListener("click", () => jumpToMessage(match.message.id));
    fragment.append(button);
  }
  if (elements.transcriptSearch.value.trim() && !matches.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "No transcript entries matched.";
    fragment.append(empty);
  }
  elements.transcriptSearchResults.replaceChildren(fragment);
}

function contextCompactionCard(compaction) {
  const details = document.createElement("details");
  details.className = "active-compaction-card";
  details.style.setProperty("--compaction-color", compactionColor(compaction));
  const summary = document.createElement("summary");
  summary.textContent = `${compaction.mode === "soft" ? "Soft" : "Normal"} · ${compaction.messageIds.length} entries · ${compaction.id}`;
  const body = document.createElement("div");
  body.className = "message-body";
  body.append(renderMarkdown(compaction.summary, { rich: featureEnabled("richMarkdown"), diagrams: false }));
  if (compaction.searchTerms?.length) {
    const values = document.createElement("p");
    values.className = "compaction-values";
    values.textContent = `Searchable: ${compaction.searchTerms.join(", ")}`;
    body.append(values);
  }
  const restore = disclosureButton("Restore this group", () => restoreCompaction(compaction.id));
  body.append(restore);
  details.append(summary, body);
  return details;
}

function renderContextDialog() {
  const current = session();
  const selection = state.contextSelectionSession === current.id ? compactionSelection(current) : new Set();
  state.contextSelectionSession = current.id;
  elements.deleteSelectedContext.disabled = Boolean(requestFor(current.id));
  elements.compactSelectedContext.disabled = Boolean(requestFor(current.id));
  const stats = contextStatsFor(current);
  elements.contextDetail.textContent = `${stats.tokens.toLocaleString()} estimated tokens · ${stats.percent.toFixed(1)}% of ${stats.contextWindow.toLocaleString()}. Originals remain in browser state regardless of projection.`;
  const active = activeCompactionsFor(current);
  const compacted = compactedMessageIds(current);
  const compactionByMessage = new Map();
  for (const compaction of active) for (const id of compaction.messageIds) compactionByMessage.set(id, compaction);
  elements.autoCompactSoft.checked = current.autoCompaction?.firecrawl === true;
  elements.autoCompactContextReads.checked = current.autoCompaction?.contextReads === true;
  elements.compactContextReads.disabled = !current.messages.some((message) => (
    message.role === "tool"
    && message.name === CONTEXT_TOOL_NAME
    && message.state !== "streaming"
    && message.content.trim()
    && !compacted.has(message.id)
  ));
  const timeline = document.createDocumentFragment();
  current.messages.forEach((message, index) => {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "timeline-node";
    node.dataset.role = message.role;
    node.dataset.state = message.state;
    node.dataset.compacted = String(compacted.has(message.id));
    const group = compactionByMessage.get(message.id);
    if (group) {
      node.dataset.compactionId = group.id;
      node.style.setProperty("--compaction-color", compactionColor(group));
    }
    node.title = `Jump to #${index + 1} · ${message.role}${message.name ? `:${message.name}` : ""} · ${message.state}`;
    node.setAttribute("aria-label", node.title);
    node.addEventListener("click", () => jumpToMessage(message.id));
    timeline.append(node);
  });
  elements.contextTimeline.replaceChildren(timeline);
  if (featureEnabled("transcriptNavigator")) renderTranscriptSearch();
  if (!current.compactionPrompt) current.compactionPrompt = DEFAULT_COMPACTION_PROMPT;
  if (document.activeElement !== elements.compactionPrompt) elements.compactionPrompt.value = current.compactionPrompt;
  const latest = current.compactions.at(-1) ?? null;
  elements.restoreContext.disabled = !active.length && !latest;
  elements.restoreContext.textContent = active.length ? "Restore all originals" : "Reapply all compactions";
  if (active.length) elements.activeCompaction.replaceChildren(...active.map(contextCompactionCard));
  else {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "No active compaction. The endpoint receives the native transcript.";
    elements.activeCompaction.replaceChildren(empty);
  }
  const fragment = document.createDocumentFragment();
  for (const [index, message] of current.messages.entries()) {
    const row = document.createElement("label");
    row.className = "compaction-entry";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = message.id;
    const group = compactionByMessage.get(message.id);
    checkbox.disabled = message.state === "streaming";
    checkbox.checked = selection.has(message.id);
    checkbox.dataset.selectionKind = message.role === "tool" ? `tool:${message.name || "result"}` : message.role;
    const role = document.createElement("strong");
    role.textContent = message.role === "tool" ? `tool:${message.name || "result"}` : message.role;
    const preview = document.createElement("code");
    preview.textContent = (message.content || message.reasoning || "(empty)").replace(/\s+/g, " ").slice(0, 180);
    const count = document.createElement("span");
    count.className = "hint";
    count.textContent = `#${index + 1}`;
    row.append(checkbox, role, preview, count);
    if (group) {
      row.dataset.compactionId = group.id;
      row.style.setProperty("--compaction-color", compactionColor(group));
    }
    fragment.append(row);
  }
  elements.compactionMessages.replaceChildren(fragment);
}

function openContextDialog() {
  if (!featureEnabled("contextMeter") && !featureEnabled("compaction") && !featureEnabled("transcriptNavigator")) return;
  renderContextDialog();
  elements.contextDialog.showModal();
  if (featureEnabled("transcriptNavigator")) elements.transcriptSearch.focus();
}

function activateCompactions(current, values, options = {}) {
  if (!values.length) return;
  current.compactions.push(...values);
  current.activeCompactionId = values.at(-1).id;
  touchSession(current);
  if (options.render !== false && current.id === session().id) {
    renderAll();
    if (elements.contextDialog.open) renderContextDialog();
  }
  if (options.save !== false) queueSave();
}

function prepareSoftFirecrawl(current, alreadyCompacted = compactedMessageIds(current)) {
  const selected = new Set();
  const resources = [];
  const resourceMap = new Map(current.resources.map((resource) => [resource.id, resource]));
  for (const message of current.messages) {
    if (message.role !== "tool" || !["web_search", "web_scrape"].includes(message.name)) continue;
    if (alreadyCompacted.has(message.id)) continue;
    let resource = message.meta?.resourceId ? resourceMap.get(message.meta.resourceId) : null;
    if (!resource) {
      resource = createContextResource(message.content, {
        kind: message.name === "web_scrape" ? "firecrawl-scrape" : "firecrawl-search",
        name: `${message.name}: ${message.content.match(/^#{1,6}\s+(.+)$/m)?.[1] || "result"}`,
        sourceTool: message.name,
      });
      current.resources.push(resource);
      resourceMap.set(resource.id, resource);
      message.meta = { ...message.meta, resourceId: resource.id, imageResourceScanned: true };
    }
    selected.add(message.id);
    resources.push(resource);
  }
  if (!selected.size) return null;
  const expanded = new Set([...expandToolSelection(current, selected)].filter((id) => !alreadyCompacted.has(id)));
  const summary = [
    "Firecrawl results were losslessly indexed as clean Markdown. Original messages remain stored.",
    ...resources.map((resource) => `- \`${resource.id}\` · ${resource.name} · ${resource.sections.length} ordered section${resource.sections.length === 1 ? "" : "s"}`),
    "Use context_read kind=resource with a resource id and one-based section to open only the needed portion.",
  ].join("\n");
  return {
    count: resources.length,
    value: {
      id: messageId("compact"), mode: "soft", messageIds: [...expanded], summary,
      searchTerms: compactionSearchTerms(current.messages, expanded),
      prompt: "", active: true, createdAt: new Date().toISOString(),
    },
  };
}

function prepareSoftContextReads(current, alreadyCompacted = compactedMessageIds(current)) {
  const reads = current.messages.filter((message) => (
    message.role === "tool"
    && message.name === CONTEXT_TOOL_NAME
    && message.state !== "streaming"
    && message.content.trim()
  ));
  const freshReads = reads.filter((message) => !alreadyCompacted.has(message.id));
  if (!freshReads.length) return null;
  const selected = new Set([...expandToolSelection(current, new Set(freshReads.map((message) => message.id)))]
    .filter((id) => !alreadyCompacted.has(id)));
  const readIndex = freshReads.map((message) => {
    const preview = message.content.replace(/\s+/g, " ").trim().slice(0, 120);
    return `- \`${message.id}\` · ${message.content.length.toLocaleString()} characters${preview ? ` · ${preview}` : ""}`;
  });
  const summary = [
    "Context-read results were losslessly collapsed. Exact tool messages remain stored.",
    ...readIndex,
    "Use context_read kind=message with a listed id to reopen one exact result.",
  ].join("\n");
  return {
    count: freshReads.length,
    value: {
      id: messageId("compact"), mode: "soft", messageIds: [...selected], summary,
      searchTerms: compactionSearchTerms(current.messages, selected),
      prompt: "", active: true, createdAt: new Date().toISOString(),
    },
  };
}

function compactSoft() {
  if (!featureEnabled("compaction")) return;
  const current = session();
  const prepared = prepareSoftFirecrawl(current);
  if (!prepared) { toast("No Firecrawl search or scrape results are present in this chat."); return; }
  activateCompactions(current, [prepared.value]);
  toast(`Indexed ${prepared.count} Firecrawl result${prepared.count === 1 ? "" : "s"}`);
}

function compactSelectedContext() {
  if (!featureEnabled("compaction")) return;
  const current = session();
  if (requestFor(current.id)) return;
  const compacted = compactedMessageIds(current);
  const ids = new Set([...expandToolSelection(current, compactionSelection(current))].filter((id) => !compacted.has(id)));
  const selected = current.messages.filter((message) => ids.has(message.id));
  if (!selected.length || selected.some((message) => message.state === "streaming")) { toast("Select completed, uncollapsed entries first."); return; }
  activateCompactions(current, [{
    id: messageId("compact"), mode: "soft", messageIds: [...ids],
    summary: "Selected entries are collapsed without model summarization. Their exact originals remain stored and can be restored or read by id.",
    searchTerms: compactionSearchTerms(current.messages, ids), prompt: "", active: true, createdAt: new Date().toISOString(),
  }]);
  clearContextSelection();
  toast(`${selected.length} entries collapsed without a model call`);
}

function deleteSelectedContext() {
  const current = session();
  if (requestFor(current.id)) return;
  const ids = expandToolSelection(current, compactionSelection(current));
  const indexed = current.messages.map((item, index) => ({ item, index })).filter(({ item }) => ids.has(item.id));
  if (!indexed.length || indexed.some(({ item }) => item.state === "streaming")) { toast("Select completed entries first."); return; }
  if (!window.confirm(`Delete ${indexed.length} selected entries, including matching tool exchanges? Any containing compaction group will be removed so its summary cannot retain deleted text.`)) return;
  removeSelectedEntries(current, ids, featureEnabled("undoDelete"));
  current.activeCompactionId = activeCompactionsFor(current).at(-1)?.id ?? "";
  repairToolHistory(current); pruneAttachments(current); touchSession(current);
  renderAll(); renderContextDialog(); queueSave();
}

function compactContextReads() {
  if (!featureEnabled("compaction")) return;
  const current = session();
  const prepared = prepareSoftContextReads(current);
  if (!prepared) { toast("No new context-read results are present in this chat."); return; }
  activateCompactions(current, [prepared.value]);
  toast(`Collapsed ${prepared.count} context-read result${prepared.count === 1 ? "" : "s"}`);
}

function applyAutomaticSoftCompaction(current) {
  if (!featureEnabled("compaction")) return [];
  const settings = current.autoCompaction ?? {};
  const excluded = compactedMessageIds(current);
  const prepared = [];
  if (settings.firecrawl) {
    const firecrawl = prepareSoftFirecrawl(current, excluded);
    if (firecrawl) {
      prepared.push(firecrawl.value);
      for (const id of firecrawl.value.messageIds) excluded.add(id);
    }
  }
  if (settings.contextReads) {
    const reads = prepareSoftContextReads(current, excluded);
    if (reads) prepared.push(reads.value);
  }
  if (prepared.length) activateCompactions(current, prepared, { render: false, save: false });
  return prepared;
}

function compactionSource(current, ids) {
  const selected = new Set(ids);
  return current.messages.filter((message) => selected.has(message.id)).map((message) => ({
    id: message.id,
    role: message.role,
    ...(message.name ? { tool: message.name } : {}),
    content: message.content,
    ...(message.reasoning ? { reasoning: message.reasoning } : {}),
  }));
}

async function compactNormal() {
  if (!featureEnabled("compaction")) return;
  const current = session();
  if (elements.compactNormal.disabled) return;
  const alreadyCompacted = compactedMessageIds(current);
  const selected = new Set([...expandToolSelection(current, compactionSelection(current))]
    .filter((id) => !alreadyCompacted.has(id)));
  if (!selected.size) { toast("Select one or more completed entries to summarize."); return; }
  if (!engine.ready(current.model)) { toast("Load the selected browser model first."); return; }
  if (current.model === "needle3") { toast("Normal summaries use Bonsai. Soft compaction remains available with Needle."); return; }
  current.compactionPrompt = elements.compactionPrompt.value.trim() || DEFAULT_COMPACTION_PROMPT;
  elements.compactNormal.disabled = true;
  elements.compactNormal.textContent = "Summarizing…";
  try {
    const endpoint = LOCAL_ENDPOINT;
    const result = await streamChatCompletion(endpoint, requestBody(current.model.trim(), [
      { role: "system", content: current.compactionPrompt },
      { role: "user", content: `Selected entries (exact browser-local snapshot):\n\n${JSON.stringify(compactionSource(current, selected), null, 2)}` },
    ], { ...current.parameters, maxTokens: null }, []));
    if (!result.content.trim()) throw new Error("The stateless summarizer returned no summary.");
    activateCompactions(current, [{
      id: messageId("compact"), mode: "normal", messageIds: [...selected], summary: result.content.trim(),
      searchTerms: compactionSearchTerms(current.messages, selected),
      prompt: current.compactionPrompt, active: true, createdAt: new Date().toISOString(),
    }]);
    toast(`${selected.size} entries compacted; originals remain available`);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Compaction failed", 6_000);
  } finally {
    elements.compactNormal.disabled = false;
    elements.compactNormal.textContent = "Normal · summarize selected";
    renderContextDialog();
  }
}

function restoreContext() {
  if (!featureEnabled("compaction")) return;
  const current = session();
  const active = activeCompactionsFor(current);
  if (active.length) {
    for (const item of active) item.active = false;
    current.activeCompactionId = "";
  } else {
    if (!current.compactions.length) return;
    for (const item of current.compactions) item.active = true;
    current.activeCompactionId = current.compactions.at(-1).id;
  }
  touchSession(current);
  renderAll();
  renderContextDialog();
  queueSave();
  toast(active.length ? "All native original context restored" : "All compaction groups reapplied");
}

function restoreCompaction(id) {
  if (!featureEnabled("compaction")) return;
  const current = session();
  const target = current.compactions.find((item) => item.id === id && item.active);
  if (!target) return;
  target.active = false;
  current.activeCompactionId = activeCompactionsFor(current).at(-1)?.id ?? "";
  touchSession(current);
  renderAll();
  if (elements.contextDialog.open) renderContextDialog();
  queueSave();
  toast(`${target.mode === "soft" ? "Soft" : "Normal"} group restored to native context`);
}

function selectOlderContext() {
  const rows = [...elements.compactionMessages.querySelectorAll("input[type='checkbox']")].filter((input) => !input.disabled);
  const cutoff = Math.max(0, rows.length - 4);
  rows.forEach((input, index) => { input.checked = index < cutoff; });
}

function clearContextSelection() {
  for (const input of elements.compactionMessages.querySelectorAll("input[type='checkbox']:not(:disabled)")) input.checked = false;
}

function updateAutoCompaction() {
  const current = session();
  current.autoCompaction = {
    firecrawl: elements.autoCompactSoft.checked,
    contextReads: elements.autoCompactContextReads.checked,
  };
  touchSession(current, false);
  queueSave();
}

function renderTodos(current) {
  const fragment = document.createDocumentFragment();
  for (const item of current.todos) {
    const row = document.createElement("label");
    row.className = "todo-row";
    row.dataset.done = String(item.done);
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.done;
    checkbox.addEventListener("change", () => {
      item.done = checkbox.checked;
      item.updatedAt = new Date().toISOString();
      touchSession(current); renderWorkspaceDialog(); queueSave();
    });
    const label = document.createElement("span");
    label.textContent = item.text;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "×";
    remove.addEventListener("click", () => {
      current.todos = current.todos.filter((candidate) => candidate.id !== item.id);
      touchSession(current); renderWorkspaceDialog(); queueSave();
    });
    row.append(checkbox, label, remove);
    fragment.append(row);
  }
  if (!current.todos.length) {
    const empty = document.createElement("p"); empty.className = "hint"; empty.textContent = "No TODOs yet."; fragment.append(empty);
  }
  elements.todoList.replaceChildren(fragment);
  elements.clearTodosExceptRecent.disabled = current.todos.length <= 1;
}

function clearTodosExceptRecent() {
  if (!featureEnabled("todoTool")) return;
  const current = session();
  if (current.todos.length <= 1) return;
  const recent = current.todos.reduce((latest, item) => (
    Date.parse(item.updatedAt) >= Date.parse(latest.updatedAt) ? item : latest
  ));
  if (!window.confirm(`Clear ${current.todos.length - 1} TODOs and keep only the most recently updated item?`)) return;
  current.todos = [recent];
  touchSession(current);
  renderWorkspaceDialog();
  queueSave();
  toast("Older TODOs cleared");
}

function selectedDocument(current) {
  return current.documents.find((item) => item.id === state.selectedDocumentId) ?? null;
}

function renderDocumentDiff(documentValue, revision) {
  elements.documentDiff.replaceChildren();
  if (!documentValue) return;
  const currentIndex = documentValue.revisions.findIndex((item) => item.revision === revision);
  const after = documentValue.revisions[currentIndex] ?? documentValue.revisions.at(-1);
  const before = documentValue.revisions[Math.max(0, currentIndex - 1)] ?? { content: "" };
  const fragment = document.createDocumentFragment();
  for (const line of diffRevision(before.content, after.content)) {
    const row = document.createElement("span");
    row.className = "diff-line";
    row.dataset.type = line.type;
    row.textContent = `${line.type === "add" ? "+" : line.type === "remove" ? "-" : " "} ${line.text}`;
    fragment.append(row);
  }
  elements.documentDiff.replaceChildren(fragment);
}

function documentPreviewContent(content, name, language) {
  const bundle = /(?:^|[/\\])combined\.md$/i.test(name || "") ? parseCombinedMarkdown(content) : null;
  if (bundle) return createCombinedBrowser(bundle, content, (host, entry) => {
    const markdown = ["md", "markdown"].includes(entry.language) || /\.(?:md|markdown)$/i.test(entry.path);
    host.append(disclosureButton("Open with the model", async () => {
      const current = session();
      const diagnostics = await snippetDiagnostics(entry.text, entry.language);
      if (current !== session()) { toast("Chat changed; open the preview again"); return; }
      openSnippetChat(entry.text, entry.language, diagnostics, entry.path, null);
    }));
    host.append(renderMarkdown(markdown ? entry.text : markdownFence(entry.text, entry.language), { rich: featureEnabled("richMarkdown") }));
  });
  return renderMarkdown(["md", "markdown"].includes(language) ? content : markdownFence(content, language || "text"), { rich: featureEnabled("richMarkdown") });
}

function renderWorkspaceDialog() {
  const current = session();
  renderTodos(current);
  if (state.selectedDocumentId && !current.documents.some((item) => item.id === state.selectedDocumentId)) state.selectedDocumentId = "";
  if (!state.selectedDocumentId && current.documents.length) state.selectedDocumentId = current.documents[0].id;
  const documentValue = selectedDocument(current);
  const options = document.createDocumentFragment();
  const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "New document"; options.append(placeholder);
  for (const item of current.documents) {
    const option = document.createElement("option"); option.value = item.id; option.textContent = `${item.name} · r${item.revision}`; options.append(option);
  }
  elements.documentSelect.replaceChildren(options);
  elements.documentSelect.value = documentValue?.id ?? "";
  elements.documentName.value = documentValue?.name ?? "";
  elements.documentLanguage.value = documentValue?.language ?? "markdown";
  const revisions = document.createDocumentFragment();
  for (const revision of documentValue?.revisions ?? []) {
    const option = document.createElement("option"); option.value = String(revision.revision); option.textContent = `Revision ${revision.revision}`; revisions.append(option);
  }
  elements.documentRevision.replaceChildren(revisions);
  if (documentValue) elements.documentRevision.value = String(documentValue.revision);
  elements.documentRevision.disabled = !documentValue;
  const content = documentValue?.content ?? "";
  elements.documentContent.value = content;
  elements.documentContent.readOnly = false;
  elements.saveDocument.disabled = false;
  const diagnostics = lintDocument(content, documentValue?.language || "markdown");
  elements.documentDiagnostics.textContent = diagnostics.length ? `${diagnostics.length} lint diagnostic${diagnostics.length === 1 ? "" : "s"}` : documentValue ? "No lint diagnostics" : "Unsaved document";
  renderDocumentDiff(documentValue, documentValue?.revision);
  elements.documentPreview.replaceChildren();
  if (content) {
    elements.documentPreview.append(documentPreviewContent(content, documentValue?.name, documentValue?.language));
  }
}

function openWorkspaceDialog() {
  if (!featureEnabled("todoTool") && !featureEnabled("readTools") && !featureEnabled("writeTools")) return;
  renderWorkspaceDialog();
  elements.workspaceDialog.showModal();
}

function addTodo() {
  if (!featureEnabled("todoTool")) return;
  const value = elements.todoInput.value.trim();
  if (!value) return;
  const now = new Date().toISOString();
  session().todos.push({ id: messageId("todo"), text: value, done: false, createdAt: now, updatedAt: now });
  elements.todoInput.value = "";
  touchSession(session()); renderWorkspaceDialog(); queueSave();
}

function startNewDocument(name = "") {
  if (!featureEnabled("readTools") && !featureEnabled("writeTools")) return;
  state.selectedDocumentId = "";
  elements.documentSelect.value = "";
  elements.documentName.value = name;
  elements.documentLanguage.value = languageFromName(name || "document.md");
  elements.documentContent.value = "";
  elements.documentRevision.replaceChildren();
  elements.documentRevision.disabled = true;
  elements.documentDiff.replaceChildren();
  elements.documentPreview.replaceChildren();
  elements.documentContent.readOnly = false;
  elements.documentName.focus();
}

function saveDocumentFromEditor() {
  if (!featureEnabled("readTools") && !featureEnabled("writeTools")) return;
  const current = session();
  const existing = selectedDocument(current);
  const name = elements.documentName.value.trim();
  if (!name) { elements.documentName.focus(); return; }
  const next = putBrowserDocument(existing, {
    name,
    language: elements.documentLanguage.value.trim() || languageFromName(name),
    content: elements.documentContent.value,
    expected_revision: existing?.revision,
  }, { readRevision: existing?.revision, actor: "user" });
  if (existing) current.documents.splice(current.documents.indexOf(existing), 1, next);
  else current.documents.push(next);
  state.selectedDocumentId = next.id;
  touchSession(current); renderWorkspaceDialog(); queueSave();
  toast(`${next.name} revision ${next.revision} saved`);
}

function selectDocumentRevision() {
  const documentValue = selectedDocument(session());
  if (!documentValue) return;
  const revision = Number(elements.documentRevision.value);
  const snapshot = documentValue.revisions.find((item) => item.revision === revision);
  if (!snapshot) return;
  elements.documentContent.value = snapshot.content;
  elements.documentContent.readOnly = revision !== documentValue.revision;
  elements.saveDocument.disabled = revision !== documentValue.revision;
  renderDocumentDiff(documentValue, revision);
  elements.documentPreview.replaceChildren(documentPreviewContent(snapshot.content, documentValue.name, documentValue.language));
}

async function importState(file) {
  if (!file) return;
  if (state.requests.size) { toast("Stop active generations before importing workspace state."); return; }
  try {
    const source = JSON.parse(await file.text());
    for (const connection of state.mcpConnections.values()) await connection.client.close();
    state.mcpConnections.clear();
    state.mcpStatus.clear();
    if (source?.schema === WORKSPACE_SCHEMA || source?.schema === LEGACY_WORKSPACE_SCHEMA) {
      state.workspace = parseWorkspaceDocument(source);
      resetContextStats();
      toast(`Restored ${state.workspace.sessions.length} session${state.workspace.sessions.length === 1 ? "" : "s"}`);
    } else {
      const imported = sessionFromConversation(source);
      state.workspace.sessions.push(imported);
      state.workspace.activeSessionId = imported.id;
      toast(`Imported ${imported.messages.length} messages as a new session`);
    }
    writeIntegrations();
    loadSessionIntoForm();
    renderAll();
    await persist.flush();
    queueSave();
  } catch (error) {
    toast(error instanceof Error ? error.message : "Could not import state JSON.", 5_000);
  } finally {
    elements.importFile.value = "";
  }
}

async function connectMcp(server) {
  state.mcpStatus.set(server.id, { state: "connecting", message: "Discovering tools…" });
  renderMcpList();
  let client;
  const controller = new AbortController();
  const pending = { controller, client: null };
  state.mcpPending.add(pending);
  try {
    const previous = state.mcpConnections.get(server.id);
    await previous?.client.close();
    if (state.closing) return;
    client = new McpHttpClient(server.url);
    pending.client = client;
    const tools = await client.connect({ signal: controller.signal });
    if (state.closing) { await client.close({ keepalive: true }); return; }
    server.url = client.url;
    server.protocolVersion = client.protocolVersion;
    server.serverInfo = client.serverInfo;
    server.tools = tools.map((tool) => ({
      name: tool.name,
      title: tool.title || "",
      description: tool.description || "",
      inputSchema: tool.inputSchema || { type: "object", properties: {} },
      annotations: tool.annotations || {},
    }));
    state.mcpConnections.set(server.id, { server, client, tools: server.tools });
    state.mcpStatus.set(server.id, { state: "connected", message: `${tools.length} tool${tools.length === 1 ? "" : "s"} · MCP ${client.protocolVersion}` });
    queueSave();
    toast(`${server.name}: ${tools.length} tool${tools.length === 1 ? "" : "s"} discovered`);
  } catch (error) {
    await client?.close({ keepalive: state.closing });
    if (state.closing) return;
    state.mcpConnections.delete(server.id);
    state.mcpStatus.set(server.id, { state: "error", message: error instanceof Error ? error.message : "MCP connection failed" });
    toast(`${server.name}: ${error instanceof Error ? error.message : "MCP connection failed"}`, 5_000);
  } finally {
    state.mcpPending.delete(pending);
    renderMcpList();
    updateToolCount();
  }
}

async function addMcp() {
  const url = elements.mcpUrl.value.trim();
  if (!url) { elements.mcpUrl.focus(); return; }
  const server = {
    id: messageId("mcp"),
    name: elements.mcpName.value.trim() || `MCP ${state.workspace.integrations.mcpServers.length + 1}`,
    url,
    enabled: true,
    protocolVersion: "",
    serverInfo: null,
    tools: [],
  };
  try {
    server.url = new McpHttpClient(server.url).url;
  } catch (error) {
    toast(error instanceof Error ? error.message : "Invalid local MCP URL", 5_000);
    return;
  }
  state.workspace.integrations.mcpServers.push(server);
  elements.mcpName.value = "";
  elements.mcpUrl.value = "";
  queueSave();
  renderMcpList();
  await connectMcp(server);
}

async function mcpAction(target) {
  const id = target.dataset.serverId;
  const server = state.workspace.integrations.mcpServers.find((item) => item.id === id);
  if (!server) return;
  if (target.dataset.action === "connect") await connectMcp(server);
  if (target.dataset.action === "toggle") {
    server.enabled = target.checked;
    queueSave();
    updateToolCount();
  }
  if (target.dataset.action === "remove") {
    if (!window.confirm(`Remove MCP endpoint “${server.name}”?`)) return;
    await state.mcpConnections.get(id)?.client.close();
    state.mcpConnections.delete(id);
    state.mcpStatus.delete(id);
    state.workspace.integrations.mcpServers = state.workspace.integrations.mcpServers.filter((item) => item.id !== id);
    renderMcpList();
    updateToolCount();
    queueSave();
  }
}

async function verifyFirecrawl() {
  syncIntegrationsFromForm();
  elements.testFirecrawl.disabled = true;
  elements.firecrawlStatus.textContent = "Testing local /v2/search…";
  try {
    await testFirecrawl(state.workspace.integrations.firecrawl.url);
    elements.firecrawlStatus.textContent = "Reachable; search returned a valid response.";
    toast("Firecrawl is reachable");
  } catch (error) {
    elements.firecrawlStatus.textContent = error instanceof Error ? error.message : "Firecrawl test failed.";
    toast(elements.firecrawlStatus.textContent, 5_000);
  } finally {
    elements.testFirecrawl.disabled = false;
    queueSave();
  }
}

function handleSessionFormInput(event) {
  syncSessionFromForm({
    contextChanged: event.target === elements.systemPrompt || event.target === elements.contextWindow,
  });
  renderSessions();
  if (event.target === elements.systemPrompt || event.target === elements.contextWindow) renderContextMeter();
  queueSave();
}

function handleIntegrationInput(event) {
  if (event?.target === elements.rawWebEnabled && elements.rawWebEnabled.checked) elements.firecrawlEnabled.checked = false;
  if (event?.target === elements.firecrawlEnabled && elements.firecrawlEnabled.checked) elements.rawWebEnabled.checked = false;
  syncIntegrationsFromForm();
  updateToolCount();
  queueSave();
}

function setFeatureMatrix(enabled) {
  const hasBackgroundRequest = [...state.requests.keys()].some((id) => id !== session().id);
  if (!enabled && hasBackgroundRequest) {
    toast("Stop background chat generations before disabling Parallel chats.", 5_000);
    return;
  }
  const previousFeatures = { ...state.workspace.integrations.features };
  for (const control of Object.values(featureControls)) control.checked = enabled;
  syncIntegrationsFromForm();
  if (enabled) for (const item of state.workspace.sessions) hydrateScrapedImageResources(item);
  const current = session();
  for (const item of state.workspace.sessions) item.parameters.maxTokens = enabled ? null : 8192;
  writeParameters(current.parameters);
  const changed = FEATURE_KEYS.filter((key) => previousFeatures[key] !== featureEnabled(key));
  refreshFeatureChanges(changed);
  queueSave();
}

function handleFeatureInput(event) {
  if (!elements.featureParallelSessions.checked
      && [...state.requests.keys()].some((id) => id !== session().id)) {
    elements.featureParallelSessions.checked = true;
    toast("Stop background chat generations before disabling Parallel chats.", 5_000);
  }
  const previousFeatures = { ...state.workspace.integrations.features };
  const previousAuto = previousFeatures.autoMaxTokens;
  const previousImageReads = previousFeatures.imageReads;
  if (elements.writeToolsEnabled.checked) {
    elements.readToolsEnabled.checked = true;
  }
  syncIntegrationsFromForm();
  if (!previousImageReads && featureEnabled("imageReads")) {
    for (const item of state.workspace.sessions) hydrateScrapedImageResources(item);
  }
  const current = session();
  if (previousAuto !== featureEnabled("autoMaxTokens")) {
    for (const item of state.workspace.sessions) item.parameters.maxTokens = featureEnabled("autoMaxTokens") ? null : 8192;
    writeParameters(current.parameters);
  }
  const changed = FEATURE_KEYS.filter((key) => previousFeatures[key] !== featureEnabled(key));
  refreshFeatureChanges(changed);
  queueSave();
}

function installCheckboxPainter(container, rowSelector, groupAttribute, commit) {
  let gesture = null;
  let suppressClickUntil = 0;

  const checkboxAt = (node) => {
    if (!(node instanceof Element)) return null;
    const row = node.closest(rowSelector);
    if (!row || !container.contains(row)) return null;
    return row.querySelector("input[type='checkbox']");
  };
  const paint = (checkbox) => {
    if (!gesture || !checkbox || checkbox.disabled || gesture.visited.has(checkbox)) return;
    checkbox.checked = gesture.checked;
    gesture.visited.add(checkbox);
  };
  const groupFor = (checkbox) => checkbox?.dataset[groupAttribute]
    || checkbox?.closest(rowSelector)?.dataset[groupAttribute]
    || "";
  const finish = (event) => {
    if (!gesture || (event?.pointerId != null && event.pointerId !== gesture.pointerId)) return;
    const completed = gesture;
    gesture = null;
    suppressClickUntil = performance.now() + 700;
    try { container.releasePointerCapture(completed.pointerId); } catch { /* The pointer may already be released. */ }
    commit(completed.origin);
  };

  container.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const checkbox = checkboxAt(event.target);
    if (!checkbox || checkbox.disabled) return;
    event.preventDefault();
    checkbox.focus({ preventScroll: true });
    const checked = !checkbox.checked;
    if (event.shiftKey) {
      const group = groupFor(checkbox);
      for (const candidate of container.querySelectorAll(`${rowSelector} input[type='checkbox']`)) {
        if (!candidate.disabled && groupFor(candidate) === group) candidate.checked = checked;
      }
      suppressClickUntil = performance.now() + 700;
      commit(checkbox);
      return;
    }
    gesture = { pointerId: event.pointerId, checked, origin: checkbox, visited: new Set() };
    paint(checkbox);
    try { container.setPointerCapture(event.pointerId); } catch { /* Pointer capture is optional. */ }
  });
  container.addEventListener("pointermove", (event) => {
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    paint(checkboxAt(document.elementFromPoint(event.clientX, event.clientY)));
  });
  container.addEventListener("pointerup", finish);
  container.addEventListener("pointercancel", finish);
  container.addEventListener("lostpointercapture", finish);
  container.addEventListener("click", (event) => {
    if (performance.now() > suppressClickUntil || !checkboxAt(event.target)) return;
    event.preventDefault();
  }, true);
}

elements.connect.addEventListener("click", connect);
elements.newChat.addEventListener("click", newSession);
elements.renameChat.addEventListener("click", renameSession);
elements.deleteChat.addEventListener("click", deleteSession);
elements.sessions.addEventListener("click", (event) => {
  const target = event.target.closest("[data-session-id]");
  if (target) switchSession(target.dataset.sessionId);
});
elements.composer.addEventListener("submit", send);
elements.stop.addEventListener("click", stop);
elements.attach.addEventListener("click", () => elements.attachmentFiles.click());
elements.attachmentFiles.addEventListener("change", () => addAttachments([...elements.attachmentFiles.files]));
elements.exportButton.addEventListener("click", exportState);
elements.exportMarkdown.addEventListener("click", exportActiveMarkdown);
elements.copyMarkdown.addEventListener("click", copyActiveMarkdown);
elements.shareMarkdown.addEventListener("click", shareActiveMarkdown);
elements.undo.addEventListener("click", undoDelete);
elements.featureEnableAll.addEventListener("click", () => setFeatureMatrix(true));
elements.featureDisableAll.addEventListener("click", () => setFeatureMatrix(false));
elements.contextMeter.addEventListener("click", openContextDialog);
elements.openNavigator.addEventListener("click", openContextDialog);
elements.openWorkspace.addEventListener("click", openWorkspaceDialog);
elements.printChat.addEventListener("click", () => window.print());
elements.importButton.addEventListener("click", () => elements.importFile.click());
elements.importFile.addEventListener("change", () => importState(elements.importFile.files?.[0]));
elements.saveEdit.addEventListener("click", (event) => { event.preventDefault(); saveEdit(); });
elements.addMcp.addEventListener("click", addMcp);
elements.mcpList.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (target && target.type !== "checkbox") mcpAction(target);
});
elements.mcpList.addEventListener("change", (event) => {
  const target = event.target.closest("[data-action='toggle']");
  if (target) mcpAction(target);
});
elements.testFirecrawl.addEventListener("click", verifyFirecrawl);
elements.compactSoft.addEventListener("click", compactSoft);
elements.autoCompactSoft.addEventListener("input", updateAutoCompaction);
elements.deleteSelectedContext.addEventListener("click", deleteSelectedContext);
elements.compactSelectedContext.addEventListener("click", compactSelectedContext);
elements.compactContextReads.addEventListener("click", compactContextReads);
elements.autoCompactContextReads.addEventListener("input", updateAutoCompaction);
elements.compactNormal.addEventListener("click", compactNormal);
elements.restoreContext.addEventListener("click", restoreContext);
elements.selectOlderContext.addEventListener("click", selectOlderContext);
elements.clearContextSelection.addEventListener("click", clearContextSelection);
elements.closeContext.addEventListener("click", () => elements.contextDialog.close());
elements.transcriptSearch.addEventListener("input", renderTranscriptSearch);
elements.compactionPrompt.addEventListener("input", () => {
  session().compactionPrompt = elements.compactionPrompt.value;
  queueSave();
});
elements.closeWorkspace.addEventListener("click", () => elements.workspaceDialog.close());
elements.addTodo.addEventListener("click", addTodo);
elements.clearTodosExceptRecent.addEventListener("click", clearTodosExceptRecent);
elements.todoInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") { event.preventDefault(); addTodo(); }
});
elements.newDocument.addEventListener("click", () => startNewDocument());
elements.openInstructions.addEventListener("click", () => {
  const existing = findDocument(session(), "instructions.md");
  if (existing) { state.selectedDocumentId = existing.id; renderWorkspaceDialog(); }
  else startNewDocument("instructions.md");
});
elements.documentSelect.addEventListener("change", () => {
  state.selectedDocumentId = elements.documentSelect.value;
  if (state.selectedDocumentId) renderWorkspaceDialog();
  else startNewDocument();
});
elements.documentRevision.addEventListener("change", selectDocumentRevision);
elements.saveDocument.addEventListener("click", saveDocumentFromEditor);
document.querySelector("#model-document").addEventListener("click", openDocumentChat);
elements.prompt.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    elements.composer.requestSubmit();
  }
});

for (const input of [
  elements.model, elements.systemPrompt, elements.temperature, elements.topP,
  elements.maxTokens, elements.contextWindow, elements.seed, elements.reasoningEffort, elements.enableThinking, elements.prompt,
]) input.addEventListener("input", handleSessionFormInput);
for (const input of [
  elements.approval, elements.maxToolRounds, elements.ocrV1, elements.ocrV2, elements.ocrOff, elements.firecrawlEnabled, elements.forceRead,
  elements.firecrawlUrl, elements.firecrawlLimit, elements.rawWebEnabled, elements.rawWebIndex, elements.rawWebLimit,
]) input.addEventListener("input", handleIntegrationInput);
for (const input of Object.values(featureControls)) input.addEventListener("input", handleFeatureInput);
installCheckboxPainter(
  document.querySelector("#feature-matrix"),
  ".feature-row",
  "featureGroup",
  (checkbox) => handleFeatureInput({ target: checkbox }),
);
installCheckboxPainter(elements.compactionMessages, ".compaction-entry", "selectionKind", () => {});

window.addEventListener("pagehide", () => {
  state.closing = true;
  unsubscribeEngine?.(); unsubscribeEngine = null;
  loadController?.abort();
  if (ownsEngine) engine.unload();
  else for (const current of state.workspace.sessions) engine.forgetSession(current.id);
  for (const pending of state.mcpPending) { pending.controller.abort(); void pending.client?.close({ keepalive: true }); }
  for (const connection of state.mcpConnections.values()) void connection.client.close({ keepalive: true });
  state.mcpConnections.clear();
  speech.dispose();
  for (const request of state.requests.values()) request.controller.abort();
  clearAdvancedLint();
  void terminateOcrWorker();
  if (state.storageReady) {
    state.workspace.savedAt = new Date().toISOString();
    persist(state.workspace);
  }
  void persist.flush();
});
window.addEventListener("pageshow", () => { state.closing = false; unsubscribeEngine ||= engine.subscribe(updateLocalStatus); });

async function bootstrap() {
  if (ephemeral) {
    const home = document.querySelector('a[aria-label="mllm.shel.sh home"]');
    home?.removeAttribute("href");
    const intro = elements.empty.querySelector("p");
    if (intro) intro.textContent = "Edit the prepared draft, then send when ready. This chat is discarded when its window closes.";
    const footer = document.querySelector(".settings .storage-note");
    if (footer) footer.textContent = "Ephemeral: this chat and its attachments stay in memory until you close the window.";
  }
  try {
    const stored = ephemeral ? await receiveEditor() : await loadWorkspace();
    if (stored) {
      state.workspace = parseWorkspaceDocument(stored);
      resetContextStats();
    }
    state.storageReady = !ephemeral;
    elements.storageStatus.textContent = ephemeral ? "Ephemeral chat · cleared on close" : stored ? "Restored from this browser." : "Saved automatically in this browser.";
  } catch (error) {
    state.workspace = createWorkspace();
    resetContextStats();
    elements.storageStatus.textContent = `Browser persistence unavailable: ${error instanceof Error ? error.message : String(error)}`;
  }
  writeIntegrations();
  loadSessionIntoForm();
  renderAll();
  if (state.storageReady) queueSave();
}

elements.model.addEventListener("change", () => updateLocalStatus(engine.status));
elements.unload.addEventListener("click", () => { loadController?.abort(); engine.unload(); });
elements.clearModels.addEventListener("click", async () => {
  if (!confirm("Remove cached chat-model downloads? Saved chats and speech/OCR models stay intact.")) return;
  try { await clearModelCache(); toast("Chat-model download cache cleared"); } catch (error) { toast(error.message); }
});
for (const [value, label] of Object.entries(RAW_SEARCH_INDEXES)) {
  const option = document.createElement("option"); option.value = value; option.textContent = label; elements.rawWebIndex.append(option);
}
for (const [name, url, note] of RAW_SOURCES) {
  const item = document.createElement("li"), link = document.createElement("a");
  link.textContent = name; link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer";
  item.append(link, ` — ${note}`); document.querySelector("#raw-sources").append(item);
}
let unsubscribeEngine = engine.subscribe(updateLocalStatus);
bootstrap();

export { conversationDocument };
