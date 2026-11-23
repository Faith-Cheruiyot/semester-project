import { randomUUID } from "node:crypto";
import {
  photoAuth,
  photoBody,
  photoResponse,
  PhotoServiceError,
} from "@/lib/photo-auth";
import { PHOTO_BUCKET, PHOTO_TYPES } from "@/lib/photo-validation";

export async function POST(request: Request) {
  return photoResponse(async () => {
    const { supabase, user } = await photoAuth(request);
    const { contentType } = await photoBody(request);
    if (typeof contentType !== "string" || !(contentType in PHOTO_TYPES)) {
      throw new PhotoServiceError(
        400,
        "Choose a JPG, PNG, WebP, or GIF image.",
      );
    }
    const extension = PHOTO_TYPES[contentType as keyof typeof PHOTO_TYPES];
    const path = `${user.id}/${randomUUID()}.${extension}`;
    const { data, error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUploadUrl(path);
    if (error)
      throw new PhotoServiceError(
        500,
        "Unable to prepare this upload. Please try again.",
      );
    const cdnUrl = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path)
      .data.publicUrl;
    return Response.json(
      { presignedUrl: data.signedUrl, cdnUrl },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  });
}
