import {
  fetchCaptionGalleryPageAction,
} from "@/app/actions/captions/fetch-popular-captions-action";
import { fetchUserCaptionVotesAction } from "@/app/actions/captions";
import { checkAuthStatusAction } from "@/app/actions/auth/check-auth-status";
import PopularCaptionsPageClient from "@/components/popular-captions-page-client";
import {
  normalizeGallerySearch,
  normalizeGallerySort,
  type GalleryPage,
  type GallerySearchParams,
} from "@/lib/caption-gallery";
import { randomUUID } from "node:crypto";

interface PopularCaptionsPageProps {
  searchParams?: GallerySearchParams;
}

export default async function PopularCaptionsPage({
  searchParams,
}: PopularCaptionsPageProps) {
  const params = await searchParams;
  const search = normalizeGallerySearch(
    Array.isArray(params?.q) ? params.q[0] : params?.q,
  );
  const sort = normalizeGallerySort(
    Array.isArray(params?.sort) ? params.sort[0] : params?.sort,
  );
  const seed = sort === "random" ? randomUUID() : "";
  let page: GalleryPage = { captions: [], totalCount: 0 };
  let initialError = "";
  try {
    page = await fetchCaptionGalleryPageAction({
      sort,
      search,
      seed,
    });
  } catch {
    initialError = "We couldn’t load the captions. Please try again.";
  }
  const auth = await checkAuthStatusAction();
  const isAuthenticated = auth.isAuthenticated && !auth.isAnonymous;
  let initialUserVotes: Record<string, 1 | -1 | null> = {};
  if (isAuthenticated && page.captions.length) {
    initialUserVotes = await fetchUserCaptionVotesAction(
      page.captions.map((caption) => caption.id),
    );
  }

  return (
    <PopularCaptionsPageClient
      key={`${sort}:${search}:${seed}:${initialError ? "error" : "loaded"}`}
      initialSort={sort}
      randomSeed={seed}
      initialSearch={search}
      initialTotalCount={page.totalCount}
      initialError={initialError}
      initialCaptions={page.captions}
      initialUserVotes={initialUserVotes}
      initialIsAuthenticated={isAuthenticated}
    />
  );
}
