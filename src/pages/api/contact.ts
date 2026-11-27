export const prerender = false;

import { env } from "cloudflare:workers";
import { z } from "zod";
import { Resend } from "resend";
import { sanityClient } from "@lib/sanity";
import { adminNotificationEmail, clientConfirmationEmail } from "@lib/email";

// Not secrets, and they change roughly never — no reason to make them an env
// var that can go missing in a dashboard. FROM must stay on a domain verified
// in Resend.
const FROM = "info@albatrostenerife.com";
const TO = "info@albatrostenerife.com";

// ── Zod schema ────────────────────────────────────────────────────────────────

const ContactSchema = z.object({
  firstName:  z.string().max(100),
  aptNo:      z.string().max(20).optional(),
  email:      z.email(),
  phone:      z.string().max(50),
  message:    z.string().max(3000),
  lang:       z.string(),
  source:     z.string().optional(),
  sourceName: z.string().optional(),
});

// ── POST handler ──────────────────────────────────────────────────────────────

export const POST = async ({ request }: { request: Request }) => {
  const fail = (msg: string, status = 400) =>
    Response.json({ ok: false, error: msg }, { status });

  // ── Parse form data ──────────────────────────────────────────────────────
  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return fail("Invalid request");
  }

  // ── Honeypot ─────────────────────────────────────────────────────────────
  if (data.get("_trap")) {
    return Response.json({ ok: true }); // silently succeed for bots
  }

  // ── Turnstile ─────────────────────────────────────────────────────────────
  // Fails closed: without the secret nothing gets sent, so a missing dashboard
  // variable can't silently reopen the form to bots posting to this endpoint.
  const turnstileSecret = env.TURNSTILE_SECRET_KEY;
  if (!turnstileSecret) {
    console.error("TURNSTILE_SECRET_KEY is not set");
    return fail("Form is temporarily unavailable", 503);
  }
  const token = data.get("cf-turnstile-response");
  if (typeof token !== "string" || !token) return fail("Captcha required");
  try {
    const check = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: turnstileSecret,
          response: token,
          remoteip: request.headers.get("CF-Connecting-IP") ?? undefined,
        }),
      },
    );
    const { success } = (await check.json()) as { success: boolean };
    if (!success) return fail("Captcha verification failed", 403);
  } catch (err) {
    console.error("Turnstile verification failed:", err);
    return fail("Captcha verification failed", 503);
  }

  // ── Validate fields ───────────────────────────────────────────────────────
  const parsed = ContactSchema.safeParse(Object.fromEntries(data));
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => i.message).join(", ");
    return fail(msg);
  }

  const { firstName, aptNo, email, phone, message, lang, source, sourceName } = parsed.data;

  // ── Send email via Resend ─────────────────────────────────────────────────
  // Runtime secret, read from the Worker's env binding rather than inlined into
  // the bundle at build time. Set it under the Worker's "Variables and secrets"
  // (runtime), and in .dev.vars for local `wrangler dev`.
  const resendKey = env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const from = FROM;
      const to = TO;

      // Fetch contact phone for the confirmation email
      let contactPhone: string | null = null;
      try {
        contactPhone = await sanityClient.fetch<string | null>(
          `*[_type == "contactInfo"][0].phone`
        );
      } catch { /* non-critical */ }

      const admin = adminNotificationEmail({ firstName, aptNo, email, phone, message, lang, source, sourceName });
      const confirmation = clientConfirmationEmail(lang, to, contactPhone);

      await Promise.all([
        // Notification to Ivan — reply-to goes directly to client
        resend.emails.send({ from, to, replyTo: email, subject: admin.subject, html: admin.html, text: admin.text }),
        // Confirmation to client
        resend.emails.send({ from, to: email, replyTo: to, subject: confirmation.subject, html: confirmation.html, text: confirmation.text }),
      ]);
    } catch (err) {
      console.error("Resend failed:", err);
    }
  }

  return Response.json({ ok: true });
};
