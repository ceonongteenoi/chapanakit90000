# V98 Application Redesign Preview

- Base: `v97-mixed-design-preview`
- Branch: `v98-application-redesign-preview`
- Scope: application-intake layout and visual presentation only.
- Preserves existing `data-w` keys, beneficiary keys, draft/edit/submit handlers, document controls, OCR/camera paths, selected-fund behavior, fee fields, consent checks, and signature data URL.
- Reorders the existing input controls into application date, applicant identity, address/contact, and supplementary details groups.
- Reorganizes the intake workspace into a primary form column and supporting evidence/signature column.
- Typed form values and signature strokes use blue ink; print overlays remain blue.
- Responsive mobile layout, reduced-motion support, and print-safe styling included.
- No Supabase, Neon, Auth, RLS, schema, production records, or environment variables changed.

## Important source-document limitation

The Library currently contains the two-page PDF `69.02ใบสมัครสวัสดิการ15-60.pdf`, which is explicitly titled **ฉบับที่ 2/2569 (รอบพิเศษ)**. It is not the requested ฉบับที่ 3/2569. Prior project work already established the intended data-entry order and fields, so V98 implements that improved entry workflow; however, the official two-page print background and legal/benefit clauses are not represented as verified ฉบับ 3/2569. The exact 3/2569 source must be checked before changing the official printed form or eligibility/benefit wording.

## Verification

Automated static tests verify stylesheet order, preservation of current form keys, blue ink, responsive styles, reduced-motion, and print rules. Browser-rendered desktop/mobile verification was completed in V98.6 using mocked authentication and synthetic demo-card data; a real form submission remains untested.


## V98.5 accessibility and preservation pass

- Keeps any existing field node that is not part of the four named groups in a dedicated “ข้อมูลเพิ่มเติม” group instead of dropping it.
- Associates visible labels with their inputs and adds accessible required-field metadata for the existing mandatory fields.
- Adds appropriate mobile keyboard hints and autocomplete tokens for common identity/contact fields.
- Exposes the active wizard step and the main/supporting form regions to assistive technology.
- Adds keyboard-visible focus and invalid-field styling only; does not change validation rules, stored values, fee calculations, approval logic, or submission handlers.


## V98.6 browser verification and accessibility correction

- Browser-tested the Preview at 1440px desktop and 390px mobile widths using a synthetic staff identity and intercepted/mock Supabase Auth/profile responses; no real Supabase requests or business-data writes were made.
- Reached the application intake wizard's review/submit step using its built-in synthetic demo-card path.
- Verified 5 field groups, 21 form controls, required-field metadata on the 5 existing required fields, blue input text, and no horizontal overflow at either viewport.
- Found that the calculated, read-only age field (wizAge) was not included in the data-w label-association pass. V98.6 associates labels for existing non-data-w controls as well, without changing age calculation or stored data.
- The Preview still returns a 404 for the optional /config.js script. The application continues to render using its built-in fallback configuration; all Supabase traffic in the browser test was intercepted and mocked. No live account login or real form submission was performed.
- Full production-backed end-to-end verification remains blocked pending a dedicated test backend/account isolated from Production.


## V98.7 isolated Preview demo access

- Adds a demo-only entry button on the V98 branch Preview hostname; the guard is absent on Production and other branch hosts.
- The demo session is local-only, uses a synthetic administrator identity, disables the Supabase URL/key/session in that Preview origin, and does not call Auth, REST, Edge Functions, or business-data APIs.
- The login forms for real staff/member accounts are hidden on the V98 branch Preview host to prevent accidental use of Production credentials.
- The demo can be entered again after refresh within the same browser tab; logout clears the demo-session flag.
- This is for visual/form-flow review only. Do not enter real identity details or treat local preview records as authoritative.

- Host gating uses the dedicated V98 branch deployment alias prefix and project suffix; the production hostname does not match the gate.

- Adds a persistent in-app V98 DEMO banner while the synthetic session is active, so staff can distinguish the local-only preview from a real operating session.
