import { scrapeFirecrawl, searchFirecrawl } from "./firecrawl.js";
import { scrapeRaw, searchRaw } from "./raw-web.js";
import { mcpFunctionName, mcpResultText, mcpToolsForOpenAi } from "./mcp.js";
import { ocrImageAttachment } from "./ocr.js";

export const OCR_TOOL_NAME = "ocr_attachment";
export const SEARCH_TOOL_NAME = "web_search";
export const SCRAPE_TOOL_NAME = "web_scrape";
export const CONTEXT_TOOL_NAME = "context_read";
export const VIEW_IMAGE_TOOL_NAME = "view_image";
export const RESOURCE_SEARCH_TOOL_NAME = "resource_search";
export const TODO_TOOL_NAME = "todo_update";
export const READ_DOCUMENT_TOOL_NAME = "read_document";
export const PUT_DOCUMENT_TOOL_NAME = "put_document";
export const READ_INSTRUCTIONS_TOOL_NAME = "instructions_read";
export const PUT_INSTRUCTIONS_TOOL_NAME = "instructions_put";

const LOCAL_TOOL_NAMES = new Set([
  CONTEXT_TOOL_NAME,
  VIEW_IMAGE_TOOL_NAME,
  RESOURCE_SEARCH_TOOL_NAME,
  TODO_TOOL_NAME,
  READ_DOCUMENT_TOOL_NAME,
  PUT_DOCUMENT_TOOL_NAME,
  READ_INSTRUCTIONS_TOOL_NAME,
  PUT_INSTRUCTIONS_TOOL_NAME,
]);

function resourceHasImages(resource) {
  return resource?.sectionMeta?.some((section) => Array.isArray(section?.images) && section.images.length);
}

function localToolEnabled(name, integrations, context = {}) {
  if (name === CONTEXT_TOOL_NAME) return integrations.localTools?.context === true;
  if (name === VIEW_IMAGE_TOOL_NAME) {
    return integrations.localTools?.images === true && (context.resources ?? []).some(resourceHasImages);
  }
  if (name === RESOURCE_SEARCH_TOOL_NAME) {
    return integrations.localTools?.context === true
      && (context.resources ?? []).some((resource) => Array.isArray(resource.readSections) && resource.readSections.length);
  }
  if (name === TODO_TOOL_NAME) return integrations.localTools?.todos === true;
  if (name === READ_DOCUMENT_TOOL_NAME || name === READ_INSTRUCTIONS_TOOL_NAME) return integrations.localTools?.read === true;
  if (name === PUT_DOCUMENT_TOOL_NAME || name === PUT_INSTRUCTIONS_TOOL_NAME) return integrations.localTools?.write === true;
  return false;
}

export function parseToolArguments(value) {
  if (value == null || value === "") return {};
  if (typeof value === "object") return value;
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("arguments must be an object");
    return parsed;
  } catch (error) {
    throw new Error(`Tool arguments were not valid JSON: ${error.message}`);
  }
}

export function openAiTools(integrations, mcpConnections = new Map(), options = {}) {
  const tools = [];
  const readRule = integrations.requireRead ? " Existing documents require a current read receipt before editing." : "";
  const resources = Array.isArray(options.resources) ? options.resources : [];
  const imageResources = integrations.localTools?.images === true ? resources.filter(resourceHasImages) : [];
  const searchableResources = integrations.localTools?.context === true
    ? resources.filter((resource) => Array.isArray(resource.readSections) && resource.readSections.length)
    : [];
  if (integrations.ocr.enabled) {
    tools.push({
      type: "function",
      function: {
        name: OCR_TOOL_NAME,
        description: `Read visible text from an image attached anywhere in this chat using the browser's local ${integrations.ocr.engine === "paddle" ? "Paddle" : "Tesseract"} OCR runtime. Pass its attachment id or exact filename.`,
        parameters: {
          type: "object",
          properties: { attachment: { type: "string", description: "Attachment id or exact filename." } },
          required: ["attachment"],
          additionalProperties: false,
        },
      },
    });
  }
  if (integrations.firecrawl.enabled || integrations.rawWeb?.enabled) {
    tools.push({
      type: "function",
      function: {
        name: SEARCH_TOOL_NAME,
        description: integrations.rawWeb?.enabled ? "Search the selected public index directly over browser CORS. Returns source URLs and descriptions; use web_scrape for full text. This index does not cover the entire web." : "Search the web through the user's local Firecrawl /v2 service and return source URLs plus scraped Markdown.",
        parameters: {
          type: "object",
          properties: { query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 10 } },
          required: ["query"],
          additionalProperties: false,
        },
      },
    }, {
      type: "function",
      function: {
        name: SCRAPE_TOOL_NAME,
        description: integrations.rawWeb?.enabled ? "Read a public http(s) raw file, API or page directly over CORS. Unknown public URLs are allowed. If unreadable, ask the user for the exact file or page content; never invent it." : "Scrape one public http(s) URL through the user's local Firecrawl /v2 service and return clean Markdown.",
        parameters: {
          type: "object",
          properties: { url: { type: "string" } },
          required: ["url"],
          additionalProperties: false,
        },
      },
    });
  }
  if (imageResources.length) {
    tools.push({
      type: "function",
      function: {
        name: VIEW_IMAGE_TOOL_NAME,
        description: "View one exact image discovered in an earlier Firecrawl result. Use this whenever an indexed scrape exposes a relevant image instead of claiming images are unavailable. The browser visibly renders it in chat after approval and shows its source subsection. Pass the exact listed URL; section is optional because the browser can locate it.",
        parameters: {
          type: "object",
          properties: {
            resource_id: { type: "string", enum: imageResources.map((resource) => resource.id) },
            section: { type: "integer", minimum: 1, description: "Optional one-based section containing the image; omit it to locate the exact URL across the resource." },
            url: { type: "string", description: "Exact scraped image URL listed for that section." },
          },
          required: ["resource_id", "url"],
          additionalProperties: false,
        },
      },
    });
  }
  if (integrations.localTools?.context === true) {
    tools.push({
      type: "function",
      function: {
        name: CONTEXT_TOOL_NAME,
        description: "Read browser-local conversation material that is not automatically projected: the timeline, one exact original message, its optional reasoning, a compaction, or one ordered section of a long browser-tool resource.",
        parameters: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["timeline", "message", "reasoning", "compaction", "resource"] },
            id: { type: "string", description: "Message, compaction, or resource id when required." },
            section: { type: "integer", minimum: 1, description: "One-based resource section." },
          },
          required: ["kind"],
          additionalProperties: false,
        },
      },
    });
  }
  if (searchableResources.length) {
    tools.push({
      type: "function",
      function: {
        name: RESOURCE_SEARCH_TOOL_NAME,
        description: "Search the fast browser-local word index for a long result that was already opened with context_read. Returns only matching section links and excerpts, without expanding the full resource.",
        parameters: {
          type: "object",
          properties: {
            resource_id: { type: "string", enum: searchableResources.map((resource) => resource.id) },
            query: { type: "string" },
          },
          required: ["resource_id", "query"],
          additionalProperties: false,
        },
      },
    });
  }
  if (integrations.localTools?.read === true) {
    tools.push({
      type: "function",
      function: {
        name: READ_DOCUMENT_TOOL_NAME,
        description: "Read a browser-local editor document with revision, stable per-line hashes, and lint diagnostics." + readRule,
        parameters: {
          type: "object",
          properties: { name: { type: "string", description: "Exact document name." } },
          required: ["name"],
          additionalProperties: false,
        },
      },
    }, {
      type: "function",
      function: {
        name: READ_INSTRUCTIONS_TOOL_NAME,
        description: "Open the browser-local instructions.md document with hashline revision data and diagnostics.",
        parameters: { type: "object", properties: {}, additionalProperties: false },
      },
    });
  }
  if (integrations.localTools?.write === true) {
    const putParameters = {
      type: "object",
      properties: {
        name: { type: "string" },
        language: { type: "string" },
        expected_revision: { type: "integer", minimum: 1 },
        content: { type: "string", description: "Complete replacement content. Use edits for a smaller hashline patch." },
        from_response: { type: "boolean", const: true, description: "Use the exact assistant text before its final standalone DONE line as complete replacement content." },
        edits: {
          type: "array",
          items: {
            type: "object",
            properties: {
              line_hash: { type: "string" },
              end_hash: { type: "string" },
              content: { type: "string" },
            },
            required: ["line_hash", "content"],
            additionalProperties: false,
          },
        },
      },
      required: ["name"],
      anyOf: [{ required: ["from_response"] }, { required: ["content"] }, { required: ["edits"] }],
      additionalProperties: false,
    };
    tools.push({
      type: "function",
      function: {
        name: PUT_DOCUMENT_TOOL_NAME,
        description: "Create, replace, or hashline-edit a browser-local document. Preferred full-document workflow: write the Markdown/code normally in this assistant response, put DONE alone on the final line, then call put_document with name, optional language/expected_revision, and from_response=true. Do not JSON-escape or duplicate the document in tool arguments; the browser stores the exact response text before DONE. For a small edit, read the current revision and pass edits with stable line hashes. Every successful PUT creates an immutable diffable revision." + readRule,
        parameters: putParameters,
      },
    }, {
      type: "function",
      function: {
        name: PUT_INSTRUCTIONS_TOOL_NAME,
        description: "Create, replace, or hashline-edit instructions.md. For a full document, write it normally in this response, end with DONE on its own line, and call instructions_put with from_response=true; never squeeze the whole document into JSON. For a small edit, use hashline edits after instructions_read." + readRule,
        parameters: {
          ...putParameters,
          properties: Object.fromEntries(Object.entries(putParameters.properties).filter(([key]) => key !== "name")),
          required: [],
          anyOf: [{ required: ["from_response"] }, { required: ["content"] }, { required: ["edits"] }],
        },
      },
    });
  }
  if (integrations.localTools?.todos === true) {
    tools.push({
      type: "function",
      function: {
        name: TODO_TOOL_NAME,
        description: "Read or update the visible browser-local TODO checklist for this chat.",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["list", "add", "set", "remove"] },
            id: { type: "string" },
            text: { type: "string" },
            done: { type: "boolean" },
          },
          required: ["action"],
          additionalProperties: false,
        },
      },
    });
  }
  for (const connection of mcpConnections.values()) {
    if (!connection.server.enabled || !connection.tools.length) continue;
    tools.push(...mcpToolsForOpenAi(connection.server, connection.tools));
  }
  return tools;
}

function findAttachment(attachments, reference) {
  const exact = attachments.find((item) => item.id === reference || item.name === reference);
  if (exact) return exact;
  const normalized = String(reference).toLowerCase();
  const partial = attachments.filter((item) => item.name.toLowerCase().includes(normalized));
  if (partial.length === 1) return partial[0];
  throw new Error(partial.length ? `Attachment reference ${reference} is ambiguous.` : `Attachment ${reference} is not present in this chat.`);
}

export async function executeTool(call, context) {
  const name = call?.function?.name;
  const args = parseToolArguments(call?.function?.arguments);
  if (name === OCR_TOOL_NAME) {
    if (context.integrations.ocr?.enabled !== true) throw new Error("Local image OCR is disabled.");
    const attachment = findAttachment(context.attachments, args.attachment);
    return ocrImageAttachment(attachment, {
      engine: context.integrations.ocr.engine,
      onProgress: context.onProgress,
      signal: context.signal,
    });
  }
  if (name === SEARCH_TOOL_NAME) {
    if (!context.integrations.rawWeb?.enabled && !context.integrations.firecrawl?.enabled) throw new Error("Web search is disabled.");
    const result = context.integrations.rawWeb?.enabled ? await searchRaw(args, { ...context.integrations.rawWeb, defaultLimit: context.integrations.rawWeb.limit, signal: context.signal }) : await searchFirecrawl(context.integrations.firecrawl.url, args, {
      defaultLimit: context.integrations.firecrawl.limit,
      signal: context.signal,
    });
    return context.storeResource ? context.storeResource(result, { kind: "firecrawl-search", name: `Search: ${args.query}`, sourceTool: name }) : result;
  }
  if (name === SCRAPE_TOOL_NAME) {
    if (!context.integrations.rawWeb?.enabled && !context.integrations.firecrawl?.enabled) throw new Error("Web scrape is disabled.");
    const result = context.integrations.rawWeb?.enabled ? await scrapeRaw(args, { signal: context.signal }) : await scrapeFirecrawl(context.integrations.firecrawl.url, args, { signal: context.signal });
    return context.storeResource ? context.storeResource(result, { kind: "firecrawl-scrape", name: `Scrape: ${args.url}`, sourceTool: name, sourceUrl: args.url }) : result;
  }
  if (LOCAL_TOOL_NAMES.has(name)) {
    if (!localToolEnabled(name, context.integrations, context)) throw new Error(`The browser-local ${name} tool is disabled.`);
    if (!context.executeLocalTool) throw new Error(`The browser-local ${name} handler is unavailable.`);
    return context.executeLocalTool(name, args, call);
  }
  for (const connection of context.mcpConnections.values()) {
    const tool = connection.tools.find((candidate) => mcpFunctionName(connection.server.id, candidate.name) === name);
    if (tool) return mcpResultText(await connection.client.callTool(tool.name, args, { signal: context.signal }));
  }
  throw new Error(`No enabled browser tool is registered as ${name}.`);
}
