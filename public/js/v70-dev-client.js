/* Optional browser helper. Pass the existing Supabase client instance; never put Neon credentials here. */
(function (global) {
  'use strict';
  async function getAccessToken(supabase) {
    if (!supabase?.auth?.getSession) throw new Error('Supabase client is required');
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const token = data?.session?.access_token;
    if (!token) throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งาน');
    return token;
  }
  async function request(supabase, method, payload) {
    const token = await getAccessToken(supabase);
    const response = await fetch('/api/v70-dev', {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      cache: 'no-store',
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'ไม่สามารถเชื่อมต่อระบบพัฒนาได้');
    return result;
  }
  global.V70DevApi = Object.freeze({
    status: (supabase) => request(supabase, 'GET'),
    createJournalDraft: (supabase, description, entryDate) => request(supabase, 'POST', {
      action: 'create_journal_draft', description, ...(entryDate ? { entry_date: entryDate } : {}),
    }),
    issueConsolidatedReceipt: (supabase, payload) => request(supabase, 'POST', {
      ...payload, action: 'issue_consolidated_receipt',
    }),
    getReceipt: (supabase, receiptBatchId) => request(supabase, 'POST', {
      action: 'get_receipt', receipt_batch_id: receiptBatchId,
    }),
    voidReceipt: (supabase, receiptBatchId, reason) => request(supabase, 'POST', {
      action: 'void_receipt', receipt_batch_id: receiptBatchId, reason,
    }),
  });
})(window);
