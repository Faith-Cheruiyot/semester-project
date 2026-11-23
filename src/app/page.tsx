import PopularCaptionsPage from "@/components/popular-captions-page";
import type { GallerySearchParams } from "@/lib/caption-gallery";

export default function Home({
  searchParams,
}: {
  searchParams: GallerySearchParams;
}) {
  return <PopularCaptionsPage searchParams={searchParams} />;
}

// Random must get a fresh seed on every page reload.
export const dynamic = "force-dynamic";
