
    create index if not exists v67_member_portal_credentials_created_by_idx
      on public.v67_member_portal_credentials (created_by);

    create index if not exists v67_member_portal_events_actor_id_idx
      on public.v67_member_portal_events (actor_id);
  