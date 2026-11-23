import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { getCaptionApiBaseUrl } from "../src/utils/caption-api-config.ts";

test("photo API configuration rejects missing or unsafe addresses and normalizes slashes", () => {
  assert.equal(getCaptionApiBaseUrl('/api'), '/api');
  assert.equal(getCaptionApiBaseUrl(" https://api.crackd.ai/ "), "https://api.crackd.ai");
  assert.equal(getCaptionApiBaseUrl("http://localhost:4000/"), "http://localhost:4000");
  for (const value of [undefined, "", "http://external.test", "https://user:password@external.test", "https://external.test/?secret=value"]) {
    assert.throws(() => getCaptionApiBaseUrl(value));
  }
});

test("deployment validation fails before a missing photo API can ship", () => {
  const cwd = mkdtempSync(join(tmpdir(), "photo-api-config-"));
  try {
    const script = fileURLToPath(new URL("./check-api-config.mjs", import.meta.url));
    const result = spawnSync(process.execPath, ["--experimental-strip-types", script], {
      cwd,
      env: { ...process.env, NEXT_PUBLIC_API_BASE_URL: "" },
      encoding: "utf8",
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /set NEXT_PUBLIC_API_BASE_URL/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("upload requests reach the configured API using the signed-in user's JWT", async () => {
  const oldFetch = globalThis.fetch;
  const oldBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  const calls = [];
  const accessToken = `header.${Buffer.from(JSON.stringify({ role: "authenticated", sub: "student" })).toString("base64url")}.signature`;
  const source = readFileSync(new URL("../src/app/actions/captions/generate-captions-action.ts", import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const api = {};
  new Function("require", "exports", outputText)((name) => {
    if (name === "@/utils/caption-api-config") return { getCaptionApiBaseUrl };
    if (name === "@supabase/supabase-js" || name === "@/utils/caption-job-client") return {};
    throw new Error(`Unexpected import: ${name}`);
  }, api);

  try {
    process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.crackd.ai/";
    globalThis.fetch = async (url, options) => {
      calls.push({ url, options });
      if (url === "/api/auth/access-token") return Response.json({ accessToken, userId: "student" });
      return Response.json(url.endsWith("generate-presigned-url")
        ? { presignedUrl: "https://upload.test/signed", cdnUrl: "https://images.test/photo.png" }
        : { imageId: "uploaded-image" });
    };
    const signed = await api.generatePresignedUrl("image/png");
    assert.equal(signed.cdnUrl, "https://images.test/photo.png");
    const id = await api.uploadImageFromUrl(signed.cdnUrl);
    assert.equal(id.imageId, "uploaded-image");
    const external = calls.filter(({ url }) => url.startsWith("https://"));
    assert.deepEqual(external.map(({ url }) => url), [
      "https://api.crackd.ai/pipeline/generate-presigned-url",
      "https://api.crackd.ai/pipeline/upload-image-from-url",
    ]);
    for (const { options } of external) {
      assert.equal(options.method, "POST");
      assert.equal(options.headers.Authorization, `Bearer ${accessToken}`);
    }
    assert.deepEqual(JSON.parse(external[1].options.body), { imageUrl: signed.cdnUrl, isCommonUse: false });
    globalThis.fetch = async (url) => url === "/api/auth/access-token"
      ? Response.json({ accessToken, userId: "student" })
      : Response.json({ message: "Invalid authorization token" }, { status: 401 });
    await assert.rejects(api.generatePresignedUrl("image/png"), /photo service could not authorize/);
    process.env.NEXT_PUBLIC_API_BASE_URL = "";
    const before = external.length;
    await assert.rejects(api.generatePresignedUrl("image/png"), /temporarily unavailable/);
    assert.equal(calls.filter(({ url }) => url.startsWith("https://")).length, before);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldBase === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = oldBase;
  }
});
