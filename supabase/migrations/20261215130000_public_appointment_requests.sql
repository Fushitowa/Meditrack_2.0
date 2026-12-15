-- Public appointment requests for the separate patient portal.

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  doctor_id uuid not null references public.doctors (profile_id) on delete restrict,
  patient_id uuid references public.patients (id) on delete set null,
  first_name text not null,
  last_name text not null,
  date_of_birth date,
  sex text check (sex in ('female', 'male', 'intersex', 'unknown')),
  phone text not null,
  email text not null,
  address text,
  emergency_contact_name text,
  emergency_contact_phone text,
  scheduled_at timestamptz not null,
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index appointments_doctor_scheduled_idx
  on public.appointments (doctor_id, scheduled_at);
create index appointments_status_created_idx
  on public.appointments (status, created_at desc);
create index appointments_email_idx
  on public.appointments (email);
create index appointments_patient_id_idx
  on public.appointments (patient_id);

alter table public.appointments enable row level security;

create trigger appointments_set_updated_at
before update on public.appointments
for each row execute function public.set_updated_at();

-- Anonymous/public roles receive no read or write policies for this table.
-- Public operations are handled only by authenticated Edge Functions using
-- the service role. Staff access remains enforced by RLS below.

create policy "Admins can read appointments"
on public.appointments for select to authenticated
using ((select public.is_admin()));

create policy "Assigned doctors can read their appointments"
on public.appointments for select to authenticated
using (doctor_id = (select auth.uid()));

create policy "Admins can manage appointments"
on public.appointments for all to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy "Assigned doctors can update appointments"
on public.appointments for update to authenticated
using (doctor_id = (select auth.uid()))
with check (doctor_id = (select auth.uid()));

comment on table public.appointments is
  'Publicly submitted appointment requests and staff-managed scheduled appointments.';
