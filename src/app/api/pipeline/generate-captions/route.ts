import { after } from "next/server";
import {
  photoAuth,
  photoBody,
  photoResponse,
  PhotoServiceError,
} from "@/lib/photo-auth";
import { isUuid } from "@/lib/photo-validation";
import { runPhotoCaptionJob } from "@/lib/photo-caption-jobs";

export const maxDuration = 180;
export async function POST(request: Request) {
  return photoResponse(async () => {
    const auth = await photoAuth(request);
    const key = request.headers.get("Idempotency-Key");
    const { imageId } = await photoBody(request);
    if (!isUuid(imageId) || !isUuid(key)) {
      throw new PhotoServiceError(400, "The caption request is invalid.");
    }
    if (!process.env.OPENAI_API_KEY) {
      throw new PhotoServiceError(
        503,
        "Caption creation is not configured yet. Your photo is saved.",
      );
    }
    const { data: image } = await auth.supabase
      .from("images")
      .select("id")
      .eq("id", imageId)
      .maybeSingle();
    if (!image) throw new PhotoServiceError(404, "Photo not found.");
    const { data: existing } = await auth.supabase
      .from("photo_caption_jobs")
      .select("*")
      .eq("user_id", auth.user.id)
      .eq("idempotency_key", key)
      .maybeSingle();
    if (existing) {
      if (existing.image_id !== imageId)
        throw new PhotoServiceError(409, "Try this photo again.");
      if (existing.status === "queued")
        after(() => runPhotoCaptionJob(auth, existing.id));
      return Response.json({ jobId: existing.id }, { status: 202 });
    }
    const { data: job, error } = await auth.supabase
      .from("photo_caption_jobs")
      .insert({
        user_id: auth.user.id,
        image_id: imageId,
        idempotency_key: key,
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") {
        const { data } = await auth.supabase
          .from("photo_caption_jobs")
          .select("id,image_id")
          .eq("user_id", auth.user.id)
          .eq("idempotency_key", key)
          .single();
        if (data?.image_id === imageId)
          return Response.json({ jobId: data.id }, { status: 202 });
      }
      if (error.message.includes("Daily caption limit")) {
        throw new PhotoServiceError(
          429,
          "You have reached 20 caption requests today. Try tomorrow.",
        );
      }
      throw new PhotoServiceError(
        500,
        "Unable to start captions. Please try again.",
      );
    }
    after(() => runPhotoCaptionJob(auth, job.id));
    return Response.json(
      { jobId: job.id },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  });
}
