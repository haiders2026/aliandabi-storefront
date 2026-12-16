import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { decodeEntities, getWpPage } from "@/lib/woo";
import { CustomDesignForm } from "@/components/CustomDesignForm";

// Generic renderer for simple WordPress pages (terms, privacy, contact text, etc.).
// Elementor-built pages (like the home page or the custom design form) are better rebuilt natively.
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = await getWpPage(slug);
  return page ? { title: decodeEntities(page.title.rendered) } : {};
}

// These pages are built in WordPress to fill the whole width and carry their own heading.
const FULL_WIDTH = new Set(["custom-design", "contact-us"]);

// The [aa_custom_design_form] shortcode's own form only works on aliandabi.com (its script never runs here
// and it posts to WordPress with a nonce). Swap it for a placeholder that CustomDesignForm fills in.
function withoutWpForm(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<form[^>]*id=["']aa-cd-form["'][\s\S]*?<\/form>/i, '<div id="aa-cd-mount"></div>');
}

export default async function WpPageRoute({ params }: Props) {
  const { slug } = await params;
  const page = await getWpPage(slug);
  if (!page) notFound();
  if (slug === "custom-design") {
    return (
      <>
        <div className="prose wp-full" dangerouslySetInnerHTML={{ __html: withoutWpForm(page.content.rendered) }} />
        <CustomDesignForm />
      </>
    );
  }
  if (FULL_WIDTH.has(slug)) {
    return <div className="prose wp-full" dangerouslySetInnerHTML={{ __html: page.content.rendered }} />;
  }
  return (
    <div className="container section narrow">
      <h1>{decodeEntities(page.title.rendered)}</h1>
      <div className="prose" dangerouslySetInnerHTML={{ __html: page.content.rendered }} />
    </div>
  );
}
