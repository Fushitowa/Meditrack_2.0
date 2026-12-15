import { useEffect, useState, type FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";

interface PublicDoctor {
  id: string;
  fullName: string;
  specialty: string;
}

interface BookingConfirmation {
  referenceCode: string;
  scheduledAt: string;
  status: string;
  doctorName: string;
  specialty: string;
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
const supabase = supabaseUrl && publishableKey
  ? createClient(supabaseUrl, publishableKey)
  : null;

function todayForInput() {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function App() {
  const [doctors, setDoctors] = useState<PublicDoctor[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  useEffect(() => {
    if (!supabase) {
      setError("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in patient-portal/.env.");
      setLoadingDoctors(false);
      return;
    }

    void supabase.functions.invoke("list-public-doctors")
      .then(({ data, error: functionError }) => {
        if (functionError) throw functionError;
        setDoctors(Array.isArray(data?.doctors) ? data.doctors : []);
      })
      .catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : "Unable to load doctors.");
      })
      .finally(() => setLoadingDoctors(false));
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const doctorId = String(form.get("doctorId") ?? "");
    const date = String(form.get("appointmentDate") ?? "");
    const time = String(form.get("appointmentTime") ?? "");
    const scheduledAt = new Date(`${date}T${time}:00`).toISOString();

    if (!doctorId || !date || !time) {
      setError("Please select a doctor, date, and time.");
      setSubmitting(false);
      return;
    }
    if (new Date(scheduledAt).getTime() <= Date.now()) {
      setError("Please choose a future appointment date and time.");
      setSubmitting(false);
      return;
    }

    const selectedDoctor = doctors.find((doctor) => doctor.id === doctorId);
    if (!supabase) {
      setError("The appointment service is not configured.");
      setSubmitting(false);
      return;
    }

    void supabase.functions.invoke("book-appointment", {
      body: {
        doctorId,
        firstName: String(form.get("firstName") ?? ""),
        lastName: String(form.get("lastName") ?? ""),
        dateOfBirth: String(form.get("dateOfBirth") ?? ""),
        sex: String(form.get("sex") ?? "") || undefined,
        phone: String(form.get("phone") ?? ""),
        email: String(form.get("email") ?? ""),
        address: String(form.get("address") ?? ""),
        emergencyContactName: String(form.get("emergencyContactName") ?? ""),
        emergencyContactPhone: String(form.get("emergencyContactPhone") ?? ""),
        scheduledAt,
        reason: String(form.get("reason") ?? ""),
      },
    }).then(async ({ data, error: functionError }) => {
      if (functionError) {
        let message = "Unable to submit the appointment request.";
        try {
          const context = functionError as unknown as { context?: Response };
          if (context.context) {
            const body = await context.context.json() as { error?: string };
            if (body.error) message = body.error;
          }
        } catch {
          // Keep the generic error if the function response cannot be parsed.
        }
        throw new Error(message);
      }
      setConfirmation({
        referenceCode: data.referenceCode,
        scheduledAt: data.scheduledAt,
        status: data.status,
        doctorName: selectedDoctor?.fullName ?? "Selected doctor",
        specialty: selectedDoctor?.specialty ?? "",
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }).catch((submitError: unknown) => {
      setError(submitError instanceof Error ? submitError.message : "Unable to submit the appointment request.");
    }).finally(() => setSubmitting(false));
  }

  if (confirmation) {
    const scheduled = new Date(confirmation.scheduledAt);
    return (
      <main className="patient-page">
        <header className="patient-header">
          <a className="patient-brand" href="/" aria-label="MediTrack appointment portal">
            <span className="brand-mark">+</span><strong>MediTrack</strong>
          </a>
        </header>
        <section className="confirmation-card" aria-live="polite">
          <span className="confirmation-check" aria-hidden="true">✓</span>
          <p className="eyebrow">REQUEST RECEIVED</p>
          <h1>Your appointment request is booked</h1>
          <p className="confirmation-copy">The clinic will review your request and contact you to confirm the appointment.</p>
          <dl className="confirmation-details">
            <div><dt>Reference</dt><dd>{confirmation.referenceCode}</dd></div>
            <div><dt>Doctor</dt><dd>{confirmation.doctorName}{confirmation.specialty ? ` · ${confirmation.specialty}` : ""}</dd></div>
            <div><dt>Date & time</dt><dd>{scheduled.toLocaleString([], { dateStyle: "long", timeStyle: "short" })}</dd></div>
            <div><dt>Status</dt><dd><span className="status-pill">{confirmation.status}</span></dd></div>
          </dl>
          <button className="primary-button" type="button" onClick={() => setConfirmation(null)}>Request another appointment</button>
        </section>
      </main>
    );
  }

  return (
    <main className="patient-page">
      <header className="patient-header">
        <a className="patient-brand" href="/" aria-label="MediTrack appointment portal">
          <span className="brand-mark">+</span><strong>MediTrack</strong>
        </a>
        <span className="public-label">PUBLIC APPOINTMENTS</span>
      </header>

      <div className="patient-shell">
        <section className="patient-intro">
          <p className="eyebrow">NORTHSTAR CLINIC</p>
          <h1>Request an appointment</h1>
          <p>Choose a doctor and tell us when you would like to visit. No account or sign-in is required.</p>
        </section>

        {error && <div className="form-error" role="alert">{error}</div>}

        <form className="appointment-form" onSubmit={handleSubmit}>
          <section className="form-section">
            <div className="form-section-heading"><span>01</span><div><h2>Patient information</h2><p>Tell us who the appointment is for.</p></div></div>
            <div className="form-grid">
              <label><span>First name *</span><input name="firstName" required maxLength={120} autoComplete="given-name" /></label>
              <label><span>Last name *</span><input name="lastName" required maxLength={120} autoComplete="family-name" /></label>
              <label><span>Date of birth</span><input name="dateOfBirth" type="date" max={todayForInput()} autoComplete="bday" /></label>
              <label><span>Sex</span><select name="sex" defaultValue=""><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="intersex">Intersex</option><option value="unknown">Unknown</option></select></label>
              <label><span>Phone number *</span><input name="phone" required maxLength={40} type="tel" autoComplete="tel" /></label>
              <label><span>Email *</span><input name="email" required maxLength={254} type="email" autoComplete="email" /></label>
              <label className="full-width"><span>Address</span><input name="address" maxLength={300} autoComplete="street-address" /></label>
              <label><span>Emergency contact name</span><input name="emergencyContactName" maxLength={120} /></label>
              <label><span>Emergency contact phone</span><input name="emergencyContactPhone" maxLength={40} type="tel" /></label>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-heading"><span>02</span><div><h2>Appointment details</h2><p>Choose your preferred visit.</p></div></div>
            <div className="form-grid">
              <label className="full-width"><span>Doctor *</span>
                <select name="doctorId" required disabled={loadingDoctors || doctors.length === 0}>
                  <option value="">{loadingDoctors ? "Loading doctors…" : doctors.length ? "Select a doctor" : "No doctors available"}</option>
                  {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.fullName} · {doctor.specialty}</option>)}
                </select>
              </label>
              <label><span>Preferred date *</span><input name="appointmentDate" required type="date" min={todayForInput()} /></label>
              <label><span>Preferred time *</span>
                <select name="appointmentTime" required defaultValue="">
                  <option value="" disabled>Select a time</option>
                  <option value="08:00">8:00 AM</option><option value="09:00">9:00 AM</option><option value="10:00">10:00 AM</option>
                  <option value="11:00">11:00 AM</option><option value="13:00">1:00 PM</option><option value="14:00">2:00 PM</option>
                  <option value="15:00">3:00 PM</option><option value="16:00">4:00 PM</option>
                </select>
              </label>
              <label className="full-width"><span>Reason for visit / chief complaint *</span><textarea name="reason" required maxLength={2000} rows={5} placeholder="Briefly describe what you need help with..." /></label>
            </div>
          </section>

          <button className="primary-button submit-button" disabled={submitting || loadingDoctors} type="submit">
            {submitting ? "Submitting request…" : "Submit appointment request"}
          </button>
        </form>
      </div>
    </main>
  );
}

export default App;
