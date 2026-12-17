/**
 * P2 application read DTO boundary.
 *
 * This module is deliberately not wired to the browser or an Edge Function yet.
 * It is a pure, fail-closed mapper for the next server endpoint implementation.
 * Database RLS remains the authoritative row-scope control.
 */
export type ApplicationActor = {
  role: string;
  permissions: readonly string[];
  tambonId: string | null;
};

export type ApplicationRow = {
  id: string;
  application_no: string | null;
  applicant_member_id: string | null;
  tambon_id: string | null;
  status: string;
  submitted_at: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
  updated_at: string;
  applicant_data?: Record<string, unknown> | null;
};

export type ApplicationSummaryDto = {
  id: string;
  applicationNo: string | null;
  applicantMemberId: string | null;
  tambonId: string | null;
  status: string;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ApplicationReviewDto = ApplicationSummaryDto & {
  applicant: {
    prefix: string | null;
    firstName: string | null;
    lastName: string | null;
    birthDate: string | null;
    phone: string | null;
    tambon: string | null;
    addressLine: string | null;
    idCardLast4: string | null;
  };
  funds: string[];
  healthFlags: string[];
  beneficiaries: Array<{
    fullName: string;
    relationship: string | null;
    phone: string | null;
  }>;
};

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const stringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").slice(0, 20)
    : [];

export function toApplicationSummary(row: ApplicationRow): ApplicationSummaryDto {
  return {
    id: row.id,
    applicationNo: row.application_no,
    applicantMemberId: row.applicant_member_id,
    tambonId: row.tambon_id,
    status: row.status,
    submittedAt: row.submitted_at,
    decidedAt: row.decided_at,
    decisionNote: row.decision_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Only Admin or a same-tambon Registrar with applications.read may receive
 * the limited review DTO. Executive/Auditor retain summary access only.
 * Full ID card, card images, document blobs, OCR payloads and raw applicant_data
 * are never returned by this DTO.
 */
export function toApplicationReview(
  row: ApplicationRow,
  actor: ApplicationActor,
): ApplicationReviewDto | null {
  const isAdmin = actor.role === "admin";
  const isScopedRegistrar =
    actor.role === "registrar" &&
    actor.permissions.includes("applications.read") &&
    !!actor.tambonId &&
    actor.tambonId === row.tambon_id;

  if (!isAdmin && !isScopedRegistrar) return null;

  const data = row.applicant_data ?? {};
  const rawId = text(data.idc)?.replace(/\D/g, "") ?? null;
  const beneficiaries = Array.isArray(data.beneficiaries)
    ? data.beneficiaries.slice(0, 10).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const b = item as Record<string, unknown>;
        const fullName = text(b.fullName) ?? text(b.name);
        if (!fullName) return [];
        return [{
          fullName,
          relationship: text(b.relationship),
          phone: text(b.phone),
        }];
      })
    : [];

  return {
    ...toApplicationSummary(row),
    applicant: {
      prefix: text(data.prefix),
      firstName: text(data.firstName) ?? text(data.fname),
      lastName: text(data.lastName) ?? text(data.lname),
      birthDate: text(data.birthDate) ?? text(data.dob),
      phone: text(data.phone),
      tambon: text(data.tambon),
      addressLine: text(data.addressLine) ?? text(data.address),
      idCardLast4: rawId && rawId.length >= 4 ? rawId.slice(-4) : null,
    },
    funds: stringArray(data.funds),
    healthFlags: data.health && typeof data.health === "object"
      ? Object.keys(data.health as Record<string, unknown>)
          .filter((key) => (data.health as Record<string, unknown>)[key] === true)
          .slice(0, 20)
      : [],
    beneficiaries,
  };
}
