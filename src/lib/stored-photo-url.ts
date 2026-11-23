import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { PHOTO_BUCKET, storedPhotoPath } from "./photo-validation";

export async function resolveStoredPhotoUrl(
  supabase: SupabaseClient<Database>,
  url: string | null,
) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const stored = base ? storedPhotoPath(url, base) : null;
  if (!stored) return url;
  const { data, error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(stored.path, 60 * 60);
  if (error)
    throw new Error(
      "Unable to load your private photo. Please refresh and try again.",
    );
  return data.signedUrl;
}
