import { existsSync } from "node:fs";
import { getCaptionApiBaseUrl } from "../src/utils/caption-api-config.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

try {
  getCaptionApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL);
  console.log("Photo API configuration is present.");
} catch {
  console.error("Build stopped: set NEXT_PUBLIC_API_BASE_URL to /api or an HTTPS caption API address. Configure it for this Vercel environment and redeploy; see .env.example.");
  process.exitCode = 1;
}
