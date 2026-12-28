create or replace function public.update_own_doctor_profile(
  p_full_name text,
  p_specialty text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  clean_full_name text := btrim(coalesce(p_full_name, ''));
  clean_specialty text := btrim(coalesce(p_specialty, ''));
begin
  if current_user_id is null then
    raise exception 'You must be signed in to update your profile.';
  end if;

  if char_length(clean_full_name) < 2 or char_length(clean_full_name) > 120 then
    raise exception 'Enter a name between 2 and 120 characters.';
  end if;

  if char_length(clean_specialty) < 2 or char_length(clean_specialty) > 120 then
    raise exception 'Enter a specialty between 2 and 120 characters.';
  end if;

  if not exists (
    select 1
    from public.profiles p
    join public.doctors d on d.profile_id = p.id
    where p.id = current_user_id and p.role = 'doctor'
  ) then
    raise exception 'Only a doctor can update this profile.';
  end if;

  update public.profiles
  set full_name = clean_full_name,
      updated_at = now()
  where id = current_user_id;

  update public.doctors
  set specialty = clean_specialty,
      updated_at = now()
  where profile_id = current_user_id;
end;
$$;

revoke all on function public.update_own_doctor_profile(text, text) from public, anon;
grant execute on function public.update_own_doctor_profile(text, text) to authenticated;
