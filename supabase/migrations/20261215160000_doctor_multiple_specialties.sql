alter table public.doctors
  add column specialties text[] not null default '{}'::text[];

update public.doctors d
set specialties = coalesce(
  array(
    select btrim(item.value)
    from unnest(string_to_array(coalesce(d.specialty, ''), ',')) with ordinality as item(value, position)
    where btrim(item.value) <> ''
    order by item.position
  ),
  '{}'::text[]
);

create or replace function public.update_own_doctor_profile(
  p_first_name text,
  p_middle_name text,
  p_last_name text,
  p_specialties text[],
  p_avatar_path text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_user_id uuid := auth.uid();
  clean_first_name text := btrim(coalesce(p_first_name, ''));
  clean_middle_name text := btrim(coalesce(p_middle_name, ''));
  clean_last_name text := btrim(coalesce(p_last_name, ''));
  clean_specialties text[];
begin
  if current_user_id is null then
    raise exception 'You must be signed in to update your profile.';
  end if;
  if char_length(clean_first_name) < 1 or char_length(clean_first_name) > 80 then
    raise exception 'Enter a first name between 1 and 80 characters.';
  end if;
  if char_length(clean_middle_name) > 80 then
    raise exception 'The middle name must be 80 characters or fewer.';
  end if;
  if char_length(clean_last_name) < 1 or char_length(clean_last_name) > 80 then
    raise exception 'Enter a last name between 1 and 80 characters.';
  end if;

  select coalesce(array_agg(trimmed.value order by trimmed.position), '{}'::text[])
  into clean_specialties
  from (
    select distinct on (lower(btrim(item.value))) btrim(item.value) as value, item.position
    from unnest(coalesce(p_specialties, '{}'::text[])) with ordinality as item(value, position)
    where btrim(item.value) <> ''
    order by lower(btrim(item.value)), item.position
  ) as trimmed;

  if cardinality(clean_specialties) = 0 then
    raise exception 'Select at least one specialty.';
  end if;
  if exists (select 1 from unnest(clean_specialties) as item(value) where char_length(item.value) > 120) then
    raise exception 'Each specialty must be 120 characters or fewer.';
  end if;
  if p_avatar_path is not null and left(p_avatar_path, char_length(current_user_id::text) + 1) <> (current_user_id::text || '/') then
    raise exception 'The profile photo must belong to your account.';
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
  set first_name = clean_first_name,
      middle_name = clean_middle_name,
      last_name = clean_last_name,
      full_name = concat_ws(' ', clean_first_name, nullif(clean_middle_name, ''), clean_last_name),
      avatar_path = p_avatar_path,
      updated_at = now()
  where id = current_user_id;

  update public.doctors
  set specialties = clean_specialties,
      specialty = array_to_string(clean_specialties, ', '),
      updated_at = now()
  where profile_id = current_user_id;
end;
$$;

revoke all on function public.update_own_doctor_profile(text, text, text, text[], text) from public, anon;
grant execute on function public.update_own_doctor_profile(text, text, text, text[], text) to authenticated;
