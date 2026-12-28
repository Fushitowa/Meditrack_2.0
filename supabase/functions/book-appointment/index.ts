import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { corsHeaders, jsonResponse, optionsResponse } from "../_shared/http.ts";

interface BookingRequest {
  doctorId: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: string;
  sex?: "female" | "male" | "intersex" | "unknown";
  phone: string;
  email: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  scheduledAt: string;
  reason: string;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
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
    return jsonResponse({ error: "Supabase appointment service is not configured." }, 500);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "The booking request must contain valid JSON." }, 400);
  }

  const booking = body as Partial<BookingRequest>;
  const doctorId = text(booking.doctorId);
  const firstName = text(booking.firstName);
  const lastName = text(booking.lastName);
  const phone = text(booking.phone);
  const email = text(booking.email).toLowerCase();
  const scheduledAt = text(booking.scheduledAt);
  const reason = text(booking.reason);
  const sex = text(booking.sex);

  if (!validUuid(doctorId)) return jsonResponse({ error: "Please select a valid doctor." }, 400);
  if (!firstName || !lastName) return jsonResponse({ error: "First name and last name are required." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse({ error: "Enter a valid email address." }, 400);
  if (!phone) return jsonResponse({ error: "A phone number is required." }, 400);
  if (!scheduledAt || Number.isNaN(Date.parse(scheduledAt))) return jsonResponse({ error: "Select a valid appointment date and time." }, 400);
  if (!reason) return jsonResponse({ error: "Please describe the reason for your visit." }, 400);
  if (sex && !["female", "male", "intersex", "unknown"].includes(sex)) {
    return jsonResponse({ error: "Please select a valid sex option." }, 400);
  }

  const appointmentDate = new Date(scheduledAt);
  if (appointmentDate.getTime() <= Date.now()) {
    return jsonResponse({ error: "Appointment time must be in the future." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: doctor, error: doctorError } = await supabase
    .from("doctors")
    .select("profile_id")
    .eq("profile_id", doctorId)
    .maybeSingle();
  if (doctorError) return jsonResponse({ error: "Unable to verify the selected doctor." }, 500);
  if (!doctor) return jsonResponse({ error: "The selected doctor is unavailable." }, 400);

  const { data: existingAppointment, error: availabilityError } = await supabase
    .from("appointments")
    .select("id")
    .eq("doctor_id", doctorId)
    .eq("scheduled_at", appointmentDate.toISOString())
    .in("status", ["pending", "confirmed"])
    .limit(1)
    .maybeSingle();
  if (availabilityError) return jsonResponse({ error: "Unable to verify appointment availability." }, 500);
  if (existingAppointment) return jsonResponse({ error: "That appointment time was just booked. Please choose another time." }, 409);

  const referenceCode = `MT-${crypto.randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`;
  const { data: appointment, error: insertError } = await supabase
    .from("appointments")
    .insert({
      reference_code: referenceCode,
      doctor_id: doctorId,
      first_name: firstName,
      last_name: lastName,
      date_of_birth: text(booking.dateOfBirth) || null,
      sex: sex || null,
      phone,
      email,
      address: text(booking.address) || null,
      emergency_contact_name: text(booking.emergencyContactName) || null,
      emergency_contact_phone: text(booking.emergencyContactPhone) || null,
      scheduled_at: appointmentDate.toISOString(),
      reason,
      status: "pending",
    })
    .select("id, reference_code, scheduled_at, status")
    .single();

  if (insertError || !appointment) {
    return jsonResponse({ error: "Your appointment could not be submitted. Please try again." }, 500);
  }

  return jsonResponse({
    referenceCode: appointment.reference_code,
    scheduledAt: appointment.scheduled_at,
    status: appointment.status,
  });
});
