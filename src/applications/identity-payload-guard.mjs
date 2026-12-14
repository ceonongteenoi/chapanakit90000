const PUBLIC_FIELDS = new Set([
  "prefix", "first", "last", "dob", "phone", "tambon", "moo", "addr",
  "agent", "funds", "health", "couple", "consent", "notes",
  "beneficiaries", "fee", "applicationType", "formVersion",
]);

const BENEFICIARY_PUBLIC_FIELDS = new Set([
  "name", "rel", "phone", "age", "prefix", "notes",
]);

function normalizeId(value, label) {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new TypeError(label + " must be a string.");
  const normalized = value.replace(/[\\s-]/g, "");
  if (!/^\\d{13}$/.test(normalized)) throw new TypeError(label + " must be 13 digits.");
  return normalized;
}

function copyAllowed(source, allowlist) {
  const result = {};
  for (const key of Object.keys(source)) {
    if (allowlist.has(key)) result[key] = source[key];
  }
  return result;
}

/**
 * Split national identifiers away from the general application JSON.
 * This function does not encrypt or persist identifiers; a trusted repository
 * must encrypt and store privateIdentityPayload before the application insert.
 */
export function separateApplicationIdentity(applicantData) {
  if (!applicantData || typeof applicantData !== "object" || Array.isArray(applicantData)) {
    throw new TypeError("Applicant data must be a plain object.");
  }

  const applicantId = normalizeId(
    applicantData.idc ?? applicantData.idCard ?? applicantData.nationalId,
    "Applicant national ID",
  );

  const publicData = copyAllowed(applicantData, PUBLIC_FIELDS);
  const privateIdentityPayload = { applicantId, beneficiaries: [] };

  if (applicantData.beneficiaries != null && !Array.isArray(applicantData.beneficiaries)) {
    throw new TypeError("Beneficiaries must be an array.");
  }

  publicData.beneficiaries = (applicantData.beneficiaries ?? []).map((beneficiary, index) => {
    if (!beneficiary || typeof beneficiary !== "object" || Array.isArray(beneficiary)) {
      throw new TypeError("Beneficiary entry must be an object.");
    }
    const id = normalizeId(
      beneficiary.idc ?? beneficiary.beneIdc ?? beneficiary.idCard,
      "Beneficiary " + (index + 1) + " national ID",
    );
    privateIdentityPayload.beneficiaries.push({ index, nationalId: id });
    return copyAllowed(beneficiary, BENEFICIARY_PUBLIC_FIELDS);
  });

  // Defence in depth: the public object must not contain common identity keys.
  const forbidden = new Set(["idc", "idcard", "nationalid", "beneidc", "id_card"]);
  const inspect = (value) => {
    if (!value || typeof value !== "object") return;
    for (const [key, nested] of Object.entries(value)) {
      if (forbidden.has(key.toLowerCase().replace(/[-_]/g, ""))) {
        throw new TypeError("A restricted identity field reached the public payload.");
      }
      inspect(nested);
    }
  };
  inspect(publicData);

  return { publicApplicantData: publicData, privateIdentityPayload };
}
