"use server";

import { createClient } from "@/utils/supabase/server";
import {
  PHOTO_BUCKET,
  POSTED_PHOTO_BUCKET,
  storedPhotoPath,
} from "@/lib/photo-validation";

export const updateCaptionPublicAction = async (
  captionId: string,
  isPublic: boolean,
) => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("User not found.");
  }

  if (isPublic) {
    const { data: caption } = await supabase
      .from("captions")
      .select("image_id")
      .eq("id", captionId)
      .eq("profile_id", user.id)
      .maybeSingle();
    if (!caption) throw new Error("Caption not found.");
    const { data: image } = await supabase
      .from("images")
      .select("url,profile_id")
      .eq("id", caption.image_id)
      .maybeSingle();
    if (!image) throw new Error("Photo not found.");
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const stored = base ? storedPhotoPath(image.url, base) : null;
    let publicUrl: string | undefined;
    if (stored) {
      if (stored.owner !== user.id || image.profile_id !== user.id) {
        throw new Error("Photo access denied.");
      }
      const { error: copyError } = await supabase.storage
        .from(PHOTO_BUCKET)
        .copy(stored.path, stored.path, {
          destinationBucket: POSTED_PHOTO_BUCKET,
        });
      // A retry may find the already-created public copy. Verify it using the owner's JWT.
      if (copyError) {
        const { error: readError } = await supabase.storage
          .from(POSTED_PHOTO_BUCKET)
          .download(stored.path);
        if (readError)
          throw new Error("Unable to post this photo. Please try again.");
      }
      publicUrl = supabase.storage
        .from(POSTED_PHOTO_BUCKET)
        .getPublicUrl(stored.path).data.publicUrl;
    }
    const { error: publishError } = await supabase.rpc(
      "publish_photo_caption",
      {
        p_caption_id: captionId,
        ...(publicUrl ? { p_image_url: publicUrl } : {}),
      },
    );
    if (publishError)
      throw new Error("Unable to post this caption. Please try again.");
    return { success: true };
  }

  const { error } = await supabase
    .from("captions")
    .update({
      is_public: isPublic,
      modified_by_user_id: user.id,
    })
    .eq("id", captionId)
    .eq("profile_id", user.id);

  if (error) {
    console.error("Error updating caption public status:", error);
    throw new Error("Failed to update caption public status");
  }

  return { success: true };
};
