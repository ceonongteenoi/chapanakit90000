drop policy if exists v67_member_requests_read on public.v67_member_requests;
create policy v67_member_requests_read
on public.v67_member_requests
for select to authenticated
using (
  member_id = private.v67_profile_member()
  or private.v67_profile_role() in ('admin','executive')
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('applications.read')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_requests.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_member_requests_update on public.v67_member_requests;
create policy v67_member_requests_update
on public.v67_member_requests
for update to authenticated
using (
  private.v67_profile_role() in ('admin','executive')
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('applications.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_requests.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
)
with check (
  private.v67_profile_role() in ('admin','executive')
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('applications.update')
    and exists (
      select 1 from public.v67_members m
      where m.id = v67_member_requests.member_id
        and m.tambon_id = private.v67_profile_tambon()
    )
  )
);

drop policy if exists v67_documents_insert on public.v67_documents;
create policy v67_documents_insert
on public.v67_documents
for insert to authenticated
with check (
  private.v67_profile_role() = 'admin'
  or (
    private.v67_profile_role() = 'registrar'
    and private.v67_has_permission('documents.create')
    and (
      (member_id is not null and exists (
        select 1 from public.v67_members m
        where m.id = v67_documents.member_id
          and m.tambon_id = private.v67_profile_tambon()
      ))
      or (application_id is not null and exists (
        select 1 from public.v67_applications a
        where a.id = v67_documents.application_id
          and a.tambon_id = private.v67_profile_tambon()
      ))
      or (claim_id is not null and exists (
        select 1 from public.v67_claims c
        where c.id = v67_documents.claim_id
          and c.tambon_id = private.v67_profile_tambon()
      ))
    )
  )
  or (
    private.v67_profile_role() = 'treasurer'
    and (
      private.v67_has_permission('expenses.create')
      or private.v67_has_permission('claims.read')
    )
    and (
      (member_id is not null and exists (
        select 1 from public.v67_members m
        where m.id = v67_documents.member_id
          and m.tambon_id = private.v67_profile_tambon()
      ))
      or (application_id is not null and exists (
        select 1 from public.v67_applications a
        where a.id = v67_documents.application_id
          and a.tambon_id = private.v67_profile_tambon()
      ))
      or (claim_id is not null and exists (
        select 1 from public.v67_claims c
        where c.id = v67_documents.claim_id
          and c.tambon_id = private.v67_profile_tambon()
      ))
    )
  )
);