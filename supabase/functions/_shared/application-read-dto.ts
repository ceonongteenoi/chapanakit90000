/**
 * P2 application read DTO boundary.
 *
 * Pure allowlisted mapper. It is not an authorization boundary; the caller
 * must authorize and audit the read before returning this DTO.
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
  status: string;
  submittedAt: string | null;
  decidedAt: string | null;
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
    nationality: string | null;
    spouse: string | null;
    idCardExpiry: string | null;
    idCardLast4: string | null;
  };
  funds: string[];
  beneficiaries: Array<{
    fullName: string;
    relationship: string | null;
    address: string | null;
    age: string | null;
    idCardLast4: string | null;
    phone: string | null;
    pairApplicant: boolean;
  }>;
};

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const stringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").slice(0, 20)
    : [];

const last4 = (value: unknown): string | null => {
  const digits = text(value)?.replace(/\\D/g, "") ?? "";
  return digits.length >= 4 ? digits.slice(-4) : null;
};

export function toApplicationSummary(row: ApplicationRow): ApplicationSummaryDto {
  return {
    id: row.id,
    applicationNo: row.application_no,
    status: row.status,
    submittedAt: row.submitted_at,
    decidedAt: row.decided_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Only Admin or a same-tambon Registrar with applications.read may receive
 * this limited review DTO. Health answers, full ID cards, attachment blobs,
 * signatures, OCR payloads, arbitrary JSON and raw applicant_data are omitted.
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
  const moo = typeof data.moo === "number" ? String(data.moo) : text(data.moo);
  const beneficiaries = Array.isArray(data.beneficiaries)
    ? data.beneficiaries.slice(0, 10).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const b = item as Record<string, unknown>;
        const fullName = [text(b.prefix), text(b.name)].filter(Boolean).join(" ");
        if (!fullName) return [];
        return [{
          fullName,
          relationship: text(b.rel),
          address: text(b.addr),
          age: b.age === null || b.age === undefined ? null : String(b.age),
          idCardLast4: last4(b.idc),
          phone: text(b.phone),
          pairApplicant: b.pairApplicant === true,
        }];
      })
    : [];

  return {
    ...toApplicationSummary(row),
    applicant: {
      prefix: text(data.prefix),
      firstName: text(data.first),
      lastName: text(data.last),
      birthDate: text(data.dob),
      phone: text(data.phone),
      tambon: text(data.tambon),
      addressLine: [
        text(data.houseNo),
        moo ? `หมู่ ${moo}` : null,
        text(data.soi),
        text(data.road),
        text(data.addr),
        text(data.district),
        text(data.province),
      ].filter(Boolean).join(" ") || null,
      nationality: text(data.nationality),
      spouse: text(data.spouse),
      idCardExpiry: text(data.idExpiry),
      idCardLast4: last4(data.idc),
    },
    funds: stringArray(data.funds),
    beneficiaries,
  };
}
