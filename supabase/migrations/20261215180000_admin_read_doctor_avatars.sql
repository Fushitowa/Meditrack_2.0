create policy "Admins can read doctor avatar files"
on storage.objects for select to authenticated
using (
  bucket_id = 'doctor-avatars'
  and (select public.is_admin())
);
