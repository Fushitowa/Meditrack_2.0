import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { jsonResponse, optionsResponse } from "../_shared/http.ts";

interface SlotCandidate {
  doctorId: string;
  scheduledAt: string;
}

function validUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase availability service is not configured." }, 500);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "The availability request must contain valid JSON." }, 400);
  }

  const rawSlots = (body as { slots?: unknown } | null)?.slots;
  if (!Array.isArray(rawSlots) || rawSlots.length > 5000) {
    return jsonResponse({ error: "Provide a valid list of appointment slots." }, 400);
  }

  const slots: SlotCandidate[] = [];
  for (const item of rawSlots) {
    const candidate = item as Partial<SlotCandidate>;
    if (typeof candidate.doctorId !== "string" || !validUuid(candidate.doctorId)) {
      return jsonResponse({ error: "A valid doctor is required for each slot." }, 400);
    }
    if (typeof candidate.scheduledAt !== "string" || Number.isNaN(Date.parse(candidate.scheduledAt))) {
      return jsonResponse({ error: "Each slot must have a valid appointment time." }, 400);
    }
    slots.push({ doctorId: candidate.doctorId, scheduledAt: new Date(candidate.scheduledAt).toISOString() });
  }

  if (slots.length === 0) return jsonResponse({ availableSlots: [] });

  const timestamps = slots.map((slot) => Date.parse(slot.scheduledAt));
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: appointments, error } = await supabase
    .from("appointments")
    .select("doctor_id, scheduled_at")
    .in("status", ["pending", "confirmed"])
    .gte("scheduled_at", new Date(Math.min(...timestamps)).toISOString())
    .lte("scheduled_at", new Date(Math.max(...timestamps)).toISOString());

  if (error) return jsonResponse({ error: "Unable to check appointment availability." }, 500);

  const occupied = new Set((appointments ?? []).map((appointment) =>
    `${appointment.doctor_id}|${Date.parse(appointment.scheduled_at)}`,
  ));
  const availableSlots = slots.filter((slot) => !occupied.has(`${slot.doctorId}|${Date.parse(slot.scheduledAt)}`));
  return jsonResponse({ availableSlots });
});
