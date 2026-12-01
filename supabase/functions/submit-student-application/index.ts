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

const textField = (value: unknown, max = 500) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    const input = await req.json();
    const studentName = textField(input.student_name, 160);
    const guardianName = textField(input.guardian_name, 160);
    const guardianPhone = textField(input.guardian_phone, 50);
    const relationship = textField(input.relationship, 40);
    const courseInterest = textField(input.course_interest, 1000);
    const deliveryMode = textField(input.delivery_mode, 30);
    const location = textField(input.location, 200);

    if (!studentName || !guardianName || !guardianPhone || !relationship ||
        !courseInterest || !location || !["online", "physical"].includes(deliveryMode) ||
        input.privacy_consent !== true) {
      return respond({ error: "Please complete all required fields and accept the privacy notice." }, 400);
    }

    const studentEmail = textField(input.student_email, 254) || null;
    const guardianEmail = textField(input.guardian_email, 254) || null;
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if ((studentEmail && !emailPattern.test(studentEmail)) ||
        (guardianEmail && !emailPattern.test(guardianEmail))) {
      return respond({ error: "Please enter a valid email address." }, 400);
    }

    const dob = textField(input.date_of_birth, 10) || null;
    if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      return respond({ error: "Please enter a valid date of birth." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return respond({ error: "Registration service is not configured." }, 500);
    }

    const db = createClient(supabaseUrl, serviceKey);
    const { data, error } = await db
      .from("student_applications")
      .insert({
        student_name: studentName,
        date_of_birth: dob,
        student_email: studentEmail,
        location,
        guardian_name: guardianName,
        relationship,
        guardian_phone: guardianPhone,
        guardian_email: guardianEmail,
        course_interest: courseInterest,
        delivery_mode: deliveryMode,
        preferred_schedule: textField(input.preferred_schedule, 200) || null,
        additional_notes: textField(input.additional_notes, 2000) || null,
        privacy_consent: true,
        status: "pending",
      })
      .select("id")
      .single();

    if (error) {
      console.error("Application insert failed:", error.message);
      return respond({ error: "We could not save your application. Please try again." }, 500);
    }

    return respond({ success: true, application_id: data.id });
  } catch (error) {
    console.error("Application submission error:", error);
    return respond({ error: "The application could not be processed. Please try again." }, 500);
  }
});
