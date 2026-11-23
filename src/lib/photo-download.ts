import "server-only";
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { MAX_PHOTO_BYTES, isPublicIpv4 } from "./photo-validation";
import { PhotoServiceError } from "./photo-auth";

// Pin the connection to the validated DNS result, including after every redirect.
export async function downloadPublicPhoto(
  value: string,
  redirects = 0,
): Promise<Buffer> {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new PhotoServiceError(400, "Enter a valid HTTPS image link.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    redirects > 3
  ) {
    throw new PhotoServiceError(400, "Use a public HTTPS image link.");
  }
  const addresses = await lookup(url.hostname, { all: true, family: 4 });
  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicIpv4(address))
  ) {
    throw new PhotoServiceError(400, "Use a public image link.");
  }
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        family: 4,
        signal: AbortSignal.timeout(20_000),
        lookup: (_hostname, _options, callback) =>
          callback(null, addresses[0].address, 4),
        headers: { Accept: "image/*" },
      },
      (response) => {
        if (
          [301, 302, 303, 307, 308].includes(response.statusCode ?? 0) &&
          response.headers.location
        ) {
          response.resume();
          downloadPublicPhoto(
            new URL(response.headers.location, url).href,
            redirects + 1,
          ).then(resolve, reject);
          return;
        }
        if (response.statusCode !== 200) {
          response.resume();
          reject(
            new PhotoServiceError(
              400,
              "The image link could not be downloaded.",
            ),
          );
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_PHOTO_BYTES) {
            response.destroy(
              new PhotoServiceError(413, "Choose an image smaller than 10 MB."),
            );
          } else chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks)));
        response.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}
