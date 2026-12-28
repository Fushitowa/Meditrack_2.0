import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getFunctionErrorMessage } from "../../auth/doctorAccountFunctions";
import { getSupabaseClient } from "../../config/supabase";
import { DOCTOR_SPECIALTIES } from "../../data/doctorSpecialties";

interface DoctorAccount {
  id: string;
  name: string;
  specialty: string;
  email: string;
  avatarUrl: string | null;
}

interface DoctorProfileRecord {
  id: string;
  full_name: string;
  email: string;
  avatar_path: string | null;
}

interface DoctorSpecialtyRecord {
  profile_id: string;
  specialty: string | null;
}

interface DoctorAccountForm {
  fullName: string;
  specialties: string[];
  email: string;
  password: string;
  confirmPassword: string;
}

const emptyForm: DoctorAccountForm = {
  fullName: "",
  specialties: [],
  email: "",
  password: "",
  confirmPassword: "",
};

function messageFrom(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected error occurred.";
}

function doctorInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "DR";
}

function DoctorManagementPanel({
  createOpen,
  onCreateOpenChange,
}: {
  createOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
}) {
  const [doctors, setDoctors] = useState<DoctorAccount[]>([]);
  const [search, setSearch] = useState("");
  const [specialtyFilter, setSpecialtyFilter] = useState("All specialties");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [specialtySearch, setSpecialtySearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdMessage, setCreatedMessage] = useState<string | null>(null);

  async function loadDoctors() {
    setDirectoryLoading(true);
    setDirectoryError(null);
    try {
      const supabase = getSupabaseClient();
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_path")
        .eq("role", "doctor")
        .order("full_name");
      if (profileError) throw profileError;

      const profileRows = (profileData ?? []) as DoctorProfileRecord[];
      if (profileRows.length === 0) {
        setDoctors([]);
        return;
      }

      const { data: doctorData, error: doctorError } = await supabase
        .from("doctors")
        .select("profile_id, specialty")
        .in("profile_id", profileRows.map((doctor) => doctor.id));
      if (doctorError) throw doctorError;

      const specialties = new Map(
        ((doctorData ?? []) as DoctorSpecialtyRecord[])
          .map((doctor) => [doctor.profile_id, doctor.specialty ?? ""]),
      );
      const rows = await Promise.all(profileRows.map(async (doctor) => {
        let avatarUrl: string | null = null;
        if (doctor.avatar_path) {
          const { data: signedAvatar } = await supabase.storage.from("doctor-avatars").createSignedUrl(doctor.avatar_path, 60 * 60);
          avatarUrl = signedAvatar?.signedUrl ?? null;
        }
        return {
          id: doctor.id,
          name: doctor.full_name,
          specialty: specialties.get(doctor.id) ?? "",
          email: doctor.email,
          avatarUrl,
        };
      }));
      setDoctors(rows);
    } catch (error) {
      setDirectoryError(messageFrom(error));
    } finally {
      setDirectoryLoading(false);
    }
  }

  useEffect(() => {
    void loadDoctors();
  }, []);

  const allSpecialties = useMemo(() => [...new Set(doctors.flatMap((doctor) => doctor.specialty.split(",").map((item) => item.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b)), [doctors]);
  const visibleDoctors = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return doctors.filter((doctor) => {
      const matchesSearch = !normalizedSearch || `${doctor.name} ${doctor.specialty} ${doctor.email}`.toLowerCase().includes(normalizedSearch);
      const matchesSpecialty = specialtyFilter === "All specialties" || doctor.specialty.split(",").map((item) => item.trim()).includes(specialtyFilter);
      return matchesSearch && matchesSpecialty;
    });
  }, [doctors, search, specialtyFilter]);
  const visibleSpecialties = useMemo(
    () => DOCTOR_SPECIALTIES.filter((specialty) => specialty.toLowerCase().includes(specialtySearch.trim().toLowerCase())),
    [specialtySearch],
  );

  function updateForm(field: keyof DoctorAccountForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleCreateDoctor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (form.password !== form.confirmPassword) {
      setFormError("The temporary passwords do not match.");
      return;
    }
    if (form.specialties.length === 0) {
      setFormError("Select at least one specialty.");
      return;
    }
    if (form.password.length < 12 || new TextEncoder().encode(form.password).length > 72) {
      setFormError("Use a temporary password of at least 12 characters and no more than 72 UTF-8 bytes.");
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await getSupabaseClient().functions.invoke("create-doctor", {
        body: {
          fullName: form.fullName.trim(),
          specialty: form.specialties.join(", "),
          email: form.email.trim().toLowerCase(),
          password: form.password,
        },
      });
      if (error) throw new Error(await getFunctionErrorMessage(error));
      setForm(emptyForm);
      setCreatedMessage(`Doctor account created for ${form.email.trim().toLowerCase()}.`);
      onCreateOpenChange(false);
      await loadDoctors();
    } catch (error) {
      setFormError(messageFrom(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className="workspace-table-panel admin-doctor-directory" aria-labelledby="doctor-directory-heading">
        <div className="workspace-table-heading admin-doctor-directory-heading">
          <div>
            <span className="workspace-eyebrow">PROVIDER TEAM</span>
            <h2 id="doctor-directory-heading">All doctors</h2>
            <p>Browse every doctor account and its listed specialties.</p>
          </div>
          <div className="admin-doctor-directory-controls">
            <label className="admin-doctor-search">
              <svg aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
              <input aria-label="Search doctors" onChange={(event) => setSearch(event.target.value)} placeholder="Search doctors" value={search} />
            </label>
            <label className="admin-doctor-filter-label">
              <span className="sr-only">Filter doctors by specialty</span>
              <select aria-label="Filter doctors by specialty" onChange={(event) => setSpecialtyFilter(event.target.value)} value={specialtyFilter}>
                <option>All specialties</option>
                {allSpecialties.map((specialty) => <option key={specialty}>{specialty}</option>)}
              </select>
            </label>
            <div aria-label="Directory view" className="admin-doctor-view-switch" role="group">
              <button aria-pressed={viewMode === "list"} className={viewMode === "list" ? "active" : ""} onClick={() => setViewMode("list")} title="List view" type="button"><span aria-hidden="true">☷</span><span className="sr-only">List view</span></button>
              <button aria-pressed={viewMode === "grid"} className={viewMode === "grid" ? "active" : ""} onClick={() => setViewMode("grid")} title="Grid view" type="button"><span aria-hidden="true">▦</span><span className="sr-only">Grid view</span></button>
            </div>
          </div>
        </div>

        {createdMessage && <div className="admin-doctor-created" role="status"><span>{createdMessage}</span><button onClick={() => setCreatedMessage(null)} type="button">Dismiss</button></div>}

        {viewMode === "list" ? (
          <div className="workspace-table-scroll">
            <table className="workspace-table admin-doctor-directory-table">
              <thead><tr><th>Doctor</th><th>Specialties</th><th>Work email</th></tr></thead>
              <tbody>
                {visibleDoctors.map((doctor) => (
                  <tr key={doctor.id}>
                    <td><div className="workspace-primary-cell"><span className="workspace-avatar avatar-teal">{doctor.avatarUrl ? <img alt="" src={doctor.avatarUrl} /> : doctorInitials(doctor.name)}</span><span><strong>Dr. {doctor.name}</strong><small>Doctor account</small></span></div></td>
                    <td><div className="admin-doctor-specialty-list">{doctor.specialty.split(",").map((item) => item.trim()).filter(Boolean).map((specialty) => <span className="admin-doctor-specialty" key={specialty}>{specialty}</span>)}</div>{!doctor.specialty && <span className="admin-doctor-no-specialty">No specialty listed</span>}</td>
                    <td>{doctor.email}</td>
                  </tr>
                ))}
                {directoryLoading && <tr><td className="workspace-empty" colSpan={3}>Loading doctor directory…</td></tr>}
                {!directoryLoading && directoryError && <tr><td className="workspace-empty admin-doctor-error" colSpan={3}>{directoryError}</td></tr>}
                {!directoryLoading && !directoryError && visibleDoctors.length === 0 && <tr><td className="workspace-empty" colSpan={3}>{search.trim() || specialtyFilter !== "All specialties" ? "No doctors match these filters." : "No doctor accounts yet."}</td></tr>}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="admin-doctor-grid">
            {visibleDoctors.map((doctor) => (
              <article className="admin-doctor-card" key={doctor.id}>
                <span className="admin-doctor-card-photo">{doctor.avatarUrl ? <img alt={`${doctor.name} profile`} src={doctor.avatarUrl} /> : doctorInitials(doctor.name)}</span>
                <h3>Dr. {doctor.name}</h3>
                <p>{doctor.email}</p>
                <div className="admin-doctor-specialty-list">{doctor.specialty.split(",").map((item) => item.trim()).filter(Boolean).map((specialty) => <span className="admin-doctor-specialty" key={specialty}>{specialty}</span>)}</div>
                {!doctor.specialty && <span className="admin-doctor-no-specialty">No specialty listed</span>}
              </article>
            ))}
            {directoryLoading && <p className="admin-doctor-grid-state">Loading doctor directory…</p>}
            {!directoryLoading && directoryError && <p className="admin-doctor-grid-state admin-doctor-error">{directoryError}</p>}
            {!directoryLoading && !directoryError && visibleDoctors.length === 0 && <p className="admin-doctor-grid-state">{search.trim() || specialtyFilter !== "All specialties" ? "No doctors match these filters." : "No doctor accounts yet."}</p>}
          </div>
        )}

        <footer className="workspace-table-footer">
          <span>{search.trim() || specialtyFilter !== "All specialties" ? `${visibleDoctors.length} of ${doctors.length} doctors` : `${doctors.length} doctor ${doctors.length === 1 ? "account" : "accounts"}`}</span>
          <button disabled={directoryLoading} onClick={() => void loadDoctors()} type="button">{directoryLoading ? "Loading…" : "Refresh"}</button>
        </footer>
      </section>

      {createOpen && (
        <div className="admin-create-doctor-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !submitting) onCreateOpenChange(false); }}>
          <section aria-labelledby="admin-create-doctor-title" aria-modal="true" className="admin-create-doctor-modal" role="dialog">
            <header className="admin-create-doctor-heading"><div><span className="workspace-eyebrow">PROVIDER TEAM</span><h2 id="admin-create-doctor-title">Add doctor</h2><p>Create a secure doctor account for your clinic.</p></div><button aria-label="Close add doctor" disabled={submitting} onClick={() => onCreateOpenChange(false)} type="button">×</button></header>
            <form className="admin-create-doctor-form" onSubmit={(event) => void handleCreateDoctor(event)}>
              <label className="admin-create-doctor-fullname">Full name<input autoComplete="name" maxLength={120} required value={form.fullName} onChange={(event) => updateForm("fullName", event.target.value)} /></label>
              <label>Work email<input autoComplete="email" required type="email" value={form.email} onChange={(event) => updateForm("email", event.target.value)} /></label>
              <label>Temporary password<input autoComplete="new-password" maxLength={72} minLength={12} required type="password" value={form.password} onChange={(event) => updateForm("password", event.target.value)} /></label>
              <label>Confirm temporary password<input autoComplete="new-password" maxLength={72} minLength={12} required type="password" value={form.confirmPassword} onChange={(event) => updateForm("confirmPassword", event.target.value)} /></label>
              <div className="admin-create-doctor-specialty-picker">
                <div className="admin-create-doctor-specialty-heading"><div><strong>Specialty or specialties</strong><small>Choose all that apply</small></div><span>{form.specialties.length} selected</span></div>
                <label className="admin-create-doctor-specialty-search"><span aria-hidden="true">⌕</span><input aria-label="Search specialties" onChange={(event) => setSpecialtySearch(event.target.value)} placeholder="Search specialties" value={specialtySearch} /></label>
                <div aria-label="Choose doctor specialties" className="admin-create-doctor-specialty-options" role="group">
                  {visibleSpecialties.map((specialty) => {
                    const checked = form.specialties.includes(specialty);
                    return <label className="admin-create-doctor-specialty-option" key={specialty}><input checked={checked} onChange={() => setForm((current) => ({ ...current, specialties: checked ? current.specialties.filter((item) => item !== specialty) : [...current.specialties, specialty] }))} type="checkbox" /><span>{specialty}</span></label>;
                  })}
                  {visibleSpecialties.length === 0 && <p className="admin-create-doctor-specialty-empty">No specialties match that search.</p>}
                </div>
              </div>
              {formError && <p className="admin-create-doctor-error" role="alert">{formError}</p>}
              <footer><button className="admin-create-doctor-cancel" disabled={submitting} onClick={() => onCreateOpenChange(false)} type="button">Cancel</button><button className="admin-create-doctor-submit" disabled={submitting} type="submit">{submitting ? "Creating account…" : "Create doctor account"}</button></footer>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

export default DoctorManagementPanel;
