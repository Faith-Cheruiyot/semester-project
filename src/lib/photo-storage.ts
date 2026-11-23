import "server-only";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import {
  PHOTO_BUCKET,
  MAX_PHOTO_BYTES,
  storedPhotoPath,
} from "./photo-validation";
import { PhotoServiceError, type PhotoAuth } from "./photo-auth";
import { resolveStoredPhotoUrl } from "./stored-photo-url";
import { downloadPublicPhoto } from "./photo-download";

export async function inspectPhoto(bytes: Buffer) {
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) {
    throw new PhotoServiceError(413, "Choose an image smaller than 10 MB.");
  }
  try {
    const metadata = await sharp(bytes, {
      limitInputPixels: 40_000_000,
    }).metadata();
    if (!["jpeg", "png", "webp", "gif"].includes(metadata.format ?? ""))
      throw new Error();
    return metadata.format === "jpeg" ? "jpg" : metadata.format!;
  } catch {
    throw new PhotoServiceError(400, "Choose a JPG, PNG, WebP, or GIF image.");
  }
}

export async function registerPhoto(auth: PhotoAuth, imageUrl: string) {
  const { supabase, user, url } = auth;
  let stored = storedPhotoPath(imageUrl, url);
  if (stored && stored.owner !== user.id)
    throw new PhotoServiceError(403, "Photo access denied.");
  if (!stored) {
    const bytes = await downloadPublicPhoto(imageUrl);
    const extension = await inspectPhoto(bytes);
    const imageId = randomUUID();
    const path = `${user.id}/${imageId}.${extension}`;
    const { error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(path, bytes, {
        contentType: `image/${extension === "jpg" ? "jpeg" : extension}`,
        upsert: false,
      });
    if (error)
      throw new PhotoServiceError(
        500,
        "The photo could not be saved. Please try again.",
      );
    imageUrl = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path)
      .data.publicUrl;
    stored = { path, imageId, owner: user.id };
  } else {
    const { data, error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .download(stored.path);
    if (error || !data)
      throw new PhotoServiceError(
        400,
        "Upload the photo again before continuing.",
      );
    await inspectPhoto(Buffer.from(await data.arrayBuffer()));
  }
  const { error } = await supabase.from("images").insert({
    id: stored.imageId,
    url: imageUrl,
    profile_id: user.id,
    is_public: false,
    is_common_use: false,
    created_by_user_id: user.id,
    modified_by_user_id: user.id,
  });
  if (error) {
    const { data: existing } = await supabase
      .from("images")
      .select("id,url,profile_id")
      .eq("id", stored.imageId)
      .eq("profile_id", user.id)
      .maybeSingle();
    if (error.code !== "23505" || existing?.url !== imageUrl) {
      throw new PhotoServiceError(
        500,
        "The photo could not be saved. Please try again.",
      );
    }
  }
  return {
    imageId: stored.imageId,
    imageUrl: await resolveStoredPhotoUrl(supabase, imageUrl),
  };
}

export async function photoForModel(auth: PhotoAuth, imageUrl: string) {
  const stored = storedPhotoPath(imageUrl, auth.url);
  let bytes: Buffer;
  if (stored) {
    const { data, error } = await auth.supabase.storage
      .from(PHOTO_BUCKET)
      .download(stored.path);
    if (error || !data)
      throw new PhotoServiceError(404, "This photo is no longer available.");
    bytes = Buffer.from(await data.arrayBuffer());
  } else bytes = await downloadPublicPhoto(imageUrl);
  await inspectPhoto(bytes);
  return sharp(bytes, { limitInputPixels: 40_000_000 })
    .resize(1280, 1280, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();
}
