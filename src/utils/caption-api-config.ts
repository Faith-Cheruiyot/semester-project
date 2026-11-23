export function getCaptionApiBaseUrl(value: string | undefined): string {
  if (value?.trim() === '/api') return '/api';
  if (!value?.trim()) {
    throw new Error("Photo uploads are temporarily unavailable. Please try again later.");
  }

  const url = new URL(value.trim());
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(isLocal && url.protocol === "http:"))
    || url.username || url.password || url.search || url.hash) {
    throw new Error("The photo service is not configured correctly.");
  }
  return url.href.replace(/\/+$/, "");
}
