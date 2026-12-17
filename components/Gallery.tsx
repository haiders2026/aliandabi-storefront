"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import type { WooImage } from "@/lib/woo";
import type { GalleryVideo } from "@/lib/vimeo";

// Groups the views of one variation by file name: "KJ00075N.RD-0.5-22.jpg", "KJ00075N.RD-0.5-22_2.jpg",
// "KJ00075N.RD-0.5-22_5.jpg" all share the key "kj00075n.rd-0.5-22".
function viewKey(src: string) {
  const file = src.split("?")[0].split("/").pop() ?? "";
  return file
    .toLowerCase()
    .replace(/\.\w+$/, "")
    .replace(/-\d+x\d+$/, "")
    .replace(/-(scaled|rotated)$/, "")
    .replace(/_\d{1,2}$/, ""); // drop the "_2" view suffix
}

function sameFile(a: string, b: string) {
  const clean = (u: string) => u.split("?")[0].replace(/-\d+x\d+(?=\.\w+$)/, "").replace(/-scaled(?=\.\w+$)/, "");
  return clean(a) === clean(b);
}

// One gallery slide: a picture, or a Vimeo video (thumbnail with a play icon; the player opens when it is shown).
type Slide = { kind: "image"; img: WooImage } | { kind: "video"; video: GalleryVideo };

function PlayIcon() {
  return (
    <span className="gallery-play" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="40%" height="40%">
        <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
      </svg>
    </span>
  );
}

export function Gallery({ images, videos = [], name }: { images: WooImage[]; videos?: GalleryVideo[]; name: string }) {
  // The chosen variation's image; null shows the full gallery.
  const [variant, setVariant] = useState<WooImage | null>(null);
  // The chosen variation's videos; null uses the product's.
  const [variantVideos, setVariantVideos] = useState<GalleryVideo[] | null>(null);
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // BuyBox announces the selected variation's image.
  useEffect(() => {
    function onVariationImage(e: Event) {
      const img = (e as CustomEvent<WooImage | null>).detail;
      if (!img?.src) return;
      setVariant(img);
      setActive(0);
    }
    function onVariationVideos(e: Event) {
      const list = (e as CustomEvent<GalleryVideo[] | null>).detail;
      if (Array.isArray(list)) setVariantVideos(list);
    }
    window.addEventListener("aa:variation-image", onVariationImage);
    window.addEventListener("aa:variation-videos", onVariationVideos);
    return () => {
      window.removeEventListener("aa:variation-image", onVariationImage);
      window.removeEventListener("aa:variation-videos", onVariationVideos);
    };
  }, []);

  // The images to show: the variation's own views (its image first), or every image.
  const shownImages = useMemo(() => {
    if (!variant) return images;
    const key = viewKey(variant.src);
    const inGallery = images.find((g) => g.id === variant.id || sameFile(g.src, variant.src));
    const lead = inGallery ?? variant;
    const views = images.filter((g) => g !== lead && viewKey(g.src) === key);
    if (views.length) return [lead, ...views];
    // No matching views: keep the whole gallery, starting from the variation image.
    return inGallery ? [inGallery, ...images.filter((g) => g !== inGallery)] : [variant, ...images];
  }, [images, variant]);

  // Videos go right after the first picture, so they are easy to spot.
  const shown = useMemo<Slide[]>(() => {
    const pics: Slide[] = shownImages.map((img) => ({ kind: "image", img }));
    const vids: Slide[] = (variantVideos ?? videos).map((video) => ({ kind: "video", video }));
    return [...pics.slice(0, 1), ...vids, ...pics.slice(1)];
  }, [shownImages, variantVideos, videos]);

  // Keep the active thumbnail visible inside the thumbnail strip (without scrolling the page).
  useEffect(() => {
    const list = listRef.current;
    const btn = list?.children[active] as HTMLElement | undefined;
    if (!list || !btn) return;
    if (list.scrollHeight > list.clientHeight) list.scrollTo({ top: btn.offsetTop - list.clientHeight / 2 + btn.clientHeight / 2, behavior: "smooth" });
    if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: btn.offsetLeft - list.clientWidth / 2 + btn.clientWidth / 2, behavior: "smooth" });
  }, [active, shown]);

  if (!shown.length) return <div className="gallery-empty" />;
  const index = Math.min(active, shown.length - 1);
  const current = shown[index];
  const step = (d: number) => setActive((i) => (Math.min(i, shown.length - 1) + d + shown.length) % shown.length);

  // Hover to zoom: the image is magnified around the pointer (mouse only; touch devices keep the plain image).
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || current.kind !== "image") return;
    const r = e.currentTarget.getBoundingClientRect();
    setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
  }

  return (
    <div className={`gallery${shown.length > 1 ? " has-thumbs" : ""}`}>
      <div
        className="gallery-main"
        tabIndex={shown.length > 1 ? 0 : undefined}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") step(-1);
          if (e.key === "ArrowRight") step(1);
        }}
      >
        {current.kind === "video" ? (
          <div className="gallery-zoom gallery-video">
            {current.video.kind === "file" ? (
              <video key={current.video.src} src={current.video.src} controls autoPlay muted loop playsInline preload="auto" aria-label={`${name} video`} />
            ) : (
              <iframe
                key={current.video.id}
                src={current.video.src}
                title={current.video.title || `${name} video`}
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
              />
            )}
          </div>
        ) : (
          <div
            className={`gallery-zoom${zoom ? " is-zoomed" : ""}`}
            onPointerMove={onMove}
            onPointerLeave={() => setZoom(null)}
            style={zoom ? ({ "--zx": `${zoom.x}%`, "--zy": `${zoom.y}%` } as React.CSSProperties) : undefined}
          >
            <Image
              key={current.img.src}
              src={current.img.src}
              alt={current.img.alt || name}
              width={1400}
              height={1400}
              sizes="(max-width: 1000px) 100vw, 60vw"
              priority
            />
          </div>
        )}
        {shown.length > 1 && (
          <>
            <button type="button" className="gallery-arrow gallery-prev" onClick={() => step(-1)} aria-label="Previous">
              ‹
            </button>
            <button type="button" className="gallery-arrow gallery-next" onClick={() => step(1)} aria-label="Next">
              ›
            </button>
          </>
        )}
        {current.kind === "image" && (
        <span className="gallery-zoom-hint" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="11" height="11">
            <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M11 11l3.5 3.5M5 7h4M7 5v4" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          Hover to zoom
        </span>
        )}
      </div>
      {shown.length > 1 && (
        <div className="gallery-thumbs">
          <div className="gallery-thumbs-list" ref={listRef}>
            {shown.map((slide, i) =>
              slide.kind === "video" ? (
                <button
                  key={`video-${slide.video.id}`}
                  type="button"
                  className={`gallery-thumb-video${i === index ? " active" : ""}`}
                  onClick={() => setActive(i)}
                  aria-label={`Play video${slide.video.title ? `: ${slide.video.title}` : ""}`}
                >
                  {slide.video.kind === "file" ? (
                    // The file's first frame as the thumbnail ("#t=0.1" makes Safari show it too).
                    <video src={`${slide.video.src}#t=0.1`} muted playsInline preload="metadata" tabIndex={-1} />
                  ) : slide.video.thumbnail ? (
                    // Vimeo's own thumbnail (not passed through next/image, so no extra image domain is needed).
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={slide.video.thumbnail} alt="" loading="lazy" />
                  ) : (
                    <span className="gallery-thumb-blank" />
                  )}
                  <PlayIcon />
                </button>
              ) : (
                <button
                  key={`${slide.img.id}-${slide.img.src}`}
                  type="button"
                  className={i === index ? "active" : ""}
                  onClick={() => setActive(i)}
                  aria-label={`Show image ${i + 1}`}
                >
                  <Image src={slide.img.thumbnail || slide.img.src} alt="" width={120} height={120} />
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}
