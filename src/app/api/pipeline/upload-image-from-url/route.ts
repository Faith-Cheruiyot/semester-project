import {
  photoAuth,
  photoBody,
  photoResponse,
  PhotoServiceError,
} from "@/lib/photo-auth";
import { registerPhoto } from "@/lib/photo-storage";

export const maxDuration = 60;
export async function POST(request: Request) {
  return photoResponse(async () => {
    const auth = await photoAuth(request);
    const { imageUrl } = await photoBody(request);
    if (typeof imageUrl !== "string" || imageUrl.length > 4096) {
      throw new PhotoServiceError(
        400,
        "Choose a photo or enter an image link.",
      );
    }
    return Response.json(await registerPhoto(auth, imageUrl), {
      headers: { "Cache-Control": "no-store" },
    });
  });
}
