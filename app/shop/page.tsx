import type { Metadata } from "next";
import { Listing } from "@/components/Listing";

export const metadata: Metadata = { title: "Shop all jewelry" };

export default async function Shop({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return (
    <div className="container section plp">
      <header className="section-head">
        <h1>All Jewelry</h1>
      </header>
      <Listing basePath="/shop" searchParams={sp} />
    </div>
  );
}
