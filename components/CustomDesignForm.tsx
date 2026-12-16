"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";

// Native version of the WordPress [aa_custom_design_form] shortcode.
// The WordPress page HTML (with its own <style> for the .aa-cd__* classes) is still rendered by app/[slug]/page.tsx;
// the original <form> is swapped for <div id="aa-cd-mount"> and this form is portalled into that spot,
// so it keeps the original look. It posts to app/api/custom-design/route.ts, which emails it through Resend.

const TYPES = ["Engagement ring", "Wedding band", "Earrings", "Necklace or pendant", "Bracelet", "Other"];
const METALS = ["Yellow gold", "White gold", "Rose gold", "Platinum"];
const BUDGETS = ["Under $1,000", "$1,000 – $2,500", "$2,500 – $5,000", "$5,000+"];

const ACCEPT = ["image/png", "image/jpeg", "image/webp"];
const MAX_PICK = 8 * 1024 * 1024; // what visitors may choose (same as the original form)
const MAX_SEND = 3.5 * 1024 * 1024; // Vercel caps a request at 4.5 MB, so bigger photos are shrunk first

type Errors = { name?: string; email?: string; phone?: string; details?: string };
type Notice = { text: string; error: boolean } | null;

// Shrinks a large photo to a JPEG under MAX_SEND, so it fits through Vercel.
async function shrink(file: File): Promise<Blob> {
  if (file.size <= MAX_SEND) return file;
  const bitmap = await createImageBitmap(file);
  let side = 2400;
  for (let quality = 0.85; ; quality -= 0.15) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && (blob.size <= MAX_SEND || quality < 0.4)) return blob;
    side = Math.round(side * 0.8);
  }
}

function Form() {
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [sending, setSending] = useState(false);
  const [fileName, setFileName] = useState("No file chosen");
  const [done, setDone] = useState("");

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setNotice(null);
    if (!file) return setFileName("No file chosen");
    if (!ACCEPT.includes(file.type) || file.size > MAX_PICK) {
      e.target.value = "";
      setFileName("No file chosen");
      setNotice({ text: "Please choose a JPG, PNG or WebP image up to 8MB.", error: true });
      return;
    }
    setFileName(file.name);
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const get = (k: string) => String(data.get(k) ?? "").trim();

    const next: Errors = {};
    if (!get("aa_cd_name")) next.name = "Please enter your name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(get("aa_cd_email"))) next.email = "Please enter a valid email.";
    if (get("aa_cd_phone").replace(/\D/g, "").length < 7) next.phone = "Please enter your phone number.";
    if (!get("aa_cd_details")) next.details = "Tell us a little about what you're picturing.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setSending(true);
    setNotice(null);
    try {
      const file = data.get("aa_cd_image");
      if (file instanceof File && file.size > 0) {
        const blob = await shrink(file);
        if (blob !== file) data.set("aa_cd_image", blob, file.name.replace(/\.\w+$/, "") + ".jpg");
      } else {
        data.delete("aa_cd_image");
      }
      const res = await fetch("/api/custom-design", { method: "POST", body: data });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.message || "");
      setDone(json.message || "Thank you! We will get back to you soon for more details.");
      requestAnimationFrame(() => document.getElementById("aa-cd-mount")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.";
      setNotice({ text: msg, error: true });
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="aa-cd__thanks" role="status" style={{ textAlign: "center", padding: "48px 0" }}>
        <p className="aa-cd__title">Thank you!</p>
        <p className="aa-cd__intro">{done.replace(/^Thank you!\s*/, "")}</p>
      </div>
    );
  }

  return (
    <form id="aa-cd-form" noValidate onSubmit={onSubmit}>
      {/* Spam trap: real visitors never see or fill this */}
      <div className="aa-cd__hp" aria-hidden="true">
        <label htmlFor="aa_cd_website">Website</label>
        <input type="text" id="aa_cd_website" name="aa_cd_website" tabIndex={-1} autoComplete="off" />
      </div>

      <div className="aa-cd__row--pair">
        <div className="aa-cd__row">
          <label htmlFor="aa_cd_name">Full name</label>
          <input type="text" id="aa_cd_name" name="aa_cd_name" required autoComplete="name" />
          <div className="aa-cd__field-error">{errors.name}</div>
        </div>
        <div className="aa-cd__row">
          <label htmlFor="aa_cd_email">Email</label>
          <input type="email" id="aa_cd_email" name="aa_cd_email" required autoComplete="email" />
          <div className="aa-cd__field-error">{errors.email}</div>
        </div>
      </div>

      <div className="aa-cd__row--pair">
        <div className="aa-cd__row">
          <label htmlFor="aa_cd_phone">Phone</label>
          <input type="tel" id="aa_cd_phone" name="aa_cd_phone" required autoComplete="tel" />
          <div className="aa-cd__field-error">{errors.phone}</div>
        </div>
        <div className="aa-cd__row">
          <label htmlFor="aa_cd_type">Piece type</label>
          <select id="aa_cd_type" name="aa_cd_type" defaultValue="">
            <option value="">Select one</option>
            {TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="aa-cd__row--pair">
        <div className="aa-cd__row">
          <label htmlFor="aa_cd_metal">Metal preference</label>
          <select id="aa_cd_metal" name="aa_cd_metal" defaultValue="">
            <option value="">Not sure yet</option>
            {METALS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
        <div className="aa-cd__row">
          <label htmlFor="aa_cd_budget">Budget range</label>
          <select id="aa_cd_budget" name="aa_cd_budget" defaultValue="">
            <option value="">Prefer not to say</option>
            {BUDGETS.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="aa-cd__row">
        <label htmlFor="aa_cd_details">Describe your vision</label>
        <textarea
          id="aa_cd_details"
          name="aa_cd_details"
          required
          placeholder="Shapes, stones, inspiration, an occasion you're designing for…"
        />
        <div className="aa-cd__field-error">{errors.details}</div>
      </div>

      <div className="aa-cd__row">
        <label htmlFor="aa_cd_image">
          Inspiration photo <span className="aa-cd__optional">(optional, JPG/PNG/WebP, up to 8MB)</span>
        </label>
        <div className="aa-cd__file">
          <label className="aa-cd__file-btn" htmlFor="aa_cd_image">
            Choose file
          </label>
          <input type="file" id="aa_cd_image" name="aa_cd_image" accept={ACCEPT.join(",")} onChange={onFile} />
          <span className="aa-cd__file-name">{fileName}</span>
        </div>
      </div>

      <button type="submit" className="aa-cd__submit" disabled={sending}>
        {sending ? "Sending…" : "Send request"}
      </button>
      <div className={"aa-cd__notice" + (notice?.error ? " aa-cd__notice--error" : "")} role="status" aria-live="polite">
        {notice?.text}
      </div>
    </form>
  );
}

export function CustomDesignForm() {
  // "mount" = the WordPress spot was found; "inline" = it wasn't, so show the form here instead.
  const [target, setTarget] = useState<HTMLElement | "inline" | null>(null);
  useEffect(() => setTarget(document.getElementById("aa-cd-mount") ?? "inline"), []);

  if (!target) return null;
  if (target === "inline") {
    return (
      <div className="container section narrow">
        <div className="aa-cd">
          <Form />
        </div>
      </div>
    );
  }
  return createPortal(<Form />, target);
}
