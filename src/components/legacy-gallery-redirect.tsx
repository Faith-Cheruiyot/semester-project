import { redirect } from "next/navigation";
import {
  galleryHref,
  normalizeGallerySearch,
  normalizeGallerySort,
  type GallerySearchParams,
} from "@/lib/caption-gallery";

// Existing submission/bookmark URLs still reach the new gallery.
export default async function LegacyGalleryRedirect({
  searchParams,
}: {
  searchParams: GallerySearchParams;
}) {
  const params = await searchParams;
  redirect(
    galleryHref(
      "/",
      normalizeGallerySearch(Array.isArray(params.q) ? params.q[0] : params.q),
      normalizeGallerySort(
        Array.isArray(params.sort) ? params.sort[0] : params.sort,
      ),
    ),
  );
}
