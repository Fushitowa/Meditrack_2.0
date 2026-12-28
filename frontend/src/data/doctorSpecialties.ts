export const DOCTOR_SPECIALTIES = [
  "Anesthesiology",
  "Cardiology",
  "Cardiovascular Surgery",
  "Dermatology",
  "Diagnostics Review",
  "Emergency Medicine",
  "Endocrinology",
  "Family Medicine",
  "Follow-up Visits",
  "Gastroenterology",
  "General Consultation",
  "General Surgery",
  "Internal Medicine",
  "Nephrology",
  "Neurology",
  "Obstetrics & Gynecology",
  "Oncology",
  "Ophthalmology",
  "Orthopedics",
  "Pediatrics",
  "Preventive Care",
  "Psychiatry",
  "Pulmonology",
  "Radiology",
  "Surgeon",
  "Urology",
] as const;

export function normalizeDoctorSpecialties(values: string[]): string[] {
  const optionsByLowercase = new Map(DOCTOR_SPECIALTIES.map((value) => [value.toLowerCase(), value]));
  const normalized = values
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => optionsByLowercase.get(value.toLowerCase()) ?? value);
  return [...new Set(normalized)];
}
