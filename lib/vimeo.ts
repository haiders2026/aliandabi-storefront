// Videos for the product gallery: Vimeo links, or direct video files (.mp4/.webm/.mov, e.g. on Amazon S3).
// WordPress (plugin aa-product-details.php, field "Videos") sends the links in the public Store API as
// product.extensions.aliandabi.videos = ["https://vimeo.com/123456789", ...]. For a variation the list is
// its own links, or the parent product's when the variation has none.
// Each Vimeo link is looked up once a day with Vimeo's oEmbed service to get its thumbnail and title.
// A direct file plays in the browser's own player; its first frame serves as the thumbnail.

export type GalleryVideo = {
  kind: "vimeo" | "file";
  src: string; // Vimeo player address, or the video file itself
  id: string; // Vimeo video id (the file address for direct files)
  hash: string; // private-link hash for unlisted videos ("" for public ones)
  title: string;
  thumbnail: string; // "" when Vimeo did not answer; the gallery then shows a plain tile with a play icon
};

/** Reads the Vimeo links WordPress sent for a Store API product or variation. */
export function videoLinks(product: unknown): string[] {
  const raw = (product as { extensions?: { aliandabi?: { videos?: unknown } } } | null)?.extensions?.aliandabi?.videos;
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim());
}

/**
 * Finds the video id (and unlisted hash) in any common Vimeo link:
 * vimeo.com/123, vimeo.com/123/abc123, player.vimeo.com/video/123?h=abc123,
 * vimeo.com/channels/name/123, vimeo.com/showcase/9/video/123, vimeo.com/manage/videos/123/abc123.
 */
export function parseVimeo(url: string): { id: string; hash: string } | null {
  let u: URL;
  try {
    u = new URL(url.startsWith("http") ? url : `https://${url}`);
  } catch {
    return null;
  }
  if (!/(^|\.)vimeo\.com$/i.test(u.hostname)) return null;
  const parts = u.pathname.split("/").filter(Boolean);
  const i = parts.findIndex((p) => /^\d{5,}$/.test(p));
  if (i < 0) return null;
  const next = parts[i + 1];
  const hash = u.searchParams.get("h") || (next && /^[0-9a-f]{6,}$/i.test(next) ? next : "");
  return { id: parts[i], hash };
}

/** The address of the Vimeo player for a video (autoplay starts muted, as browsers require). */
export function embedUrl(v: Pick<GalleryVideo, "id" | "hash">) {
  const q = new URLSearchParams({ autoplay: "1", muted: "1", loop: "1", title: "0", byline: "0", portrait: "0", dnt: "1" });
  if (v.hash) q.set("h", v.hash);
  return `https://player.vimeo.com/video/${v.id}?${q}`;
}

/** A direct video file the browser can play itself. */
export function isVideoFile(url: string) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) && /\.(mp4|m4v|webm|mov|ogv)$/i.test(u.pathname);
  } catch {
    return false;
  }
}

async function lookup(link: string): Promise<GalleryVideo | null> {
  if (isVideoFile(link)) return { kind: "file", src: link, id: link, hash: "", title: "", thumbnail: "" };
  const parsed = parseVimeo(link);
  if (!parsed) return null;
  const base = { kind: "vimeo" as const, src: embedUrl(parsed), ...parsed };
  const canonical = `https://vimeo.com/${parsed.id}${parsed.hash ? `/${parsed.hash}` : ""}`;
  try {
    const res = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(canonical)}&width=640`, {
      next: { revalidate: 86400 },
    });
    if (!res.ok) return { ...base, title: "", thumbnail: "" };
    const data = (await res.json()) as { title?: string; thumbnail_url?: string };
    return { ...base, title: data.title ?? "", thumbnail: data.thumbnail_url ?? "" };
  } catch {
    return { ...base, title: "", thumbnail: "" };
  }
}

/** Turns the links of a product or variation into gallery videos (bad links are skipped, duplicates removed). */
export async function getVideos(product: unknown): Promise<GalleryVideo[]> {
  const found = await Promise.all(videoLinks(product).map(lookup));
  const seen = new Set<string>();
  return found.filter((v): v is GalleryVideo => {
    if (!v || seen.has(v.id)) return false;
    seen.add(v.id);
    return true;
  });
}
