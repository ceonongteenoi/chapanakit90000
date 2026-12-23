# V103.54 — OpenUI-inspired Admin Workspace prototype

**Status:** standalone, static UI prototype on a parallel design branch. It is not connected to Supabase or production data.

## Design direction
- Use OpenUI as a reference source for contemporary layout patterns; no OpenUI assets, source code, or MCP connection are assumed.
- Calm light workspace, restrained indigo accent, clear typography, compact information density, responsive navigation, cards, chart and operational queue.
- Keep the visual language appropriate for a community administration and financial-record system: legible, low-noise, high-contrast, and not overly animated.
- Responsive desktop sidebar collapses to a mobile drawer. Reduced-motion preference is respected.

## Prototype file
- `rebuild/ui-shell-v10354.html`
- Standalone HTML/CSS/JS. Navigation and sample-table search/filter reset are interactive.
- Every number, person, transaction and chart value is synthetic and visibly labelled as demo data.
- Admin Intelligence Center deliberately displays unavailable metrics as em dashes; it does not invent operational intelligence.
- Welfare fund is labelled separately from the funeral-assistance fund and does not imply an application workflow.

## Integration boundary
- No Supabase client, endpoint, project reference, credentials, Auth, Storage, SQL, RLS, or real records are included.
- This is a visual/interaction prototype only. Navigation is not authorization.
- Do not merge, deploy, or point this prototype at Production without separate owner approval.
- Before integrating into the real app, map each screen to the current source inventory, role capability, fund/tambon scope, and explicit loading/empty/restricted/failed states.

## Acceptance checklist
- [x] Standalone preview file created.
- [x] Desktop and mobile responsive shell.
- [x] Sample-data warning displayed persistently.
- [x] Admin Intelligence Center avoids fake real-data metrics.
- [x] Welfare collection-only distinction preserved.
- [ ] Compare layout with actual operator workflows and approved source forms.
- [ ] Replace prototype fixtures with authorized repository data only after integration and tests.
- [ ] Run accessibility and mobile acceptance tests.
- [ ] Owner review before merge or preview deployment.
