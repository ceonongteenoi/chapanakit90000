'use strict';

const ALLOWED_ROLES = new Set(['admin', 'executive', 'treasurer']);
const FINANCE_WRITE_ROLES = new Set(['admin', 'treasurer']);
const RECEIPT_READ_ROLES = new Set(['admin', 'executive', 'treasurer', 'auditor', 'collector', 'registrar']);
const PAYMENT_TYPES = new Set(['entry', 'annual_due', 'levy', 'other']);
const PAYMENT_METHODS = new Set(['cash', 'transfer', 'cheque', 'other']);
const MAX_DESCRIPTION_LENGTH = 200;
const MAX_BODY_BYTES = 16384;
const MAX_RECEIPT_LINES = 40;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function send(res, status, payload) {
  return res.status(status).json(payload);
}

function isDevelopmentNeonEnvironment(env) {
  if (env.V70_NEON_ENV !== 'development') return false;
  if (env.VERCEL_ENV && env.VERCEL_ENV !== 'preview') return false;
  try {
    const parsed = new URL(env.NEON_DATABASE_URL || '');
    return ['postgres:', 'postgresql:'].includes(parsed.protocol) && parsed.hostname.endsWith('.neon.tech');
  } catch {
    return false;
  }
}

async function authenticate(req, env, fetchImpl) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return { ok: false, status: 401, error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' };
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, status: 503, error: 'ระบบยืนยันตัวตนยังตั้งค่าไม่ครบ' };
  }

  let authResponse;
  try {
    authResponse = await fetchImpl(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${match[1]}`,
      },
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return { ok: false, status: 503, error: 'ไม่สามารถตรวจสอบสถานะการเข้าสู่ระบบได้' };
  }
  if (!authResponse.ok) return { ok: false, status: 401, error: 'เซสชันหมดอายุหรือไม่ถูกต้อง' };

  let user;
  try {
    user = await authResponse.json();
  } catch {
    return { ok: false, status: 401, error: 'ไม่สามารถยืนยันตัวตนได้' };
  }
  if (!user?.id) return { ok: false, status: 401, error: 'ไม่พบผู้ใช้ที่ยืนยันตัวตนแล้ว' };
  return { ok: true, userId: user.id };
}

function parseRequestBody(req) {
  if (typeof req.body === 'string') {
    try {
      return { ok: true, body: JSON.parse(req.body || '{}') };
    } catch {
      return { ok: false };
    }
  }
  return { ok: true, body: req.body || {} };
}

function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function bangkokDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type) => parts.find((x) => x.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function validateReceipt(body) {
  const payerName = typeof body.payer_name === 'string' ? body.payer_name.trim() : '';
  const paymentMethod = body.payment_method;
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  const key = body.idempotency_key;
  if (!payerName || payerName.length > 160 || /[\u0000-\u001f\u007f]/.test(payerName)) {
    return { ok: false, error: 'กรุณาระบุชื่อผู้ชำระเงินไม่เกิน 160 ตัวอักษร' };
  }
  if (!PAYMENT_METHODS.has(paymentMethod)) return { ok: false, error: 'วิธีชำระเงินไม่ถูกต้อง' };
  if (note.length > 500 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(note)) {
    return { ok: false, error: 'หมายเหตุต้องไม่เกิน 500 ตัวอักษร' };
  }
  if (typeof key !== 'string' || !UUID_RE.test(key)) {
    return { ok: false, error: 'ไม่พบรหัสคำขอสำหรับป้องกันการออกใบเสร็จซ้ำ' };
  }
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > MAX_RECEIPT_LINES) {
    return { ok: false, error: `ใบเสร็จต้องมีรายการ 1-${MAX_RECEIPT_LINES} รายการ` };
  }

  const seen = new Set();
  const items = [];
  for (const raw of body.items) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        typeof raw.member_id !== 'string' || !UUID_RE.test(raw.member_id)) {
      return { ok: false, error: 'รหัสสมาชิกในรายการไม่ถูกต้อง' };
    }
    const fundId = raw.fund_id == null || raw.fund_id === '' ? null : raw.fund_id;
    if (fundId !== null && (typeof fundId !== 'string' || !UUID_RE.test(fundId))) {
      return { ok: false, error: 'รหัสกองทุนในรายการไม่ถูกต้อง' };
    }
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000 ||
        !/^\d+(\.\d{1,2})?$/.test(String(raw.amount))) {
      return { ok: false, error: 'จำนวนเงินต้องมากกว่า 0 และมีทศนิยมไม่เกิน 2 ตำแหน่ง' };
    }
    const paymentType = raw.payment_type || 'annual_due';
    if (!PAYMENT_TYPES.has(paymentType)) return { ok: false, error: 'ประเภทรายการชำระไม่ถูกต้อง' };
    const period = typeof raw.payment_period === 'string' ? raw.payment_period.trim() : '';
    const description = typeof raw.description === 'string' ? raw.description.trim() : 'เงินบำรุง/เงินสงเคราะห์';
    if (period.length > 40 || description.length < 1 || description.length > 160 ||
        /[\u0000-\u001f\u007f]/.test(description)) {
      return { ok: false, error: 'รายละเอียดหรือรอบชำระไม่ถูกต้อง' };
    }
    const uniqueKey = [raw.member_id, fundId || '', paymentType, period].join('|');
    if (seen.has(uniqueKey)) return { ok: false, error: 'มีรายการสมาชิก/กองทุน/งวดซ้ำกันในใบเสร็จ' };
    seen.add(uniqueKey);
    items.push({
      memberId: raw.member_id,
      fundId,
      amount: amount.toFixed(2),
      paymentType,
      period: period || null,
      description,
    });
  }
  return { ok: true, payerName, paymentMethod, note: note || null, idempotencyKey: key, items };
}

async function authorizeMemberFundScope(sql, userId, role, items) {
  // System administrators are the only role with global scope in the preview API.
  if (role === 'admin') return { ok: true };
  if (!userId || !Array.isArray(items) || items.length === 0) return { ok: false };
  for (const item of items) {
    if (!item?.member_id) return { ok: false };
    const scopeRows = await sql`
      SELECT 1
      FROM public.v67_members m
      INNER JOIN public.v70_dev_user_tambon_scopes us
        ON us.tambon_id = m.tambon_id
       AND us.user_id = ${userId}
      WHERE m.id = ${item.member_id}
        AND m.tambon_id IS NOT NULL
        AND (
          ${item.fund_id || null}::uuid IS NULL
          OR EXISTS (
            SELECT 1
            FROM public.v70_dev_user_fund_scopes fs
            INNER JOIN public.v67_funds f ON f.id = fs.fund_id
            WHERE fs.user_id = ${userId}
              AND fs.fund_id = ${item.fund_id || null}
              AND (f.tambon_id IS NULL OR f.tambon_id = m.tambon_id)
          )
        )
      LIMIT 1
    `;
    if (!scopeRows?.length) return { ok: false };
  }
  return { ok: true };
}

async function findExistingReceipt(sql, key) {
  const rows = await sql`
    SELECT id, receipt_no, status, received_at
    FROM public.v70_receipt_batches
    WHERE idempotency_key = ${key}
    LIMIT 1
  `;
  return rows?.[0] || null;
}

async function getReceipt(sql, userId, role, body) {
  if (!RECEIPT_READ_ROLES.has(role)) return { status: 403, body: { ok: false, error: 'บทบาทนี้ไม่มีสิทธิ์ดูใบเสร็จ' } };
  const batchId = body.receipt_batch_id;
  if (typeof batchId !== 'string' || !UUID_RE.test(batchId)) {
    return { status: 400, body: { ok: false, error: 'รหัสใบเสร็จไม่ถูกต้อง' } };
  }
  const batches = await sql`
    SELECT id, receipt_no, received_at, payer_name, payment_method, note, status, void_reason
    FROM public.v70_receipt_batches WHERE id = ${batchId} LIMIT 1
  `;
  const batch = batches?.[0];
  if (!batch) return { status: 404, body: { ok: false, error: 'ไม่พบใบเสร็จในฐานข้อมูลทดสอบ' } };
  const rows = await sql`
    SELECT member_id, member_name_snapshot AS member_name, member_code_snapshot AS member_code,
           fund_id, fund_name_snapshot AS fund_name, description, amount
    FROM public.v70_receipt_items
    WHERE batch_id = ${batchId}
    ORDER BY created_at, id
  `;
  const scope = await authorizeMemberFundScope(sql, userId, role, rows || []);
  if (!scope.ok) return { status: 403, body: { ok: false, error: 'ไม่มีสิทธิ์เข้าถึงใบเสร็จในตำบลหรือกองทุนนี้' } };
  const items = (rows || []).map((item) => ({
    member_id: item.member_id, member_name: item.member_name || '',
    member_code: item.member_code || '', fund_id: item.fund_id,
    fund_name: item.fund_name || item.description, description: item.description,
    quantity: 1, quantity_label: '1 ส่วน',
    amount: Number(item.amount), unit_price: Number(item.amount),
  }));
  const memberCodes = [...new Set(items.map((item) => item.member_code).filter(Boolean))];
  const memberIds = new Set(items.map((item) => item.member_id));
  const fundIds = new Set(items.map((item) => item.fund_id).filter(Boolean));
  return {
    status: 200,
    body: {
      ok: true,
      environment: 'neon-development',
      receipt: {
        ...batch, line_count: items.length,
        total_amount: Number(items.reduce((sum, item) => sum + item.amount, 0).toFixed(2)),
        member_count: memberIds.size, fund_count: fundIds.size,
        member_codes: memberCodes,
        member_code: memberCodes.length === 1 ? memberCodes[0] : '',
        items,
      },
    },
  };
}

async function issueReceipt(sql, userId, body, role = 'treasurer') {
  const valid = validateReceipt(body);
  if (!valid.ok) return { status: 400, body: { ok: false, error: valid.error } };

  const existing = await findExistingReceipt(sql, valid.idempotencyKey);
  if (existing) {
    const details = await getReceipt(sql, userId, role, { receipt_batch_id: existing.id });
    return { status: details.status, body: { ...details.body, duplicate_request: true } };
  }

  const scope = await authorizeMemberFundScope(sql, userId, role, valid.items.map((item) => ({ member_id: item.memberId, fund_id: item.fundId })));
  if (!scope.ok) return { status: 403, body: { ok: false, error: 'ไม่มีสิทธิ์บันทึกรายการของสมาชิกหรือตำบล/กองทุนนี้' } };

  // Read only the member/fund labels needed on the printed receipt; never read national-ID data.
  const memberSnapshots = new Map();
  const fundSnapshots = new Map();
  for (const item of valid.items) {
    if (!memberSnapshots.has(item.memberId)) {
      const members = await sql`
        SELECT id, coalesce(nullif(full_name, ''), concat_ws(' ', first_name, last_name)) AS full_name,
               member_code
        FROM public.v67_members
        WHERE id = ${item.memberId} AND member_status = 'active'
        LIMIT 1
      `;
      if (!members?.length) return { status: 400, body: { ok: false, error: 'ไม่พบสมาชิกที่ใช้งานอยู่ในฐานข้อมูลทดสอบ' } };
      memberSnapshots.set(item.memberId, members[0]);
    }
    if (item.fundId) {
      if (!fundSnapshots.has(item.fundId)) {
        const funds = await sql`
          SELECT id, name FROM public.v67_funds
          WHERE id = ${item.fundId} AND is_active = true
          LIMIT 1
        `;
        if (!funds?.length) return { status: 400, body: { ok: false, error: 'ไม่พบกองทุนที่เปิดใช้งานในฐานข้อมูลทดสอบ' } };
        fundSnapshots.set(item.fundId, funds[0]);
      }
      const memberships = await sql`
        SELECT member_id FROM public.v67_member_funds
        WHERE member_id = ${item.memberId} AND fund_id = ${item.fundId} AND status = 'active'
        LIMIT 1
      `;
      if (!memberships?.length) return { status: 400, body: { ok: false, error: 'สมาชิกไม่ได้สังกัดกองทุนที่เลือก' } };
    }
  }
  const printableItems = valid.items.map((item) => ({
    member_id: item.memberId,
    member_name: memberSnapshots.get(item.memberId)?.full_name || '',
    member_code: memberSnapshots.get(item.memberId)?.member_code || '',
    fund_id: item.fundId,
    fund_name: item.fundId ? (fundSnapshots.get(item.fundId)?.name || '') : 'ไม่ระบุกองทุน',
    description: item.description,
    quantity: 1,
    quantity_label: '1 ส่วน',
    unit_price: Number(item.amount),
    amount: Number(item.amount),
  }));

  const { randomUUID } = require('node:crypto');
  const date = bangkokDate();
  const receiptSeqRows = await sql`SELECT nextval('public.v70_receipt_no_seq')::bigint AS seq`;
  const journalSeqRows = await sql`SELECT nextval('public.v70_journal_no_seq')::bigint AS seq`;
  const receiptNo = `RC-${date.replaceAll('-', '')}-${String(receiptSeqRows?.[0]?.seq || 1).padStart(5, '0')}`;
  const journalNo = `JV-${date.replaceAll('-', '')}-${String(journalSeqRows?.[0]?.seq || 2).padStart(5, '0')}`;
  const batchId = randomUUID();
  const journalId = randomUUID();
  const total = valid.items.reduce((sum, item) => sum + Number(item.amount), 0);
  const fundTotals = new Map();
  for (const item of valid.items) {
    const key = item.fundId || '';
    fundTotals.set(key, (fundTotals.get(key) || 0) + Number(item.amount));
  }

  const queries = [
    sql`
      INSERT INTO public.v70_receipt_batches
        (id, receipt_no, payer_name, received_by, payment_method, note, status, created_by, idempotency_key)
      VALUES
        (${batchId}, ${receiptNo}, ${valid.payerName}, ${userId}, ${valid.paymentMethod},
         ${valid.note}, 'draft', ${userId}, ${valid.idempotencyKey})
    `,
  ];

  valid.items.forEach((item, index) => {
    const paymentId = randomUUID();
    const lineReceiptNo = `${receiptNo}-${String(index + 1).padStart(3, '0')}`;
    queries.push(sql`
      INSERT INTO public.v67_payments
        (id, receipt_no, member_id, fund_id, payment_type, payment_period, amount,
         payment_method, payment_status, paid_at, collector_id, notes)
      VALUES
        (${paymentId}, ${lineReceiptNo}, ${item.memberId}, ${item.fundId},
         ${item.paymentType}, ${item.period}, ${item.amount}::numeric,
         ${valid.paymentMethod}, 'paid', now(), ${userId}, ${'Batch ' + receiptNo})
    `);
    queries.push(sql`
      INSERT INTO public.v70_receipt_items
        (batch_id, member_id, fund_id, payment_id, description, amount,
         member_name_snapshot, member_code_snapshot, fund_name_snapshot)
      VALUES
        (${batchId}, ${item.memberId}, ${item.fundId}, ${paymentId},
         ${item.description}, ${item.amount}::numeric,
         ${memberSnapshots.get(item.memberId)?.full_name || ''},
         ${memberSnapshots.get(item.memberId)?.member_code || ''},
         ${item.fundId ? (fundSnapshots.get(item.fundId)?.name || '') : 'ไม่ระบุกองทุน'})
    `);
  });

  queries.push(sql`UPDATE public.v70_receipt_batches SET status = 'issued' WHERE id = ${batchId}`);
  queries.push(sql`
    INSERT INTO public.v70_journal_entries
      (id, journal_no, entry_date, description, source_type, source_id, status, created_by)
    VALUES
      (${journalId}, ${journalNo}, ${date}, ${'รับเงินตามใบเสร็จ ' + receiptNo},
       'receipt_batch', ${batchId}, 'draft', ${userId})
  `);
  queries.push(sql`
    INSERT INTO public.v70_journal_lines
      (entry_id, account_code, account_name, debit, credit)
    VALUES
      (${journalId}, '101', 'เงินสด/เงินฝาก', ${total.toFixed(2)}::numeric, 0)
  `);
  for (const [fundId, amount] of fundTotals.entries()) {
    queries.push(sql`
      INSERT INTO public.v70_journal_lines
        (entry_id, fund_id, account_code, account_name, debit, credit)
      VALUES
        (${journalId}, ${fundId || null}, '401', 'รายรับเงินสงเคราะห์', 0, ${amount.toFixed(2)}::numeric)
    `);
  }
  queries.push(sql`UPDATE public.v70_journal_entries SET status = 'posted', posted_by = ${userId}, posted_at = now() WHERE id = ${journalId}`);
  queries.push(sql`
    INSERT INTO public.v70_audit_events
      (actor_user_id, actor_role, table_name, record_id, action, after_data)
    VALUES
      (${userId}, ${body.__actor_role || null}, 'v70_receipt_batches', ${batchId}, 'INSERT',
       ${JSON.stringify({ receipt_no: receiptNo, line_count: valid.items.length, total_amount: total })}::jsonb)
  `);

  try {
    await sql.transaction(queries);
  } catch (error) {
    // If two retries race with the same idempotency key, return the first committed receipt.
    const retryExisting = await findExistingReceipt(sql, valid.idempotencyKey).catch(() => null);
    if (retryExisting) return { status: 200, body: { ok: true, duplicate_request: true, receipt: retryExisting } };
    throw error;
  }

  return {
    status: 201,
    body: {
      ok: true,
      environment: 'neon-development',
      receipt: {
        id: batchId, receipt_no: receiptNo, status: 'issued', received_at: new Date().toISOString(),
        payer_name: valid.payerName, payment_method: valid.paymentMethod,
        line_count: valid.items.length, total_amount: Number(total.toFixed(2)), journal_no: journalNo,
        member_count: new Set(printableItems.map((item) => item.member_id)).size,
        fund_count: new Set(printableItems.map((item) => item.fund_id).filter(Boolean)).size,
        member_codes: [...new Set(printableItems.map((item) => item.member_code).filter(Boolean))],
        member_code: new Set(printableItems.map((item) => item.member_id)).size === 1 ? (printableItems[0]?.member_code || '') : '',
        items: printableItems,
      },
    },
  };
}

async function voidReceipt(sql, userId, role, body) {
  if (!FINANCE_WRITE_ROLES.has(role)) return { status: 403, body: { ok: false, error: 'บทบาทนี้ไม่มีสิทธิ์ยกเลิกใบเสร็จ' } };
  const batchId = body.receipt_batch_id;
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (typeof batchId !== 'string' || !UUID_RE.test(batchId) || !reason || reason.length > 500) {
    return { status: 400, body: { ok: false, error: 'กรุณาระบุใบเสร็จและเหตุผลการยกเลิกให้ถูกต้อง' } };
  }
  const batches = await sql`
    SELECT id, receipt_no, status FROM public.v70_receipt_batches WHERE id = ${batchId} LIMIT 1
  `;
  const batch = batches?.[0];
  if (!batch) return { status: 404, body: { ok: false, error: 'ไม่พบใบเสร็จในฐานข้อมูลทดสอบ' } };
  if (batch.status !== 'issued') return { status: 409, body: { ok: false, error: 'ใบเสร็จนี้ไม่ได้อยู่ในสถานะที่ยกเลิกได้' } };
  const receiptScopeRows = await sql`
    SELECT member_id, fund_id FROM public.v70_receipt_items
    WHERE batch_id = ${batchId}
  `;
  const scope = await authorizeMemberFundScope(sql, userId, role, receiptScopeRows || []);
  if (!scope.ok) return { status: 403, body: { ok: false, error: 'ไม่มีสิทธิ์ยกเลิกใบเสร็จของตำบลหรือกองทุนนี้' } };
  const originals = await sql`
    SELECT id FROM public.v70_journal_entries
    WHERE source_type = 'receipt_batch' AND source_id = ${batchId} AND status = 'posted'
    LIMIT 1
  `;
  const original = originals?.[0];
  if (!original) return { status: 409, body: { ok: false, error: 'ไม่พบรายการบัญชีต้นทางที่ผ่านการบันทึก' } };

  const { randomUUID } = require('node:crypto');
  const reversalId = randomUUID();
  const seqRows = await sql`SELECT nextval('public.v70_journal_no_seq')::bigint AS seq`;
  const reversalNo = `JV-REV-${bangkokDate().replaceAll('-', '')}-${String(seqRows?.[0]?.seq || 1).padStart(5, '0')}`;
  const queries = [
    sql`
      UPDATE public.v70_receipt_batches
      SET status = 'voided', void_reason = ${reason}, voided_by = ${userId}, voided_at = now()
      WHERE id = ${batchId} AND status = 'issued'
    `,
    sql`
      UPDATE public.v67_payments
      SET payment_status = 'voided', void_reason = ${reason}, voided_by = ${userId},
          voided_at = now(), updated_at = now()
      WHERE id IN (SELECT payment_id FROM public.v70_receipt_items WHERE batch_id = ${batchId} AND payment_id IS NOT NULL)
    `,
    sql`
      INSERT INTO public.v70_journal_entries
        (id, journal_no, entry_date, description, source_type, source_id, status, created_by)
      VALUES
        (${reversalId}, ${reversalNo}, ${bangkokDate()},
         ${'กลับรายการใบเสร็จ ' + batch.receipt_no}, 'receipt_void', ${batchId}, 'draft', ${userId})
    `,
    sql`
      INSERT INTO public.v70_journal_lines
        (entry_id, fund_id, account_code, account_name, debit, credit, member_id)
      SELECT ${reversalId}, fund_id, account_code, 'กลับรายการ: ' || account_name, credit, debit, member_id
      FROM public.v70_journal_lines WHERE entry_id = ${original.id}
    `,
    sql`UPDATE public.v70_journal_entries SET status = 'posted', posted_by = ${userId}, posted_at = now() WHERE id = ${reversalId}`,
    sql`UPDATE public.v70_journal_entries SET status = 'reversed' WHERE id = ${original.id} AND status = 'posted'`,
    sql`
      INSERT INTO public.v70_audit_events
        (actor_user_id, actor_role, table_name, record_id, action, after_data)
      VALUES
        (${userId}, ${role}, 'v70_receipt_batches', ${batchId}, 'UPDATE',
         ${JSON.stringify({ receipt_no: batch.receipt_no, status: 'voided', reason })}::jsonb)
    `,
  ];
  try {
    await sql.transaction(queries);
  } catch (error) {
    // A unique reversal source index makes concurrent void requests fail closed.
    throw error;
  }
  return { status: 200, body: { ok: true, environment: 'neon-development', receipt: { id: batchId, receipt_no: batch.receipt_no, status: 'voided' }, reversal_journal_no: reversalNo } };
}


async function listReceiptOptions(sql, userId, role) {
  if (!RECEIPT_READ_ROLES.has(role)) {
    return { status: 403, body: { ok: false, error: 'บทบาทนี้ไม่มีสิทธิ์ดูรายการสมาชิกและกองทุน' } };
  }
  let members;
  let funds;
  if (role === 'admin') {
    members = await sql`
      SELECT id, member_code, full_name, tambon_id
      FROM public.v67_members
      WHERE member_status = 'active'
      ORDER BY member_code
      LIMIT 500
    `;
    funds = await sql`
      SELECT id, name, tambon_id
      FROM public.v67_funds
      WHERE is_active = true
      ORDER BY name
      LIMIT 200
    `;
  } else {
    members = await sql`
      SELECT m.id, m.member_code, m.full_name, m.tambon_id
      FROM public.v67_members m
      WHERE m.member_status = 'active'
        AND m.tambon_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.v70_dev_user_tambon_scopes us
          WHERE us.user_id = ${userId} AND us.tambon_id = m.tambon_id
        )
      ORDER BY m.member_code
      LIMIT 500
    `;
    funds = await sql`
      SELECT f.id, f.name, f.tambon_id
      FROM public.v67_funds f
      WHERE f.is_active = true
        AND EXISTS (
          SELECT 1 FROM public.v70_dev_user_fund_scopes fs
          WHERE fs.user_id = ${userId} AND fs.fund_id = f.id
        )
      ORDER BY f.name
      LIMIT 200
    `;
  }
  return {
    status: 200,
    body: {
      ok: true,
      environment: 'neon-development',
      members: (members || []).map((row) => ({
        id: row.id, member_code: row.member_code || '', full_name: row.full_name || '',
        tambon_id: row.tambon_id,
      })),
      funds: (funds || []).map((row) => ({
        id: row.id, name: row.name || '', tambon_id: row.tambon_id || null,
      })),
    },
  };
}

function createHandler(deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || global.fetch;
  const neonFactory = deps.neonFactory || ((connectionString) => {
    const { neon } = require('@neondatabase/serverless');
    return neon(connectionString);
  });

  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Allow', 'GET, POST');

    if (!['GET', 'POST'].includes(req.method)) {
      return send(res, 405, { ok: false, error: 'Method not allowed' });
    }
    if (!isDevelopmentNeonEnvironment(env)) {
      return send(res, 503, { ok: false, error: 'V70 development API is disabled outside the Neon preview environment' });
    }
    const bodyBytes = Number(req.headers?.['content-length'] || 0);
    if (Number.isFinite(bodyBytes) && bodyBytes > MAX_BODY_BYTES) {
      return send(res, 413, { ok: false, error: 'คำขอมีขนาดใหญ่เกินกำหนด' });
    }

    const auth = await authenticate(req, env, fetchImpl);
    if (!auth.ok) return send(res, auth.status, { ok: false, error: auth.error });

    try {
      const sql = neonFactory(env.NEON_DATABASE_URL);
      const accessRows = await sql`
        SELECT user_id, app_role, is_active
        FROM public.v70_dev_access
        WHERE user_id = ${auth.userId}
        LIMIT 1
      `;
      const access = accessRows?.[0];
      if (!access || access.is_active !== true) {
        return send(res, 403, { ok: false, error: 'บัญชีนี้ยังไม่ได้รับอนุญาตให้ใช้ระบบพัฒนา' });
      }

      if (req.method === 'GET') {
        const rows = await sql`
          SELECT
            (SELECT count(*)::int FROM public.v70_journal_entries) AS journal_entries,
            (SELECT count(*)::int FROM public.v70_receipt_batches) AS receipt_batches,
            (SELECT count(*)::int FROM public.v70_receipt_items) AS receipt_items,
            (SELECT count(*)::int FROM public.v70_period_closes) AS period_closes
        `;
        return send(res, 200, {
          ok: true,
          environment: 'neon-development',
          role: access.app_role,
          capabilities: [
            'read-development-status',
            ...(ALLOWED_ROLES.has(access.app_role) ? ['create-journal-draft'] : []),
            ...(RECEIPT_READ_ROLES.has(access.app_role) ? ['list-receipt-options', 'get-receipt', 'reprint-receipt'] : []),
            ...(FINANCE_WRITE_ROLES.has(access.app_role) ? ['issue-consolidated-receipt', 'void-receipt'] : []),
          ],
          counts: rows?.[0] || {},
        });
      }

      const parsed = parseRequestBody(req);
      if (!parsed.ok || !parsed.body || typeof parsed.body !== 'object' || Array.isArray(parsed.body)) {
        return send(res, 400, { ok: false, error: 'รูปแบบข้อมูลที่ส่งมาไม่ถูกต้อง' });
      }
      const body = parsed.body;

      if (body.action === 'list_receipt_options') {
        const result = await listReceiptOptions(sql, auth.userId, access.app_role);
        return send(res, result.status, result.body);
      }

      if (body.action === 'reprint_receipt') {
        const result = await getReceipt(sql, auth.userId, access.app_role, body);
        if (result.status !== 200) return send(res, result.status, result.body);
        const receiptId = result.body.receipt.id;
        await sql`
          INSERT INTO public.v70_audit_events
            (actor_user_id, actor_role, table_name, record_id, action, after_data)
          VALUES
            (${auth.userId}, ${access.app_role}, 'v70_receipt_batches', ${receiptId}, 'REPRINT',
             ${JSON.stringify({ receipt_no: result.body.receipt.receipt_no, copy: true })}::jsonb)
        `;
        result.body.receipt.is_copy = true;
        return send(res, 200, result.body);
      }

      if (body.action === 'create_journal_draft') {
        if (!ALLOWED_ROLES.has(access.app_role)) {
          return send(res, 403, { ok: false, error: 'บทบาทนี้ไม่มีสิทธิ์สร้างรายการบัญชีทดลอง' });
        }
        const description = typeof body.description === 'string' ? body.description.trim() : '';
        if (!description || description.length > MAX_DESCRIPTION_LENGTH || /[\u0000-\u001f\u007f]/.test(description)) {
          return send(res, 400, { ok: false, error: `รายละเอียดต้องมี 1-${MAX_DESCRIPTION_LENGTH} ตัวอักษร` });
        }
        const entryDate = body.entry_date || bangkokDate();
        if (!isValidIsoDate(entryDate)) return send(res, 400, { ok: false, error: 'รูปแบบวันที่ไม่ถูกต้อง' });
        const { randomUUID } = require('node:crypto');
        const id = randomUUID();
        const journalNo = `DEV-${entryDate.replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
        const queries = [
          sql`
            INSERT INTO public.v70_journal_entries
              (id, journal_no, entry_date, description, status, created_by)
            VALUES
              (${id}, ${journalNo}, ${entryDate}, ${description}, 'draft', ${auth.userId})
            RETURNING id, journal_no, entry_date, status, created_at
          `,
          sql`
            INSERT INTO public.v70_audit_events
              (actor_user_id, actor_role, table_name, record_id, action, after_data)
            VALUES
              (${auth.userId}, ${access.app_role}, 'v70_journal_entries', ${id}, 'INSERT',
               ${JSON.stringify({ source: 'v70-preview-api', status: 'draft' })}::jsonb)
          `,
        ];
        const result = await sql.transaction(queries);
        const created = result?.[0]?.[0];
        if (!created) throw new Error('Draft creation returned no row');
        return send(res, 201, { ok: true, environment: 'neon-development', entry: created });
      }

      if (body.action === 'issue_consolidated_receipt') {
        if (!FINANCE_WRITE_ROLES.has(access.app_role)) {
          return send(res, 403, { ok: false, error: 'บทบาทนี้ไม่มีสิทธิ์ออกใบเสร็จ' });
        }
        const result = await issueReceipt(sql, auth.userId, body, access.app_role);
        return send(res, result.status, result.body);
      }

      if (body.action === 'get_receipt') {
        const result = await getReceipt(sql, auth.userId, access.app_role, body);
        return send(res, result.status, result.body);
      }

      if (body.action === 'void_receipt') {
        const result = await voidReceipt(sql, auth.userId, access.app_role, body);
        return send(res, result.status, result.body);
      }

      return send(res, 400, { ok: false, error: 'ไม่รองรับคำสั่งนี้' });
    } catch {
      return send(res, 500, { ok: false, error: 'เกิดข้อผิดพลาดในการทำงานกับฐานข้อมูลทดสอบ' });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.isDevelopmentNeonEnvironment = isDevelopmentNeonEnvironment;
module.exports.validateReceipt = validateReceipt;
module.exports.authorizeMemberFundScope = authorizeMemberFundScope;
module.exports.issueReceipt = issueReceipt;
module.exports.getReceipt = getReceipt;
module.exports.voidReceipt = voidReceipt;
