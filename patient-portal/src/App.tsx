import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";

interface PublicDoctor {
  id: string;
  fullName: string;
  specialty: string;
  avatarUrl: string | null;
}

interface BookingConfirmation {
  referenceCode: string;
  scheduledAt: string;
  status: string;
  doctorName: string;
  specialty: string;
}

type PortalPage = "home" | "specialties" | "doctors" | "how-it-works" | "book";
type SlotPeriod = "morning" | "afternoon";

interface AvailableSlot {
  doctorId: string;
  scheduledAt: string;
  date: string;
  period: SlotPeriod;
}

const appointmentTimes: Record<SlotPeriod, string[]> = {
  morning: ["08:00", "09:00", "10:00", "11:00"],
  afternoon: ["13:00", "14:00", "15:00", "16:00"],
};

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function nextClinicDates(count = 5) {
  const dates: string[] = [];
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  while (dates.length < count) {
    if (date.getDay() !== 0 && date.getDay() !== 6) dates.push(localDateKey(date));
    date.setDate(date.getDate() + 1);
  }
  return dates;
}

function slotKey(doctorId: string, scheduledAt: string) {
  return `${doctorId}|${new Date(scheduledAt).getTime()}`;
}

const pagePaths: Record<PortalPage, string> = {
  home: "/",
  specialties: "/specialties",
  doctors: "/doctors",
  "how-it-works": "/how-it-works",
  book: "/book",
};

function pageFromPath(pathname: string): PortalPage {
  const path = pathname.replace(/\/+$/, "") || "/";
  const entry = Object.entries(pagePaths).find(([, route]) => route === path);
  return (entry?.[0] as PortalPage | undefined) ?? "home";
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

function Icon({ name }: { name: "heart" | "shield" | "calendar" | "doctor" | "general" | "stethoscope" | "pediatrics" | "prevention" | "followup" | "diagnostics" | "check" | "arrow" | "lock" }) {
  const paths: Record<typeof name, ReactNode> = {
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    doctor: <><circle cx="12" cy="8" r="4" /><path d="M5 21v-2a7 7 0 0 1 14 0v2M9 17v4m6-4v4" /></>,
    general: <><circle cx="12" cy="12" r="9" /><path d="M12 7v10M7 12h10" /></>,
    stethoscope: <><path d="M6 3v5a6 6 0 0 0 12 0V3M9 3H6m12 0h-3" /><path d="M12 14v3a4 4 0 0 0 8 0v-1" /><circle cx="20" cy="14" r="2" /></>,
    pediatrics: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0M8 13l4 3 4-3" /></>,
    prevention: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="M12 8v8M8 12h8" /></>,
    followup: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></>,
    diagnostics: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 7h8M8 11h2m4 0h2M8 15h2m4 0h2" /></>,
    check: <path d="m5 12 4 4L19 7" />,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
  };

  return (
    <svg aria-hidden="true" className={`icon icon-${name}`} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

function Brand() {
  return (
    <a className="patient-brand" href="/" aria-label="MediTrack Patient Portal, back to home">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>
      </span>
      <span><strong>MediTrack</strong><small>Patient Portal</small></span>
    </a>
  );
}

function App() {
  const [currentPage, setCurrentPage] = useState<PortalPage>(() => pageFromPath(window.location.pathname));
  const [previewDates] = useState(() => nextClinicDates(10));
  const [previewDate, setPreviewDate] = useState(() => nextClinicDates()[0]);
  const [selectedAppointmentDate, setSelectedAppointmentDate] = useState("");
  const [selectedAppointmentTime, setSelectedAppointmentTime] = useState("");
  const [doctors, setDoctors] = useState<PublicDoctor[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doctorLoadError, setDoctorLoadError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPage(pageFromPath(window.location.pathname));
      window.scrollTo({ top: 0, behavior: "auto" });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (loadingDoctors) return;
    if (!supabase || doctors.length === 0) {
      setAvailableSlots([]);
      setAvailabilityError(!supabase);
      setAvailabilityLoading(false);
      return;
    }

    let active = true;
    const refreshAvailability = async () => {
      const now = Date.now();
      const candidates: AvailableSlot[] = previewDates.flatMap((date) =>
        (Object.entries(appointmentTimes) as [SlotPeriod, string[]][]).flatMap(([period, times]) =>
          doctors.flatMap((doctor) => times.map((time) => ({
            doctorId: doctor.id,
            scheduledAt: new Date(`${date}T${time}:00`).toISOString(),
            date,
            period,
          }))).filter((slot) => new Date(slot.scheduledAt).getTime() > now),
        ),
      );
      setAvailabilityLoading(true);
      try {
        const { data, error: functionError } = await supabase.functions.invoke("list-public-availability", {
          body: { slots: candidates.map(({ doctorId, scheduledAt }) => ({ doctorId, scheduledAt })) },
        });
        if (functionError) throw functionError;
        if (active) {
          const openKeys = new Set<string>(
            Array.isArray(data?.availableSlots)
              ? data.availableSlots.map((slot: { doctorId: string; scheduledAt: string }) => slotKey(slot.doctorId, slot.scheduledAt))
              : [],
          );
          setAvailableSlots(candidates.filter((slot) => openKeys.has(slotKey(slot.doctorId, slot.scheduledAt))));
          setAvailabilityError(false);
        }
      } catch {
        if (active) {
          setAvailableSlots([]);
          setAvailabilityError(true);
        }
      } finally {
        if (active) setAvailabilityLoading(false);
      }
    };

    void refreshAvailability();
    const timer = window.setInterval(() => void refreshAvailability(), 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [doctors, loadingDoctors, previewDates]);

  function navigateTo(page: PortalPage) {
    const path = pagePaths[page];
    if (window.location.pathname !== path) window.history.pushState({}, "", path);
    setCurrentPage(page);
    document.querySelector<HTMLDetailsElement>(".mobile-menu")?.removeAttribute("open");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  useEffect(() => {
    if (!supabase) {
      setDoctorLoadError("Appointment booking is not configured.");
      setLoadingDoctors(false);
      return;
    }

    void supabase.functions.invoke("list-public-doctors")
      .then(({ data, error: functionError }) => {
        if (functionError) throw functionError;
        setDoctors(Array.isArray(data?.doctors) ? data.doctors : []);
        setDoctorLoadError(null);
      })
      .catch((loadError: unknown) => {
        setDoctorLoadError(loadError instanceof Error ? loadError.message : "Unable to load doctors.");
        setDoctors([]);
      })
      .finally(() => setLoadingDoctors(false));
  }, []);

  function scrollToBooking(doctorId = "", date = "") {
    if (doctorId) setSelectedDoctorId(doctorId);
    if (date) setSelectedAppointmentDate(date);
    setSelectedAppointmentTime("");
    navigateTo("book");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    const doctorId = String(form.get("doctorId") ?? "");
    const date = String(form.get("appointmentDate") ?? "");
    const time = String(form.get("appointmentTime") ?? "");
    if (!doctorId || !date || !time) {
      setError("Please select a doctor, date, and time.");
      setSubmitting(false);
      return;
    }
    const scheduledAt = new Date(`${date}T${time}:00`).toISOString();
    if (new Date(scheduledAt).getTime() <= Date.now()) {
      setError("Please choose a future appointment date and time.");
      setSubmitting(false);
      return;
    }
    if (!availableSlots.some((slot) => slot.doctorId === doctorId && slotKey(slot.doctorId, slot.scheduledAt) === slotKey(doctorId, scheduledAt))) {
      setError("That appointment time is no longer available. Please choose another time.");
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
          <div className="header-inner"><Brand /><span className="public-label"><span /> Appointment request</span></div>
        </header>
        <section className="confirmation-card" aria-live="polite">
          <span className="confirmation-check" aria-hidden="true"><Icon name="check" /></span>
          <p className="eyebrow">REQUEST RECEIVED</p>
          <h1>Thank you. We have received your request.</h1>
          <p className="confirmation-copy">The clinic team will review availability and contact you to confirm the appointment.</p>
          <dl className="confirmation-details">
            <div><dt>Reference</dt><dd>{confirmation.referenceCode}</dd></div>
            <div><dt>Doctor</dt><dd>{confirmation.doctorName}{confirmation.specialty ? ` · ${confirmation.specialty}` : ""}</dd></div>
            <div><dt>Date & time</dt><dd>{scheduled.toLocaleString([], { dateStyle: "long", timeStyle: "short" })}</dd></div>
            <div><dt>Status</dt><dd><span className="status-pill">{confirmation.status}</span></dd></div>
          </dl>
          <div className="confirmation-actions">
            <button className="secondary-button" type="button" onClick={() => {
              setConfirmation(null);
              setSelectedDoctorId("");
              setFormKey((key) => key + 1);
              navigateTo("home");
            }}>Back to home</button>
            <button className="primary-button" type="button" onClick={() => {
              setConfirmation(null);
              setSelectedDoctorId("");
              setFormKey((key) => key + 1);
              scrollToBooking();
            }}>Request another appointment</button>
          </div>
        </section>
      </main>
    );
  }

  const selectedDoctor = doctors.find((doctor) => doctor.id === selectedDoctorId);
  const selectedDateSlots = availableSlots.filter((slot) => slot.date === previewDate);
  const availableCountForPeriod = (period: SlotPeriod) => selectedDateSlots.filter((slot) => slot.period === period).length;
  const selectedDoctorAvailableTimes = selectedAppointmentDate && selectedDoctorId
    ? (Object.entries(appointmentTimes) as [SlotPeriod, string[]][])
      .flatMap(([, times]) => times)
      .filter((time) => {
        const scheduledAt = new Date(`${selectedAppointmentDate}T${time}:00`).toISOString();
        return availableSlots.some((slot) => slot.doctorId === selectedDoctorId && slotKey(slot.doctorId, slot.scheduledAt) === slotKey(selectedDoctorId, scheduledAt));
      })
    : [];

  const specialties = [
    { name: "General Consultation", copy: "Everyday health concerns and first-line clinical care.", icon: "general" as const },
    { name: "Internal Medicine", copy: "Comprehensive care for adult and chronic conditions.", icon: "stethoscope" as const },
    { name: "Pediatrics", copy: "Thoughtful, family-focused care for children.", icon: "pediatrics" as const },
    { name: "Preventive Care", copy: "Screenings and practical plans that protect long-term health.", icon: "prevention" as const },
    { name: "Follow-up Visits", copy: "Continue treatment and monitor progress with your clinician.", icon: "followup" as const },
    { name: "Diagnostics Review", copy: "Clear guidance and next steps for test results.", icon: "diagnostics" as const },
  ];

  return (
    <main className="patient-page" id="home">
      <header className="patient-header">
        <div className="header-inner">
          <Brand />
          <nav className="header-nav" aria-label="Primary navigation">
            <a href={pagePaths.home} aria-current={currentPage === "home" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("home"); }}>Home</a>
            <a href={pagePaths.specialties} aria-current={currentPage === "specialties" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("specialties"); }}>Specialties</a>
            <a href={pagePaths.doctors} aria-current={currentPage === "doctors" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("doctors"); }}>Our Doctors</a>
            <a href={pagePaths["how-it-works"]} aria-current={currentPage === "how-it-works" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("how-it-works"); }}>How It Works</a>
          </nav>
          <button className="header-cta" type="button" onClick={() => scrollToBooking()}>
            <span>Book Appointment</span>
          </button>
          <span className="public-label"><span /> Secure booking</span>
          <details className="mobile-menu">
            <summary aria-label="Open navigation menu"><span /><span /><span /></summary>
            <nav aria-label="Mobile navigation">
              <a href={pagePaths.home} aria-current={currentPage === "home" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("home"); }}>Home</a>
              <a href={pagePaths.specialties} aria-current={currentPage === "specialties" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("specialties"); }}>Specialties</a>
              <a href={pagePaths.doctors} aria-current={currentPage === "doctors" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("doctors"); }}>Our Doctors</a>
              <a href={pagePaths["how-it-works"]} aria-current={currentPage === "how-it-works" ? "page" : undefined} onClick={(event) => { event.preventDefault(); navigateTo("how-it-works"); }}>How It Works</a>
              <button type="button" onClick={() => scrollToBooking()}>Book Appointment</button>
            </nav>
          </details>
        </div>
      </header>

      {currentPage === "home" && <section className="hero-section" aria-labelledby="hero-title">
        <div className="hero-inner">
          <div className="hero-copy">
            <p className="eyebrow"><span /> MEDITRACK PATIENT PORTAL</p>
            <h1 id="hero-title">Modern outpatient care, scheduled around you.</h1>
            <p>Speak with a qualified clinician and request a convenient visit—without creating an account or signing in.</p>
            <div className="hero-actions">
              <button className="primary-button hero-primary" type="button" onClick={() => scrollToBooking()}>
                <span>Book an Appointment</span><Icon name="arrow" />
              </button>
              <a className="text-link" href={pagePaths.doctors} onClick={(event) => { event.preventDefault(); navigateTo("doctors"); }}>Meet Our Doctors <span aria-hidden="true">→</span></a>
            </div>
          </div>

          <aside className="hero-card" aria-label="Clinic appointment highlights">
              <div className="hero-card-top">
              <span><Icon name="calendar" /></span>
              <div><small>APPOINTMENT AVAILABILITY</small><strong>{availabilityLoading ? "Checking live times…" : availabilityError || doctorLoadError ? "Availability unavailable" : "Live availability"}</strong></div>
              <i className={availabilityError || Boolean(doctorLoadError) ? "availability-indicator offline" : "availability-indicator"} aria-label={availabilityError || doctorLoadError ? "Availability unavailable" : "Live availability"} />
            </div>
            <div className="hero-calendar">
              <div className="calendar-heading"><strong>Clinic availability</strong><span>MediTrack</span></div>
              <div className="calendar-grid" aria-label="Select an appointment date">
                {previewDates.slice(0, 5).map((date) => {
                  const dateValue = new Date(`${date}T12:00:00`);
                  const day = dateValue.toLocaleDateString(undefined, { weekday: "short" });
                  return (
                    <button
                      className={previewDate === date ? "calendar-day active" : "calendar-day"}
                      key={date}
                      type="button"
                      aria-label={`Choose ${dateValue.toLocaleDateString(undefined, { dateStyle: "full" })}`}
                      aria-pressed={previewDate === date}
                      onClick={() => {
                        setPreviewDate(date);
                        scrollToBooking("", date);
                      }}
                    >
                      <small>{day}</small><b>{dateValue.getDate()}</b>
                    </button>
                  );
                })}
              </div>
              {(["morning", "afternoon"] as SlotPeriod[]).map((period) => {
                const openSlots = availableCountForPeriod(period);
                const status = availabilityLoading ? "Checking" : availabilityError || doctorLoadError ? "Unavailable" : doctors.length === 0 ? "No doctors" : openSlots === 0 ? "Fully booked" : `${openSlots} ${openSlots === 1 ? "slot" : "slots"} open`;
                return <div className="availability-row" key={period}><span><i className={openSlots > 0 ? "" : "unavailable"} /> {period === "morning" ? "Morning" : "Afternoon"}</span><strong>{status}</strong></div>;
              })}
            </div>
            <div className="hero-card-footer">
              <div><strong>{loadingDoctors ? "—" : doctors.length}</strong><span>{loadingDoctors ? "Loading specialists" : doctors.length === 1 ? "Specialist available" : "Specialists available"}</span></div>
              <div><strong>No account</strong><span>Private & secure</span></div>
            </div>
          </aside>
        </div>
      </section>}

      {currentPage === "home" && <section className="highlight-strip" aria-label="Clinic highlights">
        <div>
          <span className="highlight-icon"><Icon name="heart" /></span>
          <div><strong>No Account Required</strong><small>Request care without signing in</small></div>
        </div>
        <div>
          <span className="highlight-icon"><Icon name="doctor" /></span>
          <div><strong>Verified Specialists</strong><small>Live clinic provider directory</small></div>
        </div>
        <div>
          <span className="highlight-icon"><Icon name="calendar" /></span>
          <div><strong>Clinic Confirmation</strong><small>Team reviews every request</small></div>
        </div>
        <div>
          <span className="highlight-icon"><Icon name="shield" /></span>
          <div><strong>Protected Details</strong><small>Privacy-conscious booking</small></div>
        </div>
      </section>}

      {currentPage !== "home" && <section className="page-welcome" aria-labelledby="page-title">
        <p className="eyebrow"><span /> MEDITRACK PATIENT PORTAL</p>
        <h1 id="page-title">{{
          specialties: "Care that fits your needs.",
          doctors: "Meet your care team.",
          "how-it-works": "A clear path to your visit.",
          book: "Request an appointment.",
          home: "Welcome to MediTrack.",
        }[currentPage]}</h1>
        <p>{{
          specialties: "Explore outpatient services and find the right next step for your health.",
          doctors: "Browse the available specialists and choose who you would like to see.",
          "how-it-works": "A simple, personal process from your request to clinic confirmation.",
          book: "Share a few details and our team will contact you to confirm your visit.",
          home: "Care, coordinated around you.",
        }[currentPage]}</p>
      </section>}

      {currentPage === "specialties" && <section className="content-section specialties-section" aria-labelledby="specialties-title">
        <div className="section-heading">
          <div><p className="eyebrow">CARE & SERVICES</p><h2 id="specialties-title">Care for every stage of life.</h2></div>
          <p>Access thoughtful outpatient care for routine needs, ongoing concerns, and specialist guidance.</p>
        </div>
        <div className="specialty-grid">
          {specialties.map((specialty) => (
            <article className="specialty-card" key={specialty.name}>
              <span className="service-icon"><Icon name={specialty.icon} /></span>
              <h3>{specialty.name}</h3>
              <p>{specialty.copy}</p>
              <button type="button" onClick={() => scrollToBooking()} aria-label={`Book a visit for ${specialty.name}`}>Request a visit <Icon name="arrow" /></button>
            </article>
          ))}
        </div>
      </section>}

      {currentPage === "doctors" && <section className="content-section doctors-section" aria-labelledby="doctors-title">
        <div className="section-heading doctors-heading">
          <div><p className="eyebrow">OUR CARE TEAM</p><h2 id="doctors-title">Meet your available doctors.</h2></div>
          <p>Choose a specialist below to pre-select their profile in the appointment form.</p>
        </div>
        {loadingDoctors ? (
          <div className="doctor-state" role="status">
            <span className="loading-spinner" aria-hidden="true" />
            <div><strong>Loading clinic doctors</strong><p>Please wait while we connect to the clinic directory.</p></div>
          </div>
        ) : doctorLoadError ? (
          <div className="doctor-state error-state" role="alert">
            <Icon name="shield" />
            <div><strong>Doctors are temporarily unavailable</strong><p>{doctorLoadError}</p></div>
          </div>
        ) : doctors.length === 0 ? (
          <div className="doctor-state" role="status">
            <Icon name="doctor" />
            <div><strong>No doctors are currently listed</strong><p>Please check back soon or contact the clinic for assistance.</p></div>
          </div>
        ) : (
          <div className="doctor-grid">
            {doctors.map((doctor) => (
              <article className="doctor-card" key={doctor.id}>
                <div className="doctor-avatar">{doctor.avatarUrl ? <img alt={`${doctor.fullName} profile`} loading="lazy" src={doctor.avatarUrl} /> : <Icon name="doctor" />}</div>
                <div className="doctor-card-copy">
                  <span>MediTrack</span>
                  <h3>Dr. {doctor.fullName}</h3>
                  <p>{doctor.specialty}</p>
                </div>
                <button type="button" onClick={() => scrollToBooking(doctor.id)}>
                  Book with Dr. {doctor.fullName} <Icon name="arrow" />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>}

      {currentPage === "how-it-works" && <section className="content-section how-section" aria-labelledby="how-title">
        <div className="section-heading centered-heading">
          <p className="eyebrow">A SIMPLE PROCESS</p>
          <h2 id="how-title">How booking works.</h2>
          <p>From request to confirmation, our team keeps the process clear.</p>
        </div>
        <div className="steps-grid">
          <article><span>01</span><div className="step-icon"><Icon name="doctor" /></div><h3>Share your details</h3><p>Fill out patient and preferred visit details.</p></article>
          <article><span>02</span><div className="step-icon"><Icon name="calendar" /></div><h3>Clinic team reviews</h3><p>We review availability and your requested time.</p></article>
          <article><span>03</span><div className="step-icon"><Icon name="check" /></div><h3>Receive confirmation</h3><p>We contact you with the confirmed visit details.</p></article>
        </div>
      </section>}

      {currentPage === "book" && <section className="booking-section" id="appointment-form" aria-labelledby="booking-title">
        <div className="booking-inner">
          <aside className="patient-intro" id="clinic-help">
            <div className="intro-content">
              <p className="eyebrow">REQUEST A VISIT</p>
              <h2 id="booking-title">Let us know how we can help.</h2>
              <p className="intro-copy">Choose a clinician and share your preferred visit time. Our team will review your request and contact you to confirm.</p>
            </div>
            <div className="privacy-note">
              <Icon name="lock" />
              <div><strong>Your information is protected</strong><p>Details are used only to arrange and manage your care.</p></div>
            </div>
          </aside>

          <div className="form-column">
            {error && <div className="form-error" role="alert">
              <Icon name="shield" /><span>{error}</span>
            </div>}

            <form className="appointment-form" onSubmit={handleSubmit} key={formKey}>
              <section className="form-section">
                <div className="form-section-heading"><span>01</span><div><h2>Patient information</h2><p>Tell us who the appointment is for.</p></div></div>
                <div className="form-grid">
                  <label><span>First name <b>*</b></span><input name="firstName" required maxLength={120} autoComplete="given-name" placeholder="Enter first name" /></label>
                  <label><span>Last name <b>*</b></span><input name="lastName" required maxLength={120} autoComplete="family-name" placeholder="Enter last name" /></label>
                  <label><span>Date of birth</span><input name="dateOfBirth" type="date" max={todayForInput()} autoComplete="bday" /></label>
                  <label><span>Sex</span><select name="sex" defaultValue=""><option value="">Prefer not to say</option><option value="female">Female</option><option value="male">Male</option><option value="intersex">Intersex</option><option value="unknown">Unknown</option></select></label>
                  <label><span>Phone number <b>*</b></span><input name="phone" required maxLength={40} type="tel" autoComplete="tel" placeholder="+1 555 000 0000" /></label>
                  <label><span>Email address <b>*</b></span><input name="email" required maxLength={254} type="email" autoComplete="email" placeholder="you@example.com" /></label>
                  <label className="full-width"><span>Address</span><input name="address" maxLength={300} autoComplete="street-address" placeholder="Street address, city, postal code" /></label>
                  <label><span>Emergency contact name</span><input name="emergencyContactName" maxLength={120} placeholder="Full name" /></label>
                  <label><span>Emergency contact phone</span><input name="emergencyContactPhone" maxLength={40} type="tel" placeholder="Phone number" /></label>
                </div>
              </section>

              <section className="form-section">
                <div className="form-section-heading"><span>02</span><div><h2>Appointment details</h2><p>Choose your preferred visit.</p></div></div>
                <div className="form-grid">
                  <label className="full-width"><span>Doctor <b>*</b></span>
                    <select name="doctorId" required disabled={loadingDoctors || doctors.length === 0} value={selectedDoctorId} onChange={(event) => { setSelectedDoctorId(event.target.value); setSelectedAppointmentTime(""); }}>
                      <option value="">{loadingDoctors ? "Loading doctors…" : doctors.length ? "Select a doctor" : "No doctors available"}</option>
                      {doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.fullName} · {doctor.specialty}</option>)}
                    </select>
                  </label>
                  {selectedDoctor && <div className="selected-doctor full-width"><span>Selected specialist</span><strong>{selectedDoctor.fullName}</strong><small>{selectedDoctor.specialty}</small></div>}
                  <label><span>Preferred date <b>*</b></span><input name="appointmentDate" required type="date" min={todayForInput()} max={previewDates[previewDates.length - 1]} value={selectedAppointmentDate} onChange={(event) => { setSelectedAppointmentDate(event.target.value); setSelectedAppointmentTime(""); }} /></label>
                  <label><span>Preferred time <b>*</b></span>
                    <select name="appointmentTime" required disabled={!selectedDoctorId || !selectedAppointmentDate || availabilityLoading || availabilityError} value={selectedAppointmentTime} onChange={(event) => setSelectedAppointmentTime(event.target.value)}>
                      <option value="">{!selectedDoctorId || !selectedAppointmentDate ? "Select a doctor and date first" : availabilityLoading ? "Checking availability…" : availabilityError ? "Availability unavailable" : selectedDoctorAvailableTimes.length ? "Select an available time" : "No times available on this date"}</option>
                      {selectedDoctorAvailableTimes.map((time) => <option key={time} value={time}>{new Date(`2000-01-01T${time}:00`).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</option>)}
                    </select>
                  </label>
                  <label className="full-width"><span>Reason for visit / chief complaint <b>*</b></span><textarea name="reason" required maxLength={2000} rows={5} placeholder="Briefly describe your symptoms or what you would like the doctor to review..." /></label>
                </div>
              </section>

              <label className="consent-row">
                <input type="checkbox" required name="consent" />
                <span>I confirm that the information provided is accurate and consent to being contacted about this appointment request.</span>
              </label>

              <button className="primary-button submit-button" disabled={submitting || loadingDoctors} type="submit">
                <span>{submitting ? "Submitting request…" : "Submit appointment request"}</span>
                {!submitting && <Icon name="arrow" />}
              </button>
              <p className="form-footnote">Submitting this form does not guarantee a confirmed appointment. A clinic staff member will contact you.</p>
            </form>
          </div>
        </div>
      </section>}

      <footer className="clinic-footer">
        <div className="footer-inner">
          <div className="footer-brand"><Brand /><p>Thoughtful outpatient care, coordinated around your needs.</p></div>
          <div><h2>About MediTrack</h2><p>MediTrack Patient Portal</p><p>Clinic location · City</p></div>
          <div><h2>Clinic hours</h2><p>Monday–Friday · 8:00 AM–5:00 PM</p><p>Saturday · 9:00 AM–1:00 PM</p></div>
          <div><h2>Quick links</h2><a href={pagePaths.specialties} onClick={(event) => { event.preventDefault(); navigateTo("specialties"); }}>Specialties</a><a href={pagePaths.doctors} onClick={(event) => { event.preventDefault(); navigateTo("doctors"); }}>Our Doctors</a><a href={pagePaths["how-it-works"]} onClick={(event) => { event.preventDefault(); navigateTo("how-it-works"); }}>How It Works</a><a href={pagePaths.book} onClick={(event) => { event.preventDefault(); navigateTo("book"); }}>Book an appointment</a></div>
          <p className="footer-privacy"><Icon name="lock" /> Public booking is account-free. Your details are protected and used for appointment coordination.</p>
        </div>
      </footer>
    </main>
  );
}

export default App;
