export const PHOTO_BUCKET = "semester-photos";
export const POSTED_PHOTO_BUCKET = "semester-posts";
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;
export const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function storedPhotoPath(
  url: string | null | undefined,
  supabaseUrl: string,
  bucket = PHOTO_BUCKET,
) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const prefix = `/storage/v1/object/public/${bucket}/`;
    if (
      parsed.origin !== new URL(supabaseUrl).origin ||
      !parsed.pathname.startsWith(prefix)
    ) {
      return null;
    }
    const path = decodeURIComponent(parsed.pathname.slice(prefix.length));
    const [owner, filename, extra] = path.split("/");
    const [imageId, extension, suffix] = (filename ?? "").split(".");
    if (
      extra ||
      suffix ||
      !isUuid(owner) ||
      !isUuid(imageId) ||
      !["jpg", "png", "webp", "gif"].includes(extension)
    )
      return null;
    return { path, owner, imageId };
  } catch {
    return null;
  }
}

export function isPublicIpv4(address: string) {
  const bytes = address.split(".").map(Number);
  if (
    bytes.length !== 4 ||
    !bytes.every(
      (value) => Number.isInteger(value) && value >= 0 && value <= 255,
    )
  )
    return false;
  const [a, b] = bytes;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19))
  );
}
