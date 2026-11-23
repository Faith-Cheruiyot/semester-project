# Photo uploads and caption generation

The semester app uses `NEXT_PUBLIC_API_BASE_URL=/api`. Its pipeline endpoints validate the signed-in user's Supabase JWT and operate on this project's database and private `semester-photos` storage bucket. The original hosted API cannot authenticate this project's users.

Configure `OPENAI_API_KEY` as a Secret in Vercel for Production and Preview. Do not prefix it with `NEXT_PUBLIC_`, commit it, log it, or expose it to the browser. `OPENAI_MODEL` optionally overrides the default `gpt-6-luna`. Provider usage is billed to the configured OpenAI account.

## Request flow

1. `POST /api/pipeline/generate-presigned-url` signs an upload path under the authenticated user's ID.
2. The browser uploads image bytes directly to Supabase Storage. JPG, PNG, WebP, and GIF are supported, up to 10 MB.
3. `POST /api/pipeline/upload-image-from-url` verifies the object and registers a private image. Image links are copied into the same private bucket; downloads require HTTPS, reject private DNS addresses, pin the validated IPv4 address, and enforce redirect, time, byte, and image-pixel limits.
4. `POST /api/pipeline/generate-captions` creates or reuses an owner-scoped job and returns HTTP 202. Next.js `after` keeps generation running after the response. The worker uses a verified user's JWT and a server-only OpenAI client, requests six structured captions, saves private caption rows, then records their IDs.
5. The browser polls `GET /api/pipeline/caption-job/:jobId` and loads the saved captions. Foreground and background flows use the existing generation provider. Reopened job links read the persisted job directly with the user's session.

Photo IDs in database records reference stable storage paths; authenticated views refresh signed read URLs when loading photos. Clicking Post explicitly copies the selected photo into the public `semester-posts` bucket and publishes the photo/caption records in one invoker RPC transaction. Unposting hides the caption; deleting the image removes its database records and both stored copies. Existing database cascades remove related records. Job records retain the quota history without keeping a reference to the deleted photo.

RLS limits storage objects and jobs to their owners. Anonymous users cannot read or write the new job table. Job creation uses an invoker trigger and a per-user transaction lock to enforce 20 requests in a rolling 24 hours. Clients cannot change creation timestamps or delete quota records. A unique `(user_id, idempotency_key)` prevents duplicate jobs for retried requests. Workers claim queued jobs before calling OpenAI; unfinished jobs time out instead of remaining pending indefinitely.

The CLI-created migration records the schema and policies already applied through Supabase MCP. Database types were regenerated through the Supabase connector. The migration is idempotent so it can be synchronized with a future CLI migration history.

## Validation

Run `npm test`, targeted ESLint, and `npm run build`. A missing or malformed caption API address stops the build. Provider credentials are only required for actual generation; a missing key returns a clear configuration response while retaining the uploaded photo.

For a live check, upload a non-sensitive test image, wait for captions, save one, reopen Your saved and Your photos, and refresh the results. Check that unauthenticated API requests fail and that the private object has no public read access.
