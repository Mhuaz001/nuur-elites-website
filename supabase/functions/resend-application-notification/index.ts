import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const respond = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "").trim();
    if (!token) return respond({ error: "Administrator sign-in is required" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const brevoKey = Deno.env.get("BREVO_API_KEY");
    if (!supabaseUrl || !serviceKey || !brevoKey) {
      return respond({ error: "Notification service is not configured" }, 500);
    }

    const db = createClient(supabaseUrl, serviceKey);
    const { data: authData, error: authError } = await db.auth.getUser(token);
    if (authError || !authData.user) return respond({ error: "Invalid or expired administrator session" }, 401);

    const { data: profile, error: profileError } = await db
      .from("profiles")
      .select("role")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (profileError || String(profile?.role || "").toLowerCase() !== "admin") {
      return respond({ error: "Administrator access is required" }, 403);
    }

    const { application_id } = await req.json();
    if (typeof application_id !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(application_id)) {
      return respond({ error: "A valid application_id is required" }, 400);
    }

    const { data: app, error: readError } = await db
      .from("student_applications")
      .select("id, student_name, date_of_birth, student_email, location, guardian_name, relationship, guardian_phone, guardian_email, course_interest, delivery_mode, preferred_schedule, additional_notes, submitted_at, status")
      .eq("id", application_id)
      .maybeSingle();

    if (readError) return respond({ error: "Could not retrieve application" }, 500);
    if (!app) return respond({ error: "Application not found" }, 404);
    if (app.status === "rejected") return respond({ error: "Notifications cannot be resent for rejected applications" }, 409);

    const fields: [string, unknown][] = [
      ["Applicant", app.student_name],
      ["Date of birth", app.date_of_birth],
      ["Student email", app.student_email],
      ["Location", app.location],
      ["Parent/guardian", app.guardian_name],
      ["Relationship", app.relationship],
      ["Phone", app.guardian_phone],
      ["Parent/guardian email", app.guardian_email],
      ["Programme(s)", app.course_interest],
      ["Learning mode", app.delivery_mode],
      ["Preferred schedule", app.preferred_schedule],
      ["Additional notes", app.additional_notes],
      ["Application status", app.status],
    ];
    const rows = fields.map(([label, value]) =>
      `<tr><th align="left" style="padding:8px;border:1px solid #ddd;background:#f6f7f5">${escapeHtml(label)}</th><td style="padding:8px;border:1px solid #ddd">${escapeHtml(value || "—")}</td></tr>`
    ).join("");

    const to = Deno.env.get("BREVO_NOTIFICATION_TO") || "nuurelites@gmail.com";
    const sender = Deno.env.get("BREVO_SENDER_EMAIL") || "nuurelites@gmail.com";
    const emailResponse = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": brevoKey, "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        sender: { name: "Nuur Elites Learning and Consultancy", email: sender },
        to: [{ email: to }],
        subject: `Application notification: ${app.student_name || "New applicant"}`,
        htmlContent: `<div style="font-family:Arial,sans-serif;color:#24352b"><h2 style="color:#155b37">Student application notification</h2><p>An administrator has requested this application notification from the Nuur Elites dashboard.</p><table style="border-collapse:collapse;width:100%">${rows}</table><p style="margin-top:18px">Please sign in to the admin portal to review this application.</p></div>`,
      }),
    });

    if (!emailResponse.ok) {
      const detail = await emailResponse.text();
      console.error("Brevo resend failed:", emailResponse.status, detail);
      return respond({ error: "Email delivery failed. Check the notification function logs for details." }, 502);
    }

    const { error: updateError } = await db
      .from("student_applications")
      .update({ admin_notification_sent_at: new Date().toISOString() })
      .eq("id", application_id);

    if (updateError) console.error("Could not record notification timestamp:", updateError.message);
    return respond({ success: true, recorded: !updateError });
  } catch (error) {
    console.error("Resend notification function error:", error);
    return respond({ error: "Notification could not be processed" }, 500);
  }
});
