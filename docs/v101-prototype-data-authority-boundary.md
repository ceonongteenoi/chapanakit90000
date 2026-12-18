# V101.25 — Prototype Data Authority Boundary

## Status

Repository-only documentation and static regression tests. This change records source-authority limits; it does not change application behavior or financial data.

No Supabase schema/RLS/Auth/Edge Function changes, no business-data writes, no paid resources, no Vercel Preview, no Production deployment, and no merge.

## Evidence reviewed

### Historical HTML prototypes

Older HTML artifacts in the project Library contain hard-coded sample fund arrays (including F1–F5), sample tambon labels, opening balances, active flags, and benefit amounts. The values and tambon labels vary between prototype versions.

These artifacts are design/prototype material. They are not an authoritative fund register, signed resolution, current operating rule, or verified mapping to database `fund_id`.

### Receipt artwork and sample content

Receipt image artifacts in the Library contain example receipt layouts and example transaction/member rows. Their visual content may help discuss layout, but an image or mock-up is not a source ledger and does not prove:
- that a receipt number was actually issued;
- the authoritative receipt-number sequence or reset point;
- which database fund owns a receipt series;
- actual member identity, payment, collection amount, or accounting balance;
- whether separate fund receipts may be combined into one document.

Do not copy example names, member numbers, amounts, dates, receipt numbers, or totals into tests, production data, or reconciliation records.

## Authority rules

1. Use approved, current fund registers and authorized governing documents to establish fund identity and operating rules.
2. Use actual issued receipt books/receipts plus the approved accounting procedure to establish numbering-series ownership and sequence.
3. Use approved original application editions to establish form wording and edition-specific eligibility/window text.
4. Treat HTML prototypes, screenshots, generated previews, sample rows, and design mock-ups as non-authoritative unless independently verified against an approved source.
5. Never infer a database `fund_id` from a prototype label such as F1–F5, a tambon name, member-number prefix, receipt artwork, or a sample amount.
6. Preserve existing financial history. Any future numbering change applies only to a newly authorized series; never renumber or rewrite historical receipts.

## Consequences for current implementation

- The verified application-form evidence for the special-case edition 3/2569 remains limited to the named `กลุ่มฌาปนกิจ 90,000 บาท 4 ตำบล`; it does not supply a database key.
- The full application-type-to-fund mapping remains incomplete.
- Receipt numbering remains unresolved until actual receipt-series specimens and the approved accounting procedure identify whether series are per group, per fund, or otherwise partitioned.
- The welfare fund remains collection-only for application purposes; do not create an application target from prototype data.
- Application and financial write paths remain disabled until their respective source, authorization, privacy, idempotency, and atomicity gates are approved.

## Required evidence to close the gaps

- Current signed/approved fund register with stable fund identifiers and effective dates.
- Current rules/resolutions identifying each fund's coverage and responsible authority.
- Complete set of approved application forms with edition dates and owning fund.
- Actual issued receipt specimens for each relevant group/fund and the approved numbering procedure.
- Authorized reconciliation decisions for legacy rows whose fund or receipt-series ownership cannot be proven.

## Release gate

No production fund mapping, receipt allocator, or application write path may be enabled from prototype evidence alone.
