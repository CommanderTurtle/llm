import assert from "node:assert/strict";
import test from "node:test";
import { AutoTokenizer, env } from "../resources/models/transformers.js";
import { configureBonsaiSources, modelFetch } from "../src/local-model-assets.js";
import { BONSAI, MODEL_FILES } from "../src/local-model-catalog.js";

test("the bundled tokenizer discovers and loads its files from the pinned revision", async () => {
  const keys = ["remotePathTemplate", "allowLocalModels", "useBrowserCache", "useWasmCache", "useFSCache", "fetch"];
  const previous = Object.fromEntries(keys.map((key) => [key, env[key]]));
  const requests = [];
  const fixtures = new Map([
    [MODEL_FILES["tokenizer_config.json"].url, { tokenizer_class: "PreTrainedTokenizerFast", unk_token: "[UNK]" }],
    [MODEL_FILES["tokenizer.json"].url, {
      version: "1.0", added_tokens: [], normalizer: null, post_processor: null, decoder: null,
      pre_tokenizer: { type: "Whitespace" }, model: { type: "WordLevel", unk_token: "[UNK]", vocab: { "[UNK]": 0, hello: 1 } },
    }],
  ]);
  try {
    configureBonsaiSources(env);
    env.useFSCache = false;
    env.fetch = async (url, options) => {
      requests.push({ url: String(url), range: new Headers(options?.headers).get("range") });
      return fixtures.has(String(url)) ? Response.json(fixtures.get(String(url))) : new Response(null, { status: 404 });
    };
    const tokenizer = await AutoTokenizer.from_pretrained(BONSAI.id, { revision: BONSAI.revision });
    assert.deepEqual(tokenizer.encode("hello"), [1]);
    assert.ok(requests.some(({ url, range }) => url === MODEL_FILES["tokenizer_config.json"].url && range === "bytes=0-0"));
    assert.ok(requests.every(({ url }) => url.startsWith(`https://huggingface.co/${BONSAI.id}/resolve/${BONSAI.revision}/`)));
  } finally {
    Object.assign(env, previous);
  }
});

test("the asset fetcher still rejects mutable revisions and unlisted files", async () => {
  const get = modelFetch();
  assert.equal((await get(MODEL_FILES["tokenizer.json"].url.replace(BONSAI.revision, "main"))).status, 404);
  assert.equal((await get(MODEL_FILES["tokenizer.json"].url.replace("tokenizer.json", "unknown.onnx"))).status, 404);
});
