import { NextResponse } from "next/server";

// Receives the Custom Design form (components/CustomDesignForm.tsx) and saves it in WordPress
// (Design Requests in WP admin, via wordpress/aa-design-requests.php), which also emails the shop and the customer.
// Only if WordPress can't be reached, the request is emailed to the shop through Resend instead.
// Vercel environment variables: WC_BASE_URL, WP_FORM_SECRET (same value as AA_HEADLESS_SECRET in wp-config.php),
// RESEND_API_KEY, CONTACT_FROM_EMAIL, and CONTACT_TO_EMAIL (or CUSTOM_DESIGN_TO_EMAIL for a different inbox).

const MAX_FILE = 4 * 1024 * 1024; // Vercel caps the whole request at 4.5 MB; the form shrinks bigger photos
const TYPES = ["image/png", "image/jpeg", "image/webp"];
const SUCCESS = "Thank you! We will get back to you soon for more details.";

function fail(message: string, status = 400) {
  return NextResponse.json({ ok: false, message }, { status });
}

export async function POST(req: Request) {
  let data: FormData;
  try {
    data = await req.formData();
  } catch {
    return fail("Something went wrong. Please try again.");
  }
  const str = (k: string, max: number) => String(data.get(k) ?? "").trim().slice(0, max);
  if (str("aa_cd_website", 200)) return NextResponse.json({ ok: true, message: SUCCESS }); // honeypot filled

  const name = str("aa_cd_name", 120);
  const email = str("aa_cd_email", 200);
  const phone = str("aa_cd_phone", 60);
  const type = str("aa_cd_type", 60);
  const metal = str("aa_cd_metal", 60);
  const budget = str("aa_cd_budget", 60);
  const details = str("aa_cd_details", 5000);
  if (!name) return fail("Please enter your name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail("Please enter a valid email.");
  if (!phone) return fail("Please enter your phone number.");
  if (!details) return fail("Tell us a little about what you're picturing.");

  const attachments: { filename: string; content: string }[] = [];
  let photo: { file: File; filename: string } | null = null;
  const file = data.get("aa_cd_image");
  if (file instanceof File && file.size > 0) {
    if (!TYPES.includes(file.type) || file.size > MAX_FILE) return fail("Please choose a JPG, PNG or WebP image up to 8MB.");
    const filename = file.name.replace(/[^\w.\- ]+/g, "_").slice(0, 100) || "inspiration.jpg";
    photo = { file, filename };
    attachments.push({ filename, content: Buffer.from(await file.arrayBuffer()).toString("base64") });
  }

  // 1. Save in WordPress (Design Requests).
  const saved = await saveToWordPress({ name, email, phone, type, metal, budget, details }, photo);

  // WordPress sends both emails itself.
  if (saved.ok) {
    if (!saved.mailed) console.error("custom-design: saved in WordPress but wp_mail failed");
    return NextResponse.json({ ok: true, message: SUCCESS });
  }

  // 2. Fallback: email the team through Resend so the request isn't lost.
  const key = process.env.RESEND_API_KEY;
  const to = process.env.CUSTOM_DESIGN_TO_EMAIL || process.env.CONTACT_TO_EMAIL;
  const from = process.env.CONTACT_FROM_EMAIL;
  if (!key || !to || !from) return fail("Something went wrong. Please try again.", 500);

  const text = [
    `Name: ${name}`,
    `Email: ${email}`,
    `Phone: ${phone || "-"}`,
    `Piece type: ${type || "-"}`,
    `Metal: ${metal || "Not sure yet"}`,
    `Budget: ${budget || "Prefer not to say"}`,
    `Photo: ${attachments.length ? "attached" : "none"}`,
    `WARNING: not saved in WP admin (${saved.error}). Keep this email.`,
    "",
    details,
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: email,
      subject: `[ali&abi website] Custom design request: ${type || "piece"} from ${name}`,
      text,
      attachments,
    }),
  });
  if (!res.ok) {
    console.error("custom-design: fallback email failed", res.status, await res.text().catch(() => ""));
    return fail("Something went wrong. Please try again.", 502);
  }
  return NextResponse.json({ ok: true, message: SUCCESS });
}

type Fields = Record<"name" | "email" | "phone" | "type" | "metal" | "budget" | "details", string>;
type Saved = { ok: true; editUrl: string; mailed: boolean } | { ok: false; error: string };

async function saveToWordPress(fields: Fields, photo: { file: File; filename: string } | null): Promise<Saved> {
  const base = process.env.WC_BASE_URL;
  const secret = process.env.WP_FORM_SECRET;
  if (!base || !secret) return { ok: false, error: "WP_FORM_SECRET not set" };
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  if (photo) body.set("image", photo.file, photo.filename);
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/wp-json/aa/v1/custom-design`, {
      method: "POST",
      headers: { "X-AA-Secret": secret },
      body,
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      console.error("custom-design: WordPress save failed", res.status, json);
      return { ok: false, error: `WordPress answered ${res.status}` };
    }
    return { ok: true, editUrl: String(json.edit_url ?? ""), mailed: json.mailed !== false };
  } catch (err) {
    console.error("custom-design: WordPress unreachable", err);
    return { ok: false, error: "WordPress unreachable" };
  }
}
