'use strict';
(() => {
  const SUPABASE_URL = 'https://yskgbuytmmwhpdgdvgzz.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_S-5wjF1YuLdN1Hc53xRIlg_yhiQL3nL';
  const $ = (id) => document.getElementById(id);
  const state = { token: '', user: null, role: '', members: [], funds: [], receipt: null };
  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const say = (id, message, type='') => { const el=$(id); el.textContent=message; el.className='status'+(type?' '+type:''); };
  async function authRequest(email,password) {
    const response = await fetch(SUPABASE_URL + '/auth/v1/token?grant_type=password', {
      method:'POST', headers:{apikey:SUPABASE_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({email,password}), cache:'no-store'
    });
    const data = await response.json().catch(()=>({}));
    if (!response.ok || !data.access_token) throw new Error(data.msg || data.message || data.error_description || 'เข้าสู่ระบบไม่สำเร็จ');
    state.token=data.access_token; state.user=data.user || {email};
  }
  async function api(method='GET',payload=null) {
    const response=await fetch('/api/v70-dev',{method,headers:{Authorization:'Bearer '+state.token,...(payload?{'Content-Type':'application/json'}:{})},body:payload?JSON.stringify(payload):undefined,cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(data.error || 'ไม่สามารถเชื่อมต่อระบบทดสอบได้');
    return data;
  }
  function showWorkbench() {
    $('loginCard').classList.add('hidden'); $('workbench').classList.remove('hidden');
    $('roleText').textContent='บัญชี: '+(state.user?.email||'บัญชีทดสอบ')+' · บทบาท: '+state.role;
    $('payerName').value=state.user?.email||'ผู้ชำระทดสอบ';
  }
  function clearSession() {
    state.token='';state.user=null;state.role='';state.members=[];state.funds=[];state.receipt=null;
    $('workbench').classList.add('hidden');$('loginCard').classList.remove('hidden');$('password').value='';
    $('receiptResult').classList.add('hidden');$('emptyResult').classList.remove('hidden');
  }
  function renderMembers() {
    const select=$('memberSelect'); select.replaceChildren();
    const first=document.createElement('option');first.value='';first.textContent='เลือกสมาชิกทดสอบ';select.append(first);
    state.members.forEach((m)=>{const option=document.createElement('option');option.value=m.id;option.textContent=(m.member_code?m.member_code+' · ':'')+m.full_name;select.append(option);});
    renderFunds();
  }
  function renderFunds() {
    const member=state.members.find((m)=>m.id===$('memberSelect').value);
    const list=$('fundList');list.replaceChildren();
    if(!member){list.textContent='เลือกสมาชิกเพื่อแสดงกองทุน';return;}
    const available=state.funds.filter((f)=>!f.tambon_id||f.tambon_id===member.tambon_id);
    if(!available.length){list.textContent='บัญชีนี้ยังไม่ได้รับสิทธิ์กองทุนสำหรับสมาชิกที่เลือก';return;}
    available.forEach((fund)=>{
      const row=document.createElement('label');row.className='fund';
      const check=document.createElement('input');check.type='checkbox';check.className='fund-check';check.value=fund.id;
      const title=document.createElement('span');title.innerHTML='<b>'+esc(fund.name)+'</b><small>กองทุนที่ได้รับอนุญาต</small>';
      const amount=document.createElement('input');amount.className='input amount fund-amount';amount.type='number';amount.min='0.01';amount.step='0.01';amount.placeholder='จำนวนเงิน';amount.disabled=true;
      check.addEventListener('change',()=>{amount.disabled=!check.checked;if(check.checked)amount.focus();});
      row.append(check,title,amount);list.append(row);
    });
  }
  async function refreshStatus() {
    const data=await api('GET');
    state.role=data.role||'';
    $('countReceipts').textContent=Number(data.counts?.receipt_batches||0).toLocaleString('th-TH');
    $('countItems').textContent=Number(data.counts?.receipt_items||0).toLocaleString('th-TH');
    $('countJournals').textContent=Number(data.counts?.journal_entries||0).toLocaleString('th-TH');
    $('issueButton').disabled=!['admin','treasurer'].includes(state.role);
  }
  async function loadOptions() {
    const data=await api('POST',{action:'list_receipt_options'});
    state.members=data.members||[];state.funds=data.funds||[];
    renderMembers();
    if(!state.members.length) say('issueStatus','ไม่พบสมาชิกทดสอบที่อยู่ในขอบเขตสิทธิ์ของบัญชีนี้','error');
  }
  async function loadReceipt(id,action='get_receipt') {
    const data=await api('POST',{action,receipt_batch_id:id});
    return data.receipt;
  }
  function decorateReceipt(receipt,isCopy=false) {
    receipt.organization={name:'กลุ่มฌาปนกิจสงเคราะห์ 4 ตำบล',subdistricts:['ต.บ้านโป่ง','ต.คุ้งพยอม','ต.หนองกบ','ต.ลาดบัวขาว'],address:'อ.บ้านโป่ง จ.ราชบุรี'};
    receipt.received_by_name=state.user?.email||'เจ้าหน้าที่ทดสอบ';
    receipt.paid_by_name=receipt.payer_name||'ผู้ชำระทดสอบ';
    receipt.is_copy=isCopy;
    return receipt;
  }
  function showReceipt(receipt) {
    state.receipt=receipt;
    $('emptyResult').classList.add('hidden');$('receiptResult').classList.remove('hidden');
    $('receiptNo').textContent=receipt.receipt_no||'ใบเสร็จทดสอบ';
    $('receiptStatus').textContent=receipt.status==='voided'?'ยกเลิกแล้ว':'ออกแล้ว';
    $('receiptTotal').textContent='ยอดรวม '+Number(receipt.total_amount||0).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2})+' บาท';
    $('receiptId').textContent='รหัสรายการ: '+receipt.id;
    $('voidButton').disabled=receipt.status!=='issued'||!['admin','treasurer'].includes(state.role);
    $('reprintButton').disabled=false;
  }
  function openPrintWindow() {
    const win=window.open('','_blank');
    if(!win) throw new Error('กรุณาอนุญาตป๊อปอัปเพื่อเปิดหน้าพิมพ์');
    return win;
  }
  function printInto(win,receipt) {
    if(!window.V70ReceiptPrint) throw new Error('ไม่พบโมดูลพิมพ์ใบเสร็จ');
    window.V70ReceiptPrint.print(receipt,()=>win);
  }
  $('loginForm').addEventListener('submit',async(event)=>{
    event.preventDefault();$('loginButton').disabled=true;say('loginStatus','กำลังตรวจสอบบัญชี…');
    try{
      await authRequest($('email').value.trim(),$('password').value);
      await refreshStatus();
      await loadOptions();
      showWorkbench();
      say('loginStatus','เข้าสู่ระบบแล้ว','ok');
    }catch(error){clearSession();say('loginStatus',error.message,'error');}
    finally{$('loginButton').disabled=false;}
  });
  $('logoutButton').addEventListener('click',clearSession);
  $('memberSelect').addEventListener('change',renderFunds);
  $('issueButton').addEventListener('click',async()=>{
    const member=state.members.find((m)=>m.id===$('memberSelect').value);
    if(!member){say('issueStatus','กรุณาเลือกสมาชิกทดสอบ','error');return;}
    const selected=[...document.querySelectorAll('.fund-check:checked')].map((check)=>{
      const row=check.closest('.fund');const amount=row.querySelector('.fund-amount').value;
      return {fund_id:check.value,amount};
    });
    if(!selected.length||selected.some((item)=>!item.amount||Number(item.amount)<=0)){say('issueStatus','เลือกอย่างน้อยหนึ่งกองทุนและระบุจำนวนเงินให้ครบ','error');return;}
    const win=(()=>{try{return openPrintWindow();}catch(error){say('issueStatus',error.message,'error');return null;}})();
    if(!win)return;
    $('issueButton').disabled=true;say('issueStatus','กำลังบันทึกรายการใน Neon Development…');
    try{
      const payload={action:'issue_consolidated_receipt',idempotency_key:crypto.randomUUID(),payer_name:$('payerName').value.trim(),payment_method:$('paymentMethod').value,note:$('paymentNote').value.trim(),items:selected.map((item)=>({member_id:member.id,fund_id:item.fund_id,amount:item.amount,payment_type:'annual_due',payment_period:$('paymentPeriod').value.trim(),description:'เงินบำรุง/เงินสงเคราะห์'}))};
      const issued=await api('POST',payload);
      const receipt=decorateReceipt(await loadReceipt(issued.receipt.id));
      showReceipt(receipt);printInto(win,receipt);await refreshStatus();
      say('issueStatus','ออกใบเสร็จทดสอบสำเร็จ · '+receipt.receipt_no,'ok');
    }catch(error){win.close();say('issueStatus',error.message,'error');}
    finally{$('issueButton').disabled=!['admin','treasurer'].includes(state.role);}
  });
  $('reprintButton').addEventListener('click',async()=>{
    if(!state.receipt?.id)return;
    let win;try{win=openPrintWindow();}catch(error){say('receiptStatusText',error.message,'error');return;}
    $('reprintButton').disabled=true;
    try{
      const receipt=decorateReceipt(await loadReceipt(state.receipt.id,'reprint_receipt'),true);
      showReceipt(receipt);printInto(win,receipt);say('receiptStatusText','บันทึกประวัติการพิมพ์ซ้ำแล้ว และแสดงคำว่า “สำเนา” บนเอกสาร','ok');
    }catch(error){win.close();say('receiptStatusText',error.message,'error');}
    finally{$('reprintButton').disabled=false;}
  });
  $('voidButton').addEventListener('click',async()=>{
    if(!state.receipt?.id)return;
    const reason=$('voidReason').value.trim();
    if(!reason){say('receiptStatusText','กรุณาระบุเหตุผลการยกเลิกก่อน','error');return;}
    if(!window.confirm('ยืนยันยกเลิกใบเสร็จทดสอบ '+state.receipt.receipt_no+' ? ระบบจะสร้างรายการกลับบัญชีและเก็บประวัติไว้'))return;
    $('voidButton').disabled=true;
    try{
      const result=await api('POST',{action:'void_receipt',receipt_batch_id:state.receipt.id,reason});
      const receipt=decorateReceipt(await loadReceipt(state.receipt.id));
      showReceipt(receipt);await refreshStatus();
      say('receiptStatusText','ยกเลิกแล้ว · เลขที่รายการกลับบัญชี '+(result.reversal_journal_no||'บันทึกแล้ว'),'ok');
    }catch(error){say('receiptStatusText',error.message,'error');$('voidButton').disabled=false;}
  });
})();