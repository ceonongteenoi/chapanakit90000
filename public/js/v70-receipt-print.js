(function (root) {
  'use strict';

  const DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const UNITS = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
  const DEFAULT_LOGO_DATA_URI = 'data:image/jpeg;base64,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';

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
    const logoSrc = typeof org.logo_src === 'string' && /^\/(?!\/)[^\s"'<>]+$/.test(org.logo_src)
      ? org.logo_src : DEFAULT_LOGO_DATA_URI;
    const logo = '<img class="seal-logo" src="' + escapeHtml(logoSrc) + '" alt="ตราสัญลักษณ์กลุ่ม">';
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
