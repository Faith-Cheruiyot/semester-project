import { photoAuth, photoResponse, PhotoServiceError } from "@/lib/photo-auth";
import { readPhotoJob } from "@/lib/photo-caption-jobs";
import { isUuid } from "@/lib/photo-validation";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  return photoResponse(async () => {
    const { jobId } = await params;
    if (!isUuid(jobId))
      throw new PhotoServiceError(404, "Caption job not found.");
    const auth = await photoAuth(request);
    return Response.json(await readPhotoJob(auth, jobId), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
