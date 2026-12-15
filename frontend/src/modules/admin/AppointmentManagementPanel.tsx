import { useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthProvider";
import { getSupabaseClient } from "../../config/supabase";

interface AppointmentRow {
  id: string;
  reference_code: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  scheduled_at: string;
  reason: string;
  status: "pending" | "confirmed" | "cancelled" | "completed";
  doctors: {
    specialty: string | null;
    profiles: { full_name: string } | null;
  } | null;
}

function statusLabel(status: AppointmentRow["status"]) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function AppointmentManagementPanel() {
  const { profile } = useAuth();
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  async function loadAppointments() {
    setLoading(true);
    setError(null);
    try {
      const supabase = getSupabaseClient();
      let query = supabase
        .from("appointments")
        .select("id, reference_code, first_name, last_name, phone, email, scheduled_at, reason, status, doctors(profile_id, specialty, profiles(full_name))")
        .order("scheduled_at", { ascending: true });
      if (profile?.role === "doctor") query = query.eq("doctor_id", profile.id);
      const { data, error: loadError } = await query;
      if (loadError) throw loadError;
      setAppointments((data ?? []) as unknown as AppointmentRow[]);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load appointment requests.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (profile) void loadAppointments();
  }, [profile?.id, profile?.role]);

  async function updateStatus(id: string, status: AppointmentRow["status"]) {
    setUpdatingId(id);
    setError(null);
    try {
      const { error: updateError } = await getSupabaseClient()
        .from("appointments")
        .update({ status })
        .eq("id", id);
      if (updateError) throw updateError;
      await loadAppointments();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Unable to update the appointment.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <section className="workspace-table-panel appointment-management" aria-label="Appointment requests">
      <div className="workspace-table-heading">
        <div>
          <h2>Incoming appointment requests</h2>
          <p>{profile?.role === "doctor" ? "Requests assigned to you" : "Public requests from the patient portal"}</p>
        </div>
        <button className="appointment-refresh" type="button" onClick={() => void loadAppointments()} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      {error && <p className="auth-form-error appointment-error" role="alert">{error}</p>}
      <div className="workspace-table-scroll">
        <table className="workspace-table appointment-table">
          <thead><tr><th>Patient</th><th>Reference</th><th>Doctor</th><th>Date & time</th><th>Reason</th><th>Status</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {appointments.map((appointment) => {
              const doctorName = appointment.doctors?.profiles?.full_name ?? "Unassigned";
              const scheduled = new Date(appointment.scheduled_at);
              return (
                <tr key={appointment.id}>
                  <td><strong>{appointment.first_name} {appointment.last_name}</strong><small>{appointment.email}<br />{appointment.phone}</small></td>
                  <td>{appointment.reference_code}</td>
                  <td>{doctorName}{appointment.doctors?.specialty ? ` · ${appointment.doctors.specialty}` : ""}</td>
                  <td>{scheduled.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>{appointment.reason}</td>
                  <td><span className={`appointment-status-status status-${appointment.status}`}>{statusLabel(appointment.status)}</span></td>
                  <td>
                    <select
                      aria-label={`Update status for ${appointment.reference_code}`}
                      className="appointment-status-select"
                      disabled={updatingId === appointment.id}
                      onChange={(event) => void updateStatus(appointment.id, event.target.value as AppointmentRow["status"])}
                      value={appointment.status}
                    >
                      <option value="pending">Pending</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="completed">Completed</option>
                    </select>
                  </td>
                </tr>
              );
            })}
            {loading && <tr><td className="workspace-empty" colSpan={7}>Loading appointment requests…</td></tr>}
            {!loading && !error && appointments.length === 0 && <tr><td className="workspace-empty" colSpan={7}>No appointment requests yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
