import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as gallery from "../src/lib/caption-gallery.ts";

const { outputText } = ts.transpileModule(
  readFileSync(
    new URL(
      "../src/app/actions/captions/fetch-popular-captions-action.ts",
      import.meta.url,
    ),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
    },
  },
);

function loadAction({
  data = { captions: [], totalCount: 0 },
  error = null,
} = {}) {
  const calls = [];
  let clients = 0;
  const exports = {};
  new Function("require", "exports", "console", outputText)(
    (name) => {
      if (name === "@/lib/caption-gallery") return gallery;
      if (name === "@/utils/supabase/server")
        return {
          createClient: async () => {
            clients++;
            return {
              rpc: async (name, args) => {
                calls.push({ name, args });
                return { data, error };
              },
            };
          },
        };
      throw new Error("Unexpected dependency: " + name);
    },
    exports,
    { error() {} },
  );
  return { ...exports, calls, clientCount: () => clients };
}

const seed = "00000000-0000-4000-8000-000000000001";

test("every sort reaches the database before pagination, including browsing beyond 100", async () => {
  const data = {
    captions: [{ id: "later", like_count: -10 }],
    totalCount: 6200,
  };
  const action = loadAction({ data });
  for (const { key: sort } of gallery.GALLERY_SORT_OPTIONS) {
    const page = await action.fetchCaptionGalleryPageAction({
      sort,
      seed,
      offset: 120,
      limit: 24,
    });
    assert.deepEqual(page, data);
    assert.deepEqual(action.calls.at(-1), {
      name: "fetch_caption_gallery_page",
      args: {
        p_sort: sort,
        p_seed: sort === "random" ? seed : "",
        p_search_pattern: "",
        p_offset: 120,
        p_limit: 24,
      },
    });
  }
});

test("random pagination reuses the server page seed without inventing a new shuffle", async () => {
  const action = loadAction();
  await action.fetchCaptionGalleryPageAction({ sort: "random", seed });
  await action.fetchCaptionGalleryPageAction({
    sort: "random",
    seed,
    offset: 24,
  });
  assert.deepEqual(
    action.calls.map((c) => c.args.p_seed),
    [seed, seed],
  );
  assert.deepEqual(
    action.calls.map((c) => c.args.p_offset),
    [0, 24],
  );
});

test("search escapes literal SQL wildcards and is applied with every sort", async () => {
  const action = loadAction();
  for (const { key: sort } of gallery.GALLERY_SORT_OPTIONS) {
    await action.fetchCaptionGalleryPageAction({
      sort,
      seed,
      search: "  100% _ready  ",
    });
    assert.equal(
      action.calls.at(-1).args.p_search_pattern,
      "%100\\% \\_ready%",
    );
  }
  assert.equal(
    gallery.gallerySearchPattern("path\\caption"),
    "%path\\\\caption%",
  );
});

test("empty results retain the collection count, and database failures are surfaced safely", async () => {
  assert.deepEqual(await loadAction().fetchCaptionGalleryPageAction(), {
    captions: [],
    totalCount: 0,
  });
  for (const response of [
    { data: null },
    { error: { message: "Internal database detail" } },
  ]) {
    await assert.rejects(
      loadAction(response).fetchCaptionGalleryPageAction(),
      /^Error: Unable to load captions/,
    );
  }
});

test("invalid paging, sort, and missing random seeds are rejected before database access", async () => {
  const action = loadAction();
  for (const request of [
    { offset: -1 },
    { offset: NaN },
    { offset: 1000001 },
    { limit: 0 },
    { limit: 101 },
    { limit: 1.5 },
    { sort: "week" },
    { sort: "random" },
    { sort: "random", seed: "bad" },
    { seed: null },
  ]) {
    await assert.rejects(
      action.fetchCaptionGalleryPageAction(request),
      /Invalid gallery request/,
    );
  }
  assert.equal(action.clientCount(), 0);
});

test("search and sort URLs preserve punctuation, and clearing keeps the selected sort", () => {
  assert.equal(
    gallery.galleryHref("/", " Butler & midterms ", "lowest"),
    "/?q=Butler+%26+midterms&sort=lowest",
  );
  assert.equal(gallery.galleryHref("/", "", "random"), "/?sort=random");
  assert.equal(gallery.galleryHref("/", "", "recent"), "/");
  assert.equal(gallery.normalizeGallerySort("unknown"), "recent");
  assert.equal(gallery.normalizeGallerySort("highest"), "highest");
  assert.equal(gallery.normalizeGallerySearch(null), "");
  assert.equal(gallery.normalizeGallerySearch("x".repeat(250)).length, 200);
});
