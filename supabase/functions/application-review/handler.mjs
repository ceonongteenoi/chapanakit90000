const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const MAX_TEXT = 500;
const TOP_KEYS = new Set(["id","applicationNo","status","submittedAt","decidedAt","createdAt","updatedAt","applicant","funds","beneficiaries"]);
const APPLICANT_KEYS = new Set(["prefix","firstName","lastName","birthDate","phone","tambon","addressLine","nationality","spouse","idCardExpiry","idCardLast4"]);
const BENEFICIARY_KEYS = new Set(["fullName","relationship","address","age","idCardLast4","phone","pairApplicant"]);

function json(status, body, headers) {
  return new Response(JSON.stringify(body), { status, headers });
}
function parseOrigins(raw) {
  if (!String(raw || "").trim()) return null;
  const values = String(raw).split(",").map(v => v.trim());
  if (values.some(v => !v)) return null;
  const origins = new Set();
  for (const value of values) {
    try {
      const u = new URL(value);
      const local = u.protocol === "http:" && ["localhost","127.0.0.1","[::1]"].includes(u.hostname);
      if (u.origin !== value || (u.protocol !== "https:" && !local) || u.username || u.password) return null;
      origins.add(u.origin);
    } catch { return null; }
  }
  return origins.size ? origins : null;
}
async function readBodyWithinLimit(req) {
  const declared = Number(req.headers.get("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return { tooLarge: true };
  if (!req.body) return { text: "" };
  const reader = req.body.getReader(), chunks = [];
  let total = 0;
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      try { await reader.cancel(); } catch {}
      return { tooLarge: true };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset=0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.length; }
  try { return {text:new TextDecoder("utf-8",{fatal:true}).decode(bytes)}; }
  catch { return {invalidEncoding:true}; }
}
function isNullableText(value) {
  return value === null || (typeof value === "string" && value.length <= MAX_TEXT);
}
function normalizeReview(data, requestedId) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.status !== "allowed" ||
      !data.dto || typeof data.dto !== "object" || Array.isArray(data.dto)) return null;
  const d=data.dto;
  if (Object.keys(d).some(k=>!TOP_KEYS.has(k)) || d.id !== requestedId ||
      typeof d.status !== "string" || d.status.length > 40 ||
      !isNullableText(d.applicationNo) || !isNullableText(d.submittedAt) ||
      !isNullableText(d.decidedAt) || !isNullableText(d.createdAt) || !isNullableText(d.updatedAt) ||
      !d.applicant || typeof d.applicant !== "object" || Array.isArray(d.applicant) ||
      Object.keys(d.applicant).some(k=>!APPLICANT_KEYS.has(k)) ||
      Object.keys(d.applicant).length !== APPLICANT_KEYS.size ||
      !Array.isArray(d.funds) || d.funds.length > 20 ||
      d.funds.some(v=>typeof v!=="string" || v.length>100) ||
      !Array.isArray(d.beneficiaries) || d.beneficiaries.length>10) return null;

  for (const key of APPLICANT_KEYS) {
    const value=d.applicant[key];
    if (!isNullableText(value)) return null;
  }
  if (typeof d.applicant.idCardLast4==="string" && !/^\\d{4}$/.test(d.applicant.idCardLast4)) return null;

  const beneficiaries=[];
  for (const b of d.beneficiaries) {
    if (!b || typeof b!=="object" || Array.isArray(b) ||
        Object.keys(b).some(k=>!BENEFICIARY_KEYS.has(k)) ||
        Object.keys(b).length!==BENEFICIARY_KEYS.size ||
        [...BENEFICIARY_KEYS].filter(k=>k!=="pairApplicant").some(k=>!isNullableText(b[k])) ||
        typeof b.pairApplicant!=="boolean" ||
        (typeof b.idCardLast4==="string" && !/^\\d{4}$/.test(b.idCardLast4))) return null;
    beneficiaries.push({
      fullName:b.fullName, relationship:b.relationship, address:b.address, age:b.age,
      idCardLast4:b.idCardLast4, phone:b.phone, pairApplicant:b.pairApplicant,
    });
  }
  return {application:{
    id:d.id, applicationNo:d.applicationNo, status:d.status,
    submittedAt:d.submittedAt, decidedAt:d.decidedAt, createdAt:d.createdAt, updatedAt:d.updatedAt,
    applicant:Object.fromEntries([...APPLICANT_KEYS].map(k=>[k,d.applicant[k]])),
    funds:[...d.funds], beneficiaries,
  }};
}

/** Candidate only: V103.88 is still a disposable PostgreSQL fixture, not a live RPC. */
export function createApplicationReviewHandler({createClient,env}) {
  if (typeof createClient!=="function" || typeof env!=="function") throw new Error("Dependencies are required");
  return async function handle(req) {
    const origin=req.headers.get("Origin")||"";
    const origins=parseOrigins(env("APPLICATION_REVIEW_ALLOWED_ORIGINS"));
    const headers={
      "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store, max-age=0",
      "Pragma":"no-cache","Vary":"Origin",
      ...(origin && origins?.has(origin)?{
        "Access-Control-Allow-Origin":origin,
        "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods":"POST, OPTIONS",
      }:{}),
    };
    if (!origins) return json(503,{error:"Application review service is not configured"},headers);
    if (origin && !origins.has(origin)) return json(403,{error:"Origin is not approved"},headers);
    if (req.method==="OPTIONS") return new Response(null,{status:204,headers});
    if (req.method!=="POST") return json(405,{error:"Method not allowed"},headers);
    try {
      const token=(req.headers.get("Authorization")||"").match(/^Bearer\\s+(\\S+)$/i)?.[1]||"";
      if (!token) return json(401,{error:"Authentication required"},headers);
      if ((req.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase()!=="application/json")
        return json(415,{error:"Content-Type must be application/json"},headers);
      const bounded=await readBodyWithinLimit(req);
      if (bounded.tooLarge) return json(413,{error:"Request is too large"},headers);
      if (bounded.invalidEncoding) return json(400,{error:"Invalid request encoding"},headers);
      let body;
      try { body=JSON.parse(bounded.text); } catch { return json(400,{error:"Invalid JSON"},headers); }
      if (!body || typeof body!=="object" || Array.isArray(body) ||
          Object.keys(body).some(k=>!["application_id","request_id"].includes(k)) ||
          !UUID_RE.test(body.application_id||"") || !UUID_RE.test(body.request_id||""))
        return json(400,{error:"Invalid application review request"},headers);

      const url=env("SUPABASE_URL")||"";
      const key=env("SUPABASE_ANON_KEY")||env("SUPABASE_PUBLISHABLE_KEY")||"";
      if (!url || !key) return json(503,{error:"Application review service is not configured"},headers);
      // Public key plus caller JWT only. Never use a service-role key.
      const db=createClient(url,key,{
        global:{headers:{Authorization:"Bearer "+token}},
        auth:{persistSession:false,autoRefreshToken:false},
      });
      const {data:authData,error:authError}=await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return json(401,{error:"Session is invalid or expired"},headers);
      const {data,error}=await db.rpc("v10388_read_application_review_dto",{
        p_application_id:body.application_id,p_request_id:body.request_id,
      });
      if (error || !data || data.status!=="allowed")
        return json(data?.status==="not_found"?404:403,{error:"Application review access was denied"},headers);
      const normalized=normalizeReview(data,body.application_id);
      if (!normalized) return json(502,{error:"Application review response was invalid"},headers);
      return json(200,normalized,headers);
    } catch { return json(500,{error:"Application review request could not be completed"},headers); }
  };
}
