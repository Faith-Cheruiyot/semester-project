"use server";

import { createClient } from "@/utils/supabase/server";
import {
  DEFAULT_GALLERY_SORT,
  GALLERY_BATCH_SIZE,
  GALLERY_SORT_OPTIONS,
  gallerySearchPattern,
  normalizeGallerySearch,
  type GalleryPage,
  type GallerySort,
} from "@/lib/caption-gallery";

export async function fetchCaptionGalleryPageAction({
  sort = DEFAULT_GALLERY_SORT,
  search = "",
  seed = "",
  offset = 0,
  limit = GALLERY_BATCH_SIZE,
}: {
  sort?: GallerySort;
  search?: string;
  seed?: string;
  offset?: number;
  limit?: number;
} = {}): Promise<GalleryPage> {
  if (
    !GALLERY_SORT_OPTIONS.some((option) => option.key === sort) ||
    typeof seed !== "string" ||
    (sort === "random" && !/^[a-f0-9-]{36}$/i.test(seed)) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new Error("Invalid gallery request.");
  }

  const term = normalizeGallerySearch(search);
  const supabase = await createClient();
  // Order the complete public collection before paging. Keep Random stable
  // across Load more with a new seed for each full page load.
  const { data, error } = await supabase.rpc("fetch_caption_gallery_page", {
    p_sort: sort,
    p_search_pattern: term ? gallerySearchPattern(term) : "",
    p_seed: sort === "random" ? seed : "",
    p_offset: offset,
    p_limit: limit,
  });
  if (error || !data) {
    console.error("Error fetching caption gallery:", error?.message);
    throw new Error("Unable to load captions. Please try again.");
  }

  return data as unknown as GalleryPage;
}
