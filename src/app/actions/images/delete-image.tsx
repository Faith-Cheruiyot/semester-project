"use server";

import { createClient } from "@/utils/supabase/server";
import {
  PHOTO_BUCKET,
  POSTED_PHOTO_BUCKET,
  storedPhotoPath,
} from "@/lib/photo-validation";

export const deleteImageAction = async (imageUrl: string) => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Please sign in to delete this photo.");
  const extractId = new URL(imageUrl).pathname.match(
    /([0-9a-fA-F\-]{36})(?=\.\w+$)/,
  );

  const imageId = extractId ? extractId[1] : null;
  if (!imageId) throw new Error("Photo not found.");
  const { data: image } = await supabase
    .from("images")
    .select("url")
    .eq("id", imageId)
    .eq("profile_id", user.id)
    .maybeSingle();
  if (!image) throw new Error("Photo not found.");
  const { error } = await supabase
    .from("images")
    .delete()
    .eq("id", imageId)
    .eq("profile_id", user.id);

  if (error) {
    throw error;
  }
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const stored = base
    ? (storedPhotoPath(image.url, base) ??
      storedPhotoPath(image.url, base, POSTED_PHOTO_BUCKET))
    : null;
  if (stored?.owner === user.id) {
    await Promise.all(
      [PHOTO_BUCKET, POSTED_PHOTO_BUCKET].map(async (bucket) => {
        const { error: storageError } = await supabase.storage
          .from(bucket)
          .remove([stored.path]);
        if (storageError)
          console.error("Unable to remove the deleted photo's storage object.");
      }),
    );
  }
};
