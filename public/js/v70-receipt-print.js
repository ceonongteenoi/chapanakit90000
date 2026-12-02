(function (root) {
  'use strict';

  const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const UNITS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function readThaiInteger(value) {
    const n = Math.floor(Math.abs(Number(value) || 0));
    if (n === 0) return 'ศูนย์';
    if (n >= 1000000) {
      const high = Math.floor(n / 1000000);
      const low = n % 1000000;
      return readThaiInteger(high) + 'ล้าน' + (low ? readThaiInteger(low) : '');
    }
    const digits = String(n).split('').map(Number);
    let out = '';
    digits.forEach((digit, index) => {
      if (!digit) return;
      const position = digits.length - index - 1;
      if (position === 1) {
        out += digit === 1 ? 'สิบ' : digit === 2 ? 'ยี่สิบ' : DIGITS[digit] + 'สิบ';
      } else if (position === 0 && digit === 1 && digits.length > 1) {
        out += 'เอ็ด';
      } else {
        out += DIGITS[digit] + UNITS[position];
      }
    });
    return out;
  }

  function bahtText(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) throw new TypeError('Invalid receipt amount');
    const fixed = amount.toFixed(2).split('.');
    const baht = Number(fixed[0]);
    const satang = Number(fixed[1]);
    return readThaiInteger(baht) + 'บาท' + (satang === 0 ? 'ถ้วน' : readThaiInteger(satang) + 'สตางค์');
  }

  function formatMoney(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) throw new TypeError('Invalid receipt amount');
    return amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatThaiDate(value) {
    if (!value) return '—';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? new Date(String(value) + 'T00:00:00+07:00')
      : new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok',
    }).format(date);
  }

  function render(receipt) {
    if (!receipt || typeof receipt !== 'object') throw new TypeError('Receipt data is required');
    const items = Array.isArray(receipt.items) ? receipt.items : [];
    if (!items.length) throw new TypeError('Receipt must contain at least one item');
    const total = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    if (!Number.isFinite(total) || total <= 0) throw new TypeError('Receipt total must be positive');

    const org = receipt.organization || {};
    const fundCount = new Set(items.map((item) => item.fund_id || item.fund_name || 'no-fund')).size;
    const memberCount = new Set(items.map((item) => item.member_id || item.member_code || 'unknown-member')).size;
    const logo = typeof org.logo_src === 'string' && /^\/(?!\/)[^\s"'<>]+$/.test(org.logo_src)
      ? '<img class="seal-logo" src="' + escapeHtml(org.logo_src) + '" alt="ตราสัญลักษณ์กลุ่ม">'
      : '<div class="seal-fallback" aria-label="ตราสัญลักษณ์กลุ่ม">๔</div>';
    const isMultiMember = memberCount > 1;
    const rows = items.map((item, index) => {
      const qty = Number(item.quantity || 1);
      const unit = item.unit_price == null ? Number(item.amount || 0) : Number(item.unit_price);
      if (isMultiMember) {
        return '<tr><td class="center">' + (index + 1) + '</td>' +
          '<td>' + escapeHtml(item.member_name || '—') + '</td>' +
          '<td class="center">' + escapeHtml(item.member_code || '—') + '</td>' +
          '<td>' + escapeHtml(item.fund_name || item.description || 'รายการรับชำระ') + '</td>' +
          '<td class="money">' + formatMoney(item.amount) + ' บาท</td></tr>';
      }
      return '<tr><td class="center">' + (index + 1) + '</td>' +
        '<td>' + escapeHtml(item.fund_name || item.description || 'รายการรับชำระ') + '</td>' +
        '<td class="center">' + escapeHtml(item.quantity_label || (qty.toLocaleString('th-TH') + ' ส่วน')) + '</td>' +
        '<td class="money">' + formatMoney(unit) + ' บาท</td>' +
        '<td class="money">' + formatMoney(item.amount) + ' บาท</td></tr>';
    }).join('');
    const tableHeader = isMultiMember
      ? '<tr><th style="width:8%">ลำดับ</th><th>ชื่อ-สกุล</th><th style="width:14%">เลขสมาชิก</th><th>กองทุนที่สังกัด</th><th style="width:20%">จำนวนเงิน</th></tr>'
      : '<tr><th style="width:9%">ลำดับ</th><th>รายการกองทุน</th><th style="width:14%">จำนวน</th><th style="width:20%">อัตรา/หน่วย</th><th style="width:20%">ยอดเงิน</th></tr>';
    const isCopy = receipt.is_copy === true;
    const isVoided = receipt.status === 'voided';
    const badge = memberCount > 1 && fundCount > 1 ? 'แบบรวมหลายสมาชิกและหลายกองทุน'
      : memberCount > 1 ? 'แบบรวมหลายสมาชิก'
      : fundCount > 1 ? 'แบบรวมหลายกองทุน' : 'ใบเสร็จรับเงิน';
    const memberCodeLabel = isMultiMember ? 'สมาชิกหลายราย (' + memberCount.toLocaleString('th-TH') + ' ราย)' : (receipt.member_code || '—');
    const subdistricts = Array.isArray(org.subdistricts) ? org.subdistricts.join('  ') : (org.subdistricts || 'ต.บ้านโป่ง  ต.คุ้งพยอม  ต.หนองกบ  ต.ลาดบัวขาว');
    const address = org.address || 'อ.บ้านโป่ง  จ.ราชบุรี';
    const paymentDate = formatThaiDate(receipt.received_at || receipt.paid_at || receipt.date);
    const statusStamp = isVoided ? '<div class="stamp void">ยกเลิกใบเสร็จ</div>' : (isCopy ? '<div class="stamp copy">สำเนา</div>' : '');

    return '<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>ใบเสร็จ ' + escapeHtml(receipt.receipt_no || '') + '</title><style>' +
      '@page{size:A4 portrait;margin:9mm}*{box-sizing:border-box}body{margin:0;background:#fff;color:#102d60;font-family:"Sarabun","Noto Sans Thai",Tahoma,sans-serif}' +
      '.sheet{position:relative;min-height:276mm;padding:8mm 5mm 7mm;border:2px solid #5a9ce8;border-radius:8px;overflow:hidden;background:radial-gradient(circle at 98% 40%,rgba(110,174,238,.13),transparent 20%),radial-gradient(circle at 2% 72%,rgba(110,174,238,.12),transparent 18%),linear-gradient(180deg,#fff 0%,#f7fbff 100%)}' +
      '.sheet:before,.sheet:after{content:"";position:absolute;left:-5%;width:110%;height:16mm;pointer-events:none;background:linear-gradient(90deg,#052e72,#0878ce 48%,#062f76);z-index:0}' +
      '.sheet:before{top:-12mm;border-bottom:2px solid #d9a51a;transform:rotate(-1deg)}.sheet:after{bottom:-12mm;border-top:2px solid #d9a51a;transform:rotate(1deg)}' +
      '.content{position:relative;z-index:1}.head{display:grid;grid-template-columns:58mm 1fr;gap:5mm;align-items:center;padding:1mm 2mm 5mm;border-bottom:2px solid #d5a126}' +
      '.seal{width:45mm;height:45mm;border:3px solid #d8a21b;border-radius:50%;display:grid;place-items:center;margin:auto;background:#fff9e9;box-shadow:inset 0 0 0 2px #f1d889;color:#c78c08}' +
      '.seal-logo{width:100%;height:100%;object-fit:contain;border-radius:50%;padding:2mm}.seal-fallback{width:38mm;height:38mm;border:2px solid #d8a21b;border-radius:50%;display:grid;place-items:center;font-size:25mm;font-weight:700}' +
      'h1{font-size:27pt;line-height:1.1;margin:0 0 2mm;color:#082e70;letter-spacing:.2px}.org{font-size:17pt;font-weight:700}.subs{font-size:11pt;font-weight:600;margin-top:1mm}.addr{font-size:10.5pt}' +
      '.meta{display:grid;grid-template-columns:1.15fr .85fr;gap:5mm;padding:5mm 2mm 4mm;align-items:center}.details{font-size:13pt;line-height:1.8;color:#102b5d}.details b{display:inline-block;width:36mm}.detail-value{color:#111;font-weight:600}' +
      '.mode{border:1.5px solid #8abcf4;background:linear-gradient(135deg,#eef7ff,#dbeeff);border-radius:5mm;padding:5mm 3mm;text-align:center;font-size:16pt;font-weight:700;color:#06418b}.mode small{display:block;font-size:11pt;font-weight:500;margin-top:1mm}' +
      'table{width:100%;border-collapse:collapse;font-size:11.5pt;margin-top:1mm}th{background:#07458f;color:white;padding:3mm 2mm;font-size:12pt;border:1px solid #2b6ab5}td{padding:2.5mm 2mm;border:1px solid #7aa6dc;color:#10234b}tbody tr:nth-child(even){background:#f0f7ff}.center{text-align:center}.money{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}' +
      '.total{display:grid;grid-template-columns:1fr 1fr;align-items:center;border:1.5px solid #70a9ed;border-radius:0 0 5mm 5mm;background:#dcecff;padding:2mm 4mm}.total-label{text-align:center;font-size:20pt;font-weight:700}.total-amount{background:linear-gradient(100deg,#0751a4,#062b68);color:#ffdf39;border-radius:5mm;padding:1mm 4mm;text-align:center;font-size:24pt;font-weight:700}.total-amount small{font-size:13pt;color:white}.words{text-align:center;font-size:13pt;font-weight:600;font-style:italic;margin:2mm 0 3mm;color:#092e70}' +
      '.thanks{margin-top:2mm;border:1.5px solid #8bbaf2;border-radius:5mm;background:linear-gradient(110deg,#eef7ff,#dcecff);padding:4mm;text-align:center;font-size:13pt;font-weight:700}.motto{display:block;font-size:11pt;font-style:italic;font-weight:500;margin-top:1mm}' +
      '.signatures{display:grid;grid-template-columns:1fr 1fr;gap:15mm;margin:8mm 5mm 3mm;text-align:center;color:#082e70;font-size:12pt}.sign-line{border-bottom:1px dotted #173d79;height:12mm;margin-bottom:2mm}.signatures b{display:block;font-size:13pt}.foot{text-align:center;margin-top:4mm;border-top:1px solid #d5a126;padding:3mm 2mm 0;font-size:10.5pt;font-weight:600}' +
      '.stamp{position:absolute;z-index:3;top:30mm;right:10mm;transform:rotate(-12deg);border:4px solid;border-radius:4mm;padding:2mm 7mm;font-size:25pt;font-weight:800;opacity:.86}.stamp.copy{color:#0871c6;border-color:#0871c6}.stamp.void{color:#c62828;border-color:#c62828}' +
      '@media print{body{background:#fff}.sheet{min-height:276mm;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}}' +
      '@media screen{body{background:#d8e2ef;padding:16px}.sheet{max-width:210mm;margin:auto;box-shadow:0 8px 32px #4564a055}}' +
      '</style></head><body><main class="sheet"><div class="content">' + statusStamp +
      '<header class="head"><div class="seal">' + logo + '</div><div><h1>ใบเสร็จรับเงิน</h1>' +
      '<div class="org">' + escapeHtml(org.name || 'กลุ่มฌาปนกิจสงเคราะห์ 4 ตำบล') + '</div>' +
      '<div class="subs">' + escapeHtml(subdistricts) + '</div><div class="addr">' + escapeHtml(address) + '</div></div></header>' +
      '<section class="meta"><div class="details">' +
      '<div><b>เลขที่ใบเสร็จ :</b><span class="detail-value">' + escapeHtml(receipt.receipt_no || '—') + '</span></div>' +
      '<div><b>วันที่รับเงิน :</b><span class="detail-value">' + escapeHtml(paymentDate) + '</span></div>' +
      '<div><b>ได้รับเงินจาก :</b><span class="detail-value">' + escapeHtml(receipt.payer_name || '—') + '</span></div>' +
      '<div><b>เลขสมาชิก :</b><span class="detail-value">' + escapeHtml(memberCodeLabel) + '</span></div></div>' +
      '<div class="mode">✓ ' + badge + '<small>สมาชิก ' + memberCount.toLocaleString('th-TH') + ' ราย · ' + fundCount.toLocaleString('th-TH') + ' กองทุน</small></div></section>' +
      '<table><thead>' + tableHeader + '</thead><tbody>' + rows + '</tbody></table>' +
      '<section class="total"><div class="total-label">รวมเป็นเงินทั้งสิ้น</div><div class="total-amount">' + formatMoney(total) + ' <small>บาท</small></div></section>' +
      '<div class="words">(' + escapeHtml(bahtText(total)) + ')</div>' +
      '<section class="thanks">✓ ขอขอบคุณที่ร่วมเป็นสมาชิกกับกลุ่มฌาปนกิจสงเคราะห์ 4 ตำบล' +
      '<span class="motto">“ร่วมสร้างสังคมแห่งการแบ่งปัน เพื่อคุณภาพชีวิตที่ดีกว่า”</span></section>' +
      '<section class="signatures"><div><div class="sign-line"></div><b>ผู้รับเงิน</b><span>(' + escapeHtml(receipt.received_by_name || '................................') + ')</span></div>' +
      '<div><div class="sign-line"></div><b>ผู้จ่ายเงิน</b><span>(' + escapeHtml(receipt.paid_by_name || receipt.payer_name || '................................') + ')</span></div></section>' +
      '<footer class="foot">กลุ่มฌาปนกิจสงเคราะห์ 4 ตำบล อ.บ้านโป่ง จ.ราชบุรี</footer></div></main></body></html>';
  }

  function print(receipt, openWindow) {
    const win = (openWindow || root.open).call(root, '', '_blank');
    if (!win) throw new Error('กรุณาอนุญาตป๊อปอัปเพื่อพิมพ์ใบเสร็จ');
    win.addEventListener('load', () => win.print(), { once: true });
    win.document.open();
    win.document.write(render(receipt));
    win.document.close();
    return win;
  }

  const api = Object.freeze({ render, print, bahtText, formatMoney, formatThaiDate });
  root.V70ReceiptPrint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
