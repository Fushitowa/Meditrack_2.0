alter table public.profiles
  add column first_name text not null default '',
  add column middle_name text not null default '',
  add column last_name text not null default '',
  add column avatar_path text;

with names as (
  select id, regexp_split_to_array(btrim(full_name), '\s+') as parts
  from public.profiles
)
update public.profiles p
set first_name = coalesce(n.parts[1], ''),
    middle_name = case
      when coalesce(array_length(n.parts, 1), 0) > 2
        then array_to_string(n.parts[2:array_length(n.parts, 1) - 1], ' ')
      else ''
    end,
    last_name = case
      when coalesce(array_length(n.parts, 1), 0) > 1
        then n.parts[array_length(n.parts, 1)]
      else ''
    end
from names n
where p.id = n.id;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('doctor-avatars', 'doctor-avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Doctors can read their own avatar files"
on storage.objects for select to authenticated
using (bucket_id = 'doctor-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Doctors can upload their own avatar files"
on storage.objects for insert to authenticated
with check (bucket_id = 'doctor-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Doctors can update their own avatar files"
on storage.objects for update to authenticated
using (bucket_id = 'doctor-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'doctor-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Doctors can delete their own avatar files"
on storage.objects for delete to authenticated
using (bucket_id = 'doctor-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.update_own_doctor_profile(
  p_first_name text,
  p_middle_name text,
  p_last_name text,
  p_specialty text,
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
  clean_specialty text := btrim(coalesce(p_specialty, ''));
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
  if char_length(clean_specialty) < 2 or char_length(clean_specialty) > 120 then
    raise exception 'Enter a specialty between 2 and 120 characters.';
  end if;
  if p_avatar_path is not null and left(p_avatar_path, char_length(current_user_id::text) + 1) <> current_user_id::text || '/' then
    raise exception 'The profile photo must belong to your account.';
  end if;

  if not exists (
    select 1 from public.profiles p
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
  set specialty = clean_specialty, updated_at = now()
  where profile_id = current_user_id;
end;
$$;

revoke all on function public.update_own_doctor_profile(text, text, text, text, text) from public, anon;
grant execute on function public.update_own_doctor_profile(text, text, text, text, text) to authenticated;
