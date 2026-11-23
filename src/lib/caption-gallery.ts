export const GALLERY_SORT_OPTIONS = [
  { key: "recent", label: "Most recent" },
  { key: "highest", label: "Highest rated" },
  { key: "lowest", label: "Lowest rated" },
  { key: "random", label: "Random" },
] as const;
export type GallerySort = (typeof GALLERY_SORT_OPTIONS)[number]["key"];
export const DEFAULT_GALLERY_SORT: GallerySort = "recent";

export function normalizeGallerySort(value: unknown): GallerySort {
  return GALLERY_SORT_OPTIONS.some((option) => option.key === value)
    ? (value as GallerySort)
    : DEFAULT_GALLERY_SORT;
}

export type GalleryCaption = {
  id: string;
  content: string;
  image_url: string;
  like_count: number;
  is_common_use: boolean;
  created_at: string;
};

export type GalleryPage = { captions: GalleryCaption[]; totalCount: number };
export type GallerySearchParams = Promise<{
  q?: string | string[];
  sort?: string | string[];
}>;

export const GALLERY_BATCH_SIZE = 24;
export const GALLERY_SEARCH_MAX_LENGTH = 200;

export function normalizeGallerySearch(value: unknown): string {
  return typeof value === "string"
    ? value.trim().slice(0, GALLERY_SEARCH_MAX_LENGTH)
    : "";
}

export function gallerySearchPattern(search: string): string {
  // Treat SQL LIKE wildcards as characters in the remembered caption text.
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

export function galleryHref(
  pathname: string,
  search: string,
  sort: GallerySort = DEFAULT_GALLERY_SORT,
): string {
  const query = normalizeGallerySearch(search);
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (sort !== DEFAULT_GALLERY_SORT) params.set("sort", sort);
  return params.size ? `${pathname}?${params}` : pathname;
}

export type CaptionMatchPart = { text: string; matched: boolean };

export function captionMatchParts(
  text: string,
  search: string,
): CaptionMatchPart[] {
  const query = normalizeGallerySearch(search);
  if (!query) return [{ text, matched: false }];

  const pattern = query.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");
  const parts: CaptionMatchPart[] = [];
  let offset = 0;
  for (const match of text.matchAll(new RegExp(pattern, "giu"))) {
    if (match.index > offset) {
      parts.push({ text: text.slice(offset, match.index), matched: false });
    }
    parts.push({ text: match[0], matched: true });
    offset = match.index + match[0].length;
  }
  if (offset < text.length || !parts.length) {
    parts.push({ text: text.slice(offset), matched: false });
  }
  return parts;
}
