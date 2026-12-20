# Original Form Field Inventory — Pending Source Verification

**Status:** intentionally incomplete. This document prevents the rebuild from inventing or silently changing the established application form.

## 1. Source material required

The exact original application form must be inspected before any field-level implementation. The previous project discussion identified the original four-tambon funeral-assistance application and a preferred V98 visual arrangement, but the actual source document/image is not attached to this branch specification.

Required source set:
- Current approved application form for the four-tambon funeral-assistance fund.
- Any separate application form by fund or member category, if applicable.
- Current membership register only for understanding identifiers and existing terminology; do not copy real personal records into this branch.
- Approved supporting-document checklist and eligibility rules, if maintained separately.

## 2. Field inventory template

For every field, record:

| Attribute | What must be captured |
|---|---|
| Source heading | Exact Thai heading as printed |
| Field label | Exact printed wording |
| Field type | Text, date, selection, checkbox, signature, attachment, calculated |
| Required | Required / optional / conditional |
| Validation | Format, length, allowed values, date rule |
| Conditional rule | When the field appears or becomes required |
| Data sensitivity | Public / internal / personal / highly sensitive |
| Storage domain | Member, application, beneficiary, document, or other |
| Display rule | List summary, detail only, restricted |
| Source location | Page/section and form version |
| Approval | Confirmed by business owner / pending |

## 3. Current prototype fields

The current Sandbox modal uses only clearly marked placeholder fields:
- Synthetic member code
- Synthetic display name
- Tambon selector
- Synthetic applicant code
- Fund selector
- Tambon selector for application

These fields are not asserted to be the original paper form's complete or correct field list. They exist only to demonstrate validation and navigation.

## 4. Rules that are already known

- Preserve original application headings and field semantics.
- The V98 arrangement is a visual reference only; it does not authorize replacing the original form content.
- Same-fund duplicate applications are blocked.
- Cross-fund duplicate matches warn but do not automatically block.
- Welfare fund is collection-only until a separately approved application policy exists.
- Do not put actual national ID numbers, names, addresses, birth dates, phone numbers, signatures, or beneficiary details into fixtures.

## 5. Acceptance gate for form implementation

Do not finalize the digital application form until:
1. The source form is available and reviewed page by page.
2. Every printed heading and field is inventoried verbatim.
3. Conditional and required fields are confirmed.
4. Beneficiary and signature sections are mapped.
5. The business owner confirms the digital form preserves the original meaning.
6. A test set with synthetic values covers every field and validation rule.

If source files are unavailable, leave the field inventory pending rather than guessing.
