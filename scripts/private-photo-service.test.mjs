import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import ts from 'typescript'
import { storedPhotoPath, isPublicIpv4, isUuid,
  PHOTO_BUCKET, POSTED_PHOTO_BUCKET, PHOTO_TYPES } from '../src/lib/photo-validation.ts'

function load(path, mocks) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(name => {
    if (name === 'server-only') return {}
    if (Object.hasOwn(mocks, name)) return mocks[name]
    throw new Error(`Unexpected dependency: ${name}`)
  }, exports)
  return exports
}
const owner = randomUUID()
const imageId = randomUUID()
const base = 'https://project.supabase.co'
const canonical = `${base}/storage/v1/object/public/${PHOTO_BUCKET}/${owner}/${imageId}.png`

test('stored-photo identifiers stay within this project and use exact owner and image IDs', () => {
  assert.deepEqual(storedPhotoPath(canonical, base), { owner, imageId, path: `${owner}/${imageId}.png` })
  for (const value of [canonical.replace(base, 'https://other.test'), canonical + '/extra',
    canonical.replace(owner, 'not-an-owner'), canonical.replace('.png', '.svg'),
    canonical.replace(imageId, '%2fsecret'), 'http://localhost/private.png']) {
    assert.equal(storedPhotoPath(value, base), null)
  }
})

test('remote photo downloads reject private, loopback, link-local, and carrier-grade IPs', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.1.1', '192.168.0.1',
    '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '999.1.2.3']) {
    assert.equal(isPublicIpv4(address), false, address)
  }
  assert.equal(isPublicIpv4('8.8.8.8'), true)
})

function authHarness(user = { id: owner, is_anonymous: false, app_metadata: {} }) {
  const clients = []
  const auth = load('../src/lib/photo-auth.ts', {
    '@supabase/supabase-js': { createClient: (_url, _key, options) => {
      clients.push(options)
      return { auth: { getUser: async token => {
        assert.equal(token, 'user-session-token')
        return { data: { user }, error: null }
      } } }
    } },
  })
  return { ...auth, clients }
}

test('photo API authenticates before creating a client that uses only the user JWT', async () => {
  const previous = { url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY }
  process.env.NEXT_PUBLIC_SUPABASE_URL = base
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-key'
  try {
    const auth = authHarness()
    await assert.rejects(auth.photoAuth(new Request('https://app.test/api/photo')),
      error => error.status === 401)
    assert.equal(auth.clients.length, 0)
    const request = () => new Request('https://app.test/api/photo', {
      headers: { Authorization: 'Bearer user-session-token' },
    })
    const result = await auth.photoAuth(request())
    assert.equal(result.user.id, owner)
    assert.equal(auth.clients.length, 2)
    assert.equal(await auth.clients[1].accessToken(), 'user-session-token')
    const anonymous = authHarness({ id: owner, is_anonymous: true })
    await assert.rejects(anonymous.photoAuth(request()), error => error.status === 401)
    assert.equal(anonymous.clients.length, 1)
  } finally {
    if (previous.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous.url
    if (previous.key === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previous.key
  }
})

test('private photo URL resolution signs only recognized stored objects', async () => {
  const auth = authHarness()
  const calls = []
  const { resolveStoredPhotoUrl } = load('../src/lib/stored-photo-url.ts', {
    './photo-validation': { PHOTO_BUCKET, storedPhotoPath },
  })
  const oldUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = base
  const supabase = { storage: { from: bucket => ({ createSignedUrl: async (path, duration) => {
    calls.push({ bucket, path, duration })
    return { data: { signedUrl: 'https://storage.test/signed-photo' } }
  } }) } }
  try {
    assert.equal(await resolveStoredPhotoUrl(supabase, canonical), 'https://storage.test/signed-photo')
    assert.equal(await resolveStoredPhotoUrl(supabase, 'https://images.test/old-photo.jpg'),
      'https://images.test/old-photo.jpg')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].bucket, PHOTO_BUCKET)
    assert.equal(calls[0].path, `${owner}/${imageId}.png`)
  } finally {
    if (oldUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = oldUrl
  }
  assert.ok(auth.PhotoServiceError)
})

test('signed-upload endpoint issues one owner-scoped path and rejects unsupported file types', async () => {
  const paths = []
  const auth = authHarness()
  const route = load('../src/app/api/pipeline/generate-presigned-url/route.ts', {
    'node:crypto': { randomUUID },
    '@/lib/photo-validation': { PHOTO_BUCKET, PHOTO_TYPES },
    '@/lib/photo-auth': { ...auth, photoAuth: async () => ({ user: { id: owner },
      supabase: { storage: { from: bucket => {
        assert.equal(bucket, PHOTO_BUCKET)
        return { createSignedUploadUrl: async path => {
          paths.push(path); return { data: { signedUrl: 'https://storage.test/upload-token' } }
        }, getPublicUrl: path => ({ data: { publicUrl: `${base}/${path}` } }) }
      } } } }) },
  })
  const request = type => new Request('https://app.test/api/pipeline/generate-presigned-url', {
    method: 'POST', body: JSON.stringify({ contentType: type }),
  })
  const response = await route.POST(request('image/png'))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match(paths[0], new RegExp(`^${owner}/[0-9a-f-]+\\.png$`))
  assert.equal((await route.POST(request('image/svg+xml'))).status, 400)
  assert.equal(paths.length, 1)
})

test('caption submission persists the owner and responds before scheduling generation', async () => {
  const auth = authHarness()
  const scheduled = []
  const workers = []
  const inserts = []
  const idempotencyKey = randomUUID()
  const jobId = randomUUID()
  let existing = null
  const supabase = { from(table) {
    return {
      select() { return this }, eq() { return this },
      insert(values) { inserts.push(values); return this },
      async maybeSingle() { return { data: table === 'images' ? { id: imageId } : existing } },
      async single() { return { data: { id: jobId }, error: null } },
    }
  } }
  const route = load('../src/app/api/pipeline/generate-captions/route.ts', {
    'next/server': { after: callback => scheduled.push(callback) },
    '@/lib/photo-validation': { isUuid },
    '@/lib/photo-auth': { ...auth, photoAuth: async () => ({ supabase, user: { id: owner } }) },
    '@/lib/photo-caption-jobs': { runPhotoCaptionJob: async (_auth, id) => workers.push(id) },
  })
  const oldKey = process.env.OPENAI_API_KEY
  process.env.OPENAI_API_KEY = 'test-only-configured-provider'
  const request = () => new Request('https://app.test/api/pipeline/generate-captions', {
    method: 'POST', headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ imageId, userId: 'untrusted-other-user' }),
  })
  try {
    const response = await route.POST(request())
    assert.equal(response.status, 202)
    assert.deepEqual(await response.json(), { jobId })
    assert.deepEqual(inserts, [{ user_id: owner, image_id: imageId,
      idempotency_key: idempotencyKey }])
    assert.equal(workers.length, 0)
    await scheduled[0]()
    assert.deepEqual(workers, [jobId])
    existing = { id: jobId, image_id: imageId, status: 'completed' }
    assert.equal((await route.POST(request())).status, 202)
    assert.equal(inserts.length, 1, 'the same request cannot create another job')
    assert.equal(scheduled.length, 1, 'completed jobs do not generate captions again')
  } finally {
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = oldKey
  }
})

function publishHarness({ captionOwner = owner, photoOwner = owner } = {}) {
  const copies = []
  const publications = []
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: owner } } }) },
    from(table) {
      const filters = {}
      return { select() { return this }, eq(key, value) { filters[key] = value; return this },
        async maybeSingle() { return { data: table === 'captions'
          ? filters.profile_id === captionOwner ? { image_id: imageId } : null
          : { url: canonical.replace(owner, photoOwner), profile_id: photoOwner } } },
      }
    },
    storage: { from: bucket => ({
      copy: async (source, destination, options) => {
        copies.push({ bucket, source, destination, options }); return { error: null }
      },
      getPublicUrl: path => ({ data: { publicUrl: `${base}/public-post/${path}` } }),
    }) },
    rpc: async (name, args) => { publications.push({ name, args }); return { error: null } },
  }
  const action = load('../src/app/actions/captions/update-caption-public-action.ts', {
    '@/utils/supabase/server': { createClient: async () => supabase },
    '@/lib/photo-validation': { PHOTO_BUCKET, POSTED_PHOTO_BUCKET, storedPhotoPath },
  }).updateCaptionPublicAction
  return { action, copies, publications }
}

test('posting an owned private photo copies it before the owner-scoped publish transaction', async () => {
  const oldBase = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = base
  try {
    const harness = publishHarness()
    assert.deepEqual(await harness.action(randomUUID(), true), { success: true })
    assert.equal(harness.copies[0].bucket, PHOTO_BUCKET)
    assert.equal(harness.copies[0].options.destinationBucket, POSTED_PHOTO_BUCKET)
    assert.equal(harness.publications[0].name, 'publish_photo_caption')
    assert.ok(harness.publications[0].args.p_image_url.startsWith(`${base}/public-post/`))
  } finally {
    if (oldBase === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = oldBase
  }
})

test('posting cannot copy another user\'s caption or private photo', async () => {
  const oldBase = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = base
  try {
    for (const args of [{ captionOwner: randomUUID() }, { photoOwner: randomUUID() }]) {
      const harness = publishHarness(args)
      await assert.rejects(harness.action(randomUUID(), true))
      assert.equal(harness.copies.length, 0)
      assert.equal(harness.publications.length, 0)
    }
  } finally {
    if (oldBase === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = oldBase
  }
})
