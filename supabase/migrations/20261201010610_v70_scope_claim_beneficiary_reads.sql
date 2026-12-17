
drop policy if exists v67_claim_beneficiaries_read on public.v67_claim_beneficiaries;

create policy v67_claim_beneficiaries_read
on public.v67_claim_beneficiaries
for select
to authenticated
using (
  exists (
    select 1
    from public.v67_claims c
    where c.id = v67_claim_beneficiaries.claim_id
      and (
        private.v67_profile_role() = any (array['admin'::text,'executive'::text,'auditor'::text])
        or (
          private.v67_has_permission('claims.read'::text)
          and c.tambon_id = private.v67_profile_tambon()
        )
        or c.member_id = private.v67_profile_member()
      )
  )
);
