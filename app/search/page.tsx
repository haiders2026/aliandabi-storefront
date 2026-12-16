import type { Metadata } from "next";
import { Listing } from "@/components/Listing";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default async function Search({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  return (
    <div className="container section plp">
      <header className="section-head">
        <h1>{q ? `Results for “${q}”` : "Search"}</h1>
      </header>
      {q ? <Listing basePath="/search" searchParams={sp} search={q} /> : <p className="empty">Type something in the search box above.</p>}
    </div>
  );
}
