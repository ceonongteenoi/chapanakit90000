
create unique index if not exists v67_member_beneficiaries_legacy_source_key_uidx
  on public.v67_member_beneficiaries (legacy_source_key)
  where legacy_source_key is not null;

create index if not exists v67_member_beneficiaries_member_id_idx
  on public.v67_member_beneficiaries (member_id);
