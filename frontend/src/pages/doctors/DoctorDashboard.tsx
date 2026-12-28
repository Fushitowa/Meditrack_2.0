import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { SignOutButton } from "../../auth/AuthRoutes";
import { useAuth } from "../../auth/AuthProvider";
import { DOCTOR_SPECIALTIES, normalizeDoctorSpecialties } from "../../data/doctorSpecialties";
import "../../assets/styles/DoctorDashboard.css";
import { appointments as previewAppointments, patients as previewPatients } from "../../data/previewData";

type IconName = "overview" | "calendar" | "patients" | "records" | "search" | "arrow";

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    patients: <><path d="M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20" /><circle cx="10" cy="7" r="3.5" /><path d="M17 4.5a3.5 3.5 0 0 1 0 6.8M20 20v-1.5a3.5 3.5 0 0 0-2.5-3.35" /></>,
    records: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  };

  return (
    <svg
      aria-hidden="true"
      className="doctor-icon"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.7"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

const appointments = previewAppointments.map((appointment) => ({
    time: appointment.displayTime,
    patient: appointment.name,
    patientId: appointment.patientId,
    age: `${appointment.age} yrs`,
    reason: appointment.reason,
    status: appointment.status,
    initials: appointment.initials,
    color: appointment.color,
  }));

const followUps: { initials: string; name: string; detail: string; due: string; color: string }[] = [];

const navigation = [
  { label: "Overview", to: "/doctor", icon: "overview" as const },
  { label: "Appointments", to: "/doctor/appointments", icon: "calendar" as const },
  { label: "My patients", to: "/doctor/patients", icon: "patients" as const },
  { label: "Clinical records", to: "/doctor/records", icon: "records" as const },
];

function DoctorDashboard() {
  const [patientSearch, setPatientSearch] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem("meditrack-workspace-sidebar-collapsed") === "true");
  const { pathname } = useLocation();
  const { profile, updateDoctorProfile } = useAuth();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [profileFirstNameDraft, setProfileFirstNameDraft] = useState(profile?.firstName ?? "");
  const [profileMiddleNameDraft, setProfileMiddleNameDraft] = useState(profile?.middleName ?? "");
  const [profileLastNameDraft, setProfileLastNameDraft] = useState(profile?.lastName ?? "");
  const [profileSpecialtiesDraft, setProfileSpecialtiesDraft] = useState(profile?.specialties ?? []);
  const [specialtyDropdownOpen, setSpecialtyDropdownOpen] = useState(false);
  const [specialtySearch, setSpecialtySearch] = useState("");
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null);
  const [removeProfilePhoto, setRemoveProfilePhoto] = useState(false);
  const [profilePhotoPreview, setProfilePhotoPreview] = useState<string | null>(profile?.avatarUrl ?? null);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const doctorName = profile?.fullName || "Doctor";
  const doctorSpecialty = profile?.specialties?.join(", ") || profile?.specialty || "Clinician";
  const doctorInitials = doctorName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const activeSection = navigation.find((item) => item.to === pathname)?.label ?? "Overview";
  const today = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
  const todayHeading = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date()).toUpperCase();
  useEffect(() => {
    if (!profilePhotoFile) {
      setProfilePhotoPreview(removeProfilePhoto ? null : profile?.avatarUrl ?? null);
      return;
    }
    const objectUrl = URL.createObjectURL(profilePhotoFile);
    setProfilePhotoPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [profilePhotoFile, profile?.avatarUrl, removeProfilePhoto]);
  const visibleAppointments = appointments.filter((appointment) =>
    `${appointment.patient} ${appointment.reason} ${appointment.patientId}`
      .toLowerCase()
      .includes(patientSearch.toLowerCase()),
  );
  const visiblePatients = previewPatients
    .filter((patient) => `${patient.name} ${patient.id} ${patient.condition}`
      .toLowerCase()
      .includes(patientSearch.toLowerCase()));
  const specialtyChoices = [...new Set([...DOCTOR_SPECIALTIES, ...profileSpecialtiesDraft])];
  const visibleSpecialtyChoices = specialtyChoices.filter((specialty) => specialty.toLowerCase().includes(specialtySearch.trim().toLowerCase()));

  async function handleProfileSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profileSpecialtiesDraft.length === 0) {
      setProfileSaveError("Select at least one specialty.");
      setSpecialtyDropdownOpen(true);
      return;
    }
    setProfileSaving(true);
    setProfileSaveError(null);
    try {
      await updateDoctorProfile({
        firstName: profileFirstNameDraft,
        middleName: profileMiddleNameDraft,
        lastName: profileLastNameDraft,
        specialties: profileSpecialtiesDraft,
        avatarFile: profilePhotoFile,
        removeAvatar: removeProfilePhoto,
      });
      setProfilePhotoFile(null);
      setRemoveProfilePhoto(false);
      setProfileEditorOpen(false);
      setProfileMenuOpen(false);
    } catch (saveError) {
      setProfileSaveError(saveError instanceof Error ? saveError.message : "Unable to update your profile.");
    } finally {
      setProfileSaving(false);
    }
  }

  return (
    <div className="doctor-dashboard">
      <aside className={`doctor-sidebar${sidebarCollapsed ? " is-collapsed" : ""}`}>
        <Link className="doctor-brand" to="/doctor" aria-label="MediTrack doctor portal">
          <span className="doctor-brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <rect width="40" height="40" rx="13" fill="currentColor" />
              <path d="M20 10.5v19M10.5 20h19" stroke="white" strokeLinecap="round" strokeWidth="3.5" />
              <circle cx="20" cy="20" r="2.2" fill="white" />
            </svg>
          </span>
          <span>MediTrack</span>
          <span className="doctor-brand-label">DOCTOR</span>
        </Link>

        <button
          aria-expanded={!sidebarCollapsed}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Minimize sidebar"}
          className="doctor-sidebar-toggle"
          onClick={() => setSidebarCollapsed((current) => {
            const next = !current;
            localStorage.setItem("meditrack-workspace-sidebar-collapsed", String(next));
            return next;
          })}
          title={sidebarCollapsed ? "Expand sidebar" : "Minimize sidebar"}
          type="button"
        >
          <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
            <rect x="3" y="3.5" width="18" height="17" rx="2.5" />
            <path d="M9 4v16m8-12-4 4 4 4" className={sidebarCollapsed ? "toggle-arrow-expanded" : ""} />
          </svg>
        </button>

        <nav className="doctor-nav" aria-label="Doctor portal">
          <span className="doctor-nav-label">MY WORKSPACE</span>
          {navigation.map((item) => (
            <NavLink
              aria-label={item.label}
              className={({ isActive }) => `doctor-nav-link${isActive ? " active" : ""}`}
              end
              key={item.to}
              to={item.to}
              title={item.label}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="doctor-sidebar-bottom">
          <SignOutButton className="doctor-sidebar-sign-out" />
        </div>

      </aside>

      <main className="doctor-main">
        <header className="doctor-topbar">
          <div className="doctor-breadcrumb"><span>Doctor workspace</span><span>/</span><strong>{activeSection}</strong></div>
          <div className="doctor-profile-menu">
            <button
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              className="doctor-user doctor-header-user doctor-header-profile"
              onClick={() => setProfileMenuOpen((open) => !open)}
              type="button"
            >
              <span className="doctor-avatar doctor-avatar-teal">{profile?.avatarUrl ? <img alt="" src={profile.avatarUrl} /> : doctorInitials}</span>
              <span className="doctor-user-copy"><strong>{doctorName}</strong><small>{doctorSpecialty}</small></span>
              <svg aria-hidden="true" className={profileMenuOpen ? "profile-chevron is-open" : "profile-chevron"} fill="none" viewBox="0 0 20 20"><path d="m5 7.5 5 5 5-5" /></svg>
            </button>
            {profileMenuOpen && (
              <div className="doctor-profile-dropdown" role="menu">
                <div className="doctor-profile-dropdown-summary"><strong>{doctorName}</strong><small>{profile?.email}</small></div>
                <button
                  onClick={() => {
                    setProfileFirstNameDraft(profile?.firstName ?? "");
                    setProfileMiddleNameDraft(profile?.middleName ?? "");
                    setProfileLastNameDraft(profile?.lastName ?? "");
                    setProfileSpecialtiesDraft(normalizeDoctorSpecialties(profile?.specialties ?? profile?.specialty?.split(",") ?? []));
                    setSpecialtyDropdownOpen(false);
                    setSpecialtySearch("");
                    setProfilePhotoFile(null);
                    setRemoveProfilePhoto(false);
                    setProfileSaveError(null);
                    setProfileMenuOpen(false);
                    setProfileEditorOpen(true);
                  }}
                  role="menuitem"
                  type="button"
                >
                  <span aria-hidden="true">✎</span> Edit profile
                </button>
              </div>
            )}
          </div>
        </header>

        {profileEditorOpen && (
          <div className="doctor-profile-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setProfileEditorOpen(false); }} onKeyDown={(event) => { if (event.key === "Escape") setProfileEditorOpen(false); }}>
            <section aria-labelledby="doctor-profile-modal-title" aria-modal="true" className="doctor-profile-modal" role="dialog">
              <header className="doctor-profile-modal-heading">
                <div><span className="doctor-eyebrow">ACCOUNT SETTINGS</span><h2 id="doctor-profile-modal-title">Edit profile</h2><p>Update how your information appears in the doctor workspace.</p></div>
                <button aria-label="Close edit profile" className="doctor-profile-close" onClick={() => setProfileEditorOpen(false)} type="button">×</button>
              </header>
              <form className="doctor-profile-form" onSubmit={(event) => void handleProfileSave(event)}>
                <div className="doctor-profile-photo-field">
                  <span className="doctor-profile-photo-preview">{profilePhotoPreview ? <img alt="Profile preview" src={profilePhotoPreview} /> : doctorInitials}</span>
                  <div><strong>Profile picture</strong><small>PNG, JPG, or WEBP · Up to 5 MB</small><div className="doctor-profile-photo-actions"><label className="doctor-profile-upload" htmlFor="doctor-profile-photo">{profilePhotoPreview ? "Change photo" : "Add photo"}</label>{profilePhotoPreview && <button onClick={() => { setProfilePhotoFile(null); setRemoveProfilePhoto(true); }} type="button">Remove</button>}</div></div>
                  <input
                    accept="image/png,image/jpeg,image/webp"
                    className="doctor-profile-file-input"
                    id="doctor-profile-photo"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (!file) return;
                      if (!new Set(["image/png", "image/jpeg", "image/webp"]).has(file.type)) {
                        setProfileSaveError("Choose a PNG, JPG, or WEBP image.");
                        event.target.value = "";
                        return;
                      }
                      if (file.size > 5 * 1024 * 1024) {
                        setProfileSaveError("Choose an image smaller than 5 MB.");
                        event.target.value = "";
                        return;
                      }
                      setProfileSaveError(null);
                      setRemoveProfilePhoto(false);
                      setProfilePhotoFile(file);
                    }}
                    type="file"
                  />
                </div>
                <div className="doctor-profile-name-grid">
                  <label>First name<input autoComplete="given-name" autoFocus maxLength={80} onChange={(event) => setProfileFirstNameDraft(event.target.value)} required value={profileFirstNameDraft} /></label>
                  <label>Middle name<input autoComplete="additional-name" maxLength={80} onChange={(event) => setProfileMiddleNameDraft(event.target.value)} value={profileMiddleNameDraft} /></label>
                  <label>Last name<input autoComplete="family-name" maxLength={80} onChange={(event) => setProfileLastNameDraft(event.target.value)} required value={profileLastNameDraft} /></label>
                </div>
                <div className="doctor-specialty-picker">
                  <span className="doctor-specialty-label">Specialties <small>Select all that apply</small></span>
                  <button aria-expanded={specialtyDropdownOpen} aria-haspopup="true" className="doctor-specialty-trigger" onClick={() => { setSpecialtyDropdownOpen((open) => !open); setSpecialtySearch(""); }} type="button">
                    <span>{profileSpecialtiesDraft.length ? `${profileSpecialtiesDraft.length} selected` : "Choose specialties"}</span>
                    <svg aria-hidden="true" className={specialtyDropdownOpen ? "is-open" : ""} fill="none" viewBox="0 0 20 20"><path d="m5 7.5 5 5 5-5" /></svg>
                  </button>
                  {specialtyDropdownOpen && (
                    <div aria-label="Available doctor specialties" className="doctor-specialty-options" role="group">
                      <label className="doctor-specialty-search">
                        <Icon name="search" />
                        <input aria-label="Search specialties" onChange={(event) => setSpecialtySearch(event.target.value)} placeholder="Search specialties" value={specialtySearch} />
                      </label>
                      <div className="doctor-specialty-options-list">
                        {visibleSpecialtyChoices.map((specialty) => (
                          <label className="doctor-specialty-option" key={specialty}>
                            <input checked={profileSpecialtiesDraft.includes(specialty)} onChange={() => setProfileSpecialtiesDraft((current) => current.includes(specialty) ? current.filter((item) => item !== specialty) : [...current, specialty])} type="checkbox" />
                            <span>{specialty}</span>
                          </label>
                        ))}
                        {visibleSpecialtyChoices.length === 0 && <p className="doctor-specialty-no-results">No specialties match “{specialtySearch}”.</p>}
                      </div>
                    </div>
                  )}
                  {profileSpecialtiesDraft.length > 0 && (
                    <div aria-label="Selected specialties" className="doctor-specialty-chips">
                      {profileSpecialtiesDraft.map((specialty) => <button aria-label={`Remove ${specialty}`} key={specialty} onClick={() => setProfileSpecialtiesDraft((current) => current.filter((item) => item !== specialty))} type="button">{specialty}<span aria-hidden="true">×</span></button>)}
                    </div>
                  )}
                </div>
                {profileSaveError && <p className="doctor-profile-error" role="alert">{profileSaveError}</p>}
                <div className="doctor-profile-form-actions"><button className="doctor-profile-cancel" onClick={() => setProfileEditorOpen(false)} type="button">Cancel</button><button className="doctor-profile-save" disabled={profileSaving} type="submit">{profileSaving ? "Saving…" : "Save changes"}</button></div>
              </form>
            </section>
          </div>
        )}

        <div className="doctor-content">
          <section className="doctor-heading" id="doctor-overview">
            <div>
              <span className="doctor-eyebrow">{todayHeading}</span>
              <h1>Good morning, {doctorName}</h1>
              <p>Here’s your care schedule and patient follow-ups for today.</p>
            </div>
            <div className="doctor-heading-actions">
              <Link className="doctor-primary-action" to="/doctor/appointments">View appointments <Icon name="arrow" /></Link>
              <Link className="doctor-secondary-action" to="/doctor/records">Clinical records</Link>
            </div>
          </section>

          <div className="doctor-preview-note">
            <span />
            Doctor portal preview
            <small>Sample data only — no patient information is connected.</small>
          </div>

          <section className="doctor-stat-grid" aria-label="Your clinic summary">
            <article className="doctor-stat-card">
              <span>Appointments today</span><span className="doctor-stat-icon stat-green"><Icon name="calendar" /></span>
              <strong>0</strong><small>No appointments scheduled</small>
            </article>
            <article className="doctor-stat-card">
              <span>My patients</span><span className="doctor-stat-icon stat-purple"><Icon name="patients" /></span>
              <strong>0</strong><small>No patients assigned</small>
            </article>
            <article className="doctor-stat-card">
              <span>Notes to complete</span><span className="doctor-stat-icon stat-amber"><Icon name="records" /></span>
              <strong>0</strong><small>No notes to review</small>
            </article>
          </section>

          <div className="doctor-main-grid">
            <section className="doctor-panel doctor-appointments" id="doctor-appointments">
              <div className="doctor-panel-heading">
                <div><h2>Today’s appointments</h2><p>{today}</p></div>
                <Link to="/doctor/appointments" className="doctor-text-link">Full schedule <Icon name="arrow" /></Link>
              </div>
              <div className="doctor-appointment-list">
                {visibleAppointments.map((appointment) => (
                  <article className="doctor-appointment" key={appointment.patient}>
                    <span className="doctor-appointment-time">{appointment.time}</span>
                    <span className={`doctor-avatar doctor-avatar-${appointment.color}`}>{appointment.initials}</span>
                    <div className="doctor-appointment-detail">
                      <strong>{appointment.patient} <small>{appointment.age}</small></strong>
                      <span>{appointment.reason}</span>
                    </div>
                    <span className={`doctor-appointment-status doctor-status-${appointment.status.toLowerCase().replaceAll(" ", "-")}`}>{appointment.status}</span>
                  </article>
                ))}
                {visibleAppointments.length === 0 && (
                  <div className="doctor-empty-state">
                    <span className="doctor-empty-icon"><Icon name="calendar" /></span>
                    <strong>{patientSearch ? "No matching appointments" : "Your schedule is clear"}</strong>
                    <span>{patientSearch ? `No visits match “${patientSearch}”.` : "New appointment requests will appear here when they are assigned to you."}</span>
                    {!patientSearch && <Link to="/doctor/appointments">Open appointment schedule <Icon name="arrow" /></Link>}
                  </div>
                )}
              </div>
            </section>

            <section className="doctor-panel follow-up-panel" id="doctor-notes">
              <div className="doctor-panel-heading">
                <div><h2>Follow-ups &amp; notes</h2><p>Items that need your attention</p></div>
                <span className="doctor-follow-up-count">{followUps.length}</span>
              </div>
              <div className="doctor-follow-up-list">
                {followUps.map((item) => (
                  <article className="doctor-follow-up" key={item.name}>
                    <span className={`doctor-avatar doctor-avatar-${item.color}`}>{item.initials}</span>
                    <span className="follow-up-copy"><strong>{item.name}</strong><small>{item.detail}</small></span>
                    <time>{item.due}</time>
                  </article>
                ))}
                {followUps.length === 0 && <div className="doctor-empty-state compact"><span className="doctor-empty-icon"><Icon name="records" /></span><strong>Nothing needs your attention</strong><span>Clinical follow-ups will be listed here.</span></div>}
              </div>
              <Link className="doctor-list-footer" to="/doctor/records">Review clinical notes <Icon name="arrow" /></Link>
            </section>
          </div>

          <section className="doctor-panel doctor-patients-panel" id="doctor-patients">
            <div className="doctor-panel-heading doctor-patients-heading">
              <div><h2>My patients</h2><p>Patients assigned to your care</p></div>
              <label className="doctor-patient-search">
                <Icon name="search" />
                <input
                  aria-label="Search today's patients"
                  onChange={(event) => setPatientSearch(event.target.value)}
                  placeholder="Search today's patients"
                  value={patientSearch}
                />
              </label>
            </div>
            <div className="doctor-patient-strip">
              {visiblePatients.slice(0, 3).map((patient) => (
                <article className="doctor-patient-card" key={patient.id}>
                  <span className={`doctor-avatar doctor-avatar-${patient.color}`}>{patient.initials}</span>
                  <span><strong>{patient.name}</strong><small>{patient.condition}</small></span>
                  <Link to="/doctor/appointments" aria-label={`View ${patient.name}'s appointment`}><Icon name="arrow" /></Link>
                </article>
              ))}
              {visiblePatients.length === 0 && (
                <div className="doctor-empty-state patient-empty"><span className="doctor-empty-icon"><Icon name="patients" /></span><strong>{patientSearch ? "No matching patients" : "Your patient list is ready"}</strong><span>{patientSearch ? `No patients match “${patientSearch}”.` : "Patients assigned to your care will appear here."}</span>{!patientSearch && <Link to="/doctor/patients">Open patient list <Icon name="arrow" /></Link>}</div>
              )}
            </div>
          </section>
          <footer className="doctor-footer"><span>© {new Date().getFullYear()} MediTrack</span><span>Doctor workspace · Preview</span></footer>
        </div>
      </main>
    </div>
  );
}

export default DoctorDashboard;
