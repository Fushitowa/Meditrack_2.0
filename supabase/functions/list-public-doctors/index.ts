import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { corsHeaders, jsonResponse, optionsResponse } from "../_shared/http.ts";

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return optionsResponse();
  if (request.method !== "GET" && request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Supabase appointment service is not configured." }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: doctorRows, error: doctorError } = await supabase
    .from("doctors")
    .select("profile_id, specialty")
    .not("specialty", "is", null)
    .order("specialty");
  if (doctorError) {
    return jsonResponse({ error: "Unable to load doctors." }, 500);
  }

  const profileIds = (doctorRows ?? []).map((doctor) => doctor.profile_id);
  if (profileIds.length === 0) return jsonResponse({ doctors: [] });

  const { data: profileRows, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name")
    .in("id", profileIds)
    .eq("role", "doctor");
  if (profileError) {
    return jsonResponse({ error: "Unable to load doctors." }, 500);
  }

  const profiles = new Map((profileRows ?? []).map((profile) => [profile.id, profile.full_name]));
  const doctors = (doctorRows ?? [])
    .filter((doctor) => profiles.has(doctor.profile_id))
    .map((doctor) => ({
      id: doctor.profile_id,
      fullName: profiles.get(doctor.profile_id) ?? "",
      specialty: doctor.specialty ?? "",
    }))
    .filter((doctor) => doctor.fullName);

  return jsonResponse({ doctors });
});
