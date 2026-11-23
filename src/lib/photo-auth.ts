import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

export class PhotoServiceError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function photoAuth(request: Request) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (.+)$/i)?.[1];
  if (!token)
    throw new PhotoServiceError(401, "Please sign in to upload photos.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key)
    throw new PhotoServiceError(503, "Photo storage is unavailable.");
  const verifier = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error,
  } = await verifier.auth.getUser(token);
  if (
    error ||
    !user ||
    user.is_anonymous ||
    user.app_metadata?.provider === "anonymous"
  ) {
    throw new PhotoServiceError(401, "Please sign in again to upload photos.");
  }
  const supabase = createClient<Database>(url, key, {
    accessToken: async () => token,
  });
  return { supabase, user, url };
}
export type PhotoAuth = Awaited<ReturnType<typeof photoAuth>>;

export async function photoResponse(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PhotoServiceError) {
      return Response.json(
        { message: error.message },
        { status: error.status },
      );
    }
    console.error(
      "Photo request failed:",
      error instanceof Error ? error.name : "Unknown error",
    );
    return Response.json(
      { message: "Unable to complete this photo request. Please try again." },
      { status: 500 },
    );
  }
}

export async function photoBody(
  request: Request,
): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    /* Return a consistent client error. */
  }
  throw new PhotoServiceError(400, "The photo request is invalid.");
}
