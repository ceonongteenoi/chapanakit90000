const STATUS_LABELS = {
  draft: "ฉบับร่าง", submitted: "ยื่นแล้ว", under_review: "กำลังตรวจสอบ",
  approved: "อนุมัติแล้ว", rejected: "ไม่อนุมัติ", cancelled: "ยกเลิก",
};
const ERROR_LABELS = {
  AUTHENTICATION_REQUIRED: "เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่",
  ACCESS_DENIED: "บัญชีนี้ไม่มีสิทธิ์อ่านใบสมัครตามขอบเขตที่กำหนด",
  SERVICE_UNAVAILABLE: "บริการอ่านใบสมัครยังไม่พร้อมใช้งาน",
  NETWORK_ERROR: "เชื่อมต่อบริการอ่านใบสมัครไม่สำเร็จ",
  CLIENT_NOT_CONFIGURED: "ยังไม่ได้ตั้งค่าการเชื่อมต่อบริการอ่านใบสมัคร",
  REQUEST_FAILED: "บริการอ่านใบสมัครตอบกลับไม่สำเร็จ",
  INVALID_RESPONSE: "รูปแบบข้อมูลจากบริการไม่ผ่านการตรวจสอบ",
  INVALID_SEARCH_RESPONSE: "ผลการค้นหาไม่ผ่านการตรวจสอบความถูกต้อง",
};
function node(tag, text = "", className = "") {
  const el = document.createElement(tag);
  if (text !== "") el.textContent = String(text);
  if (className) el.className = className;
  return el;
}
function button(text, className, handler) {
  const el = node("button", text, className); el.type = "button"; el.addEventListener("click", handler); return el;
}
function dateLabel(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("th-TH");
}
function field(parent, label, value) {
  const wrap = node("div", "", "sect");
  wrap.append(node("div", label, "xs fa"), node("div", value == null || value === "" ? "—" : String(value), "sm"));
  parent.append(wrap);
}

/** Mount a read-only application inbox backed only by audited caller-JWT APIs. */
export async function mountAuditedApplicationsPage(root, {
  integration, searchIntegration, initialApplicationId = null,
} = {}) {
  if (!root || !integration || typeof integration.list !== "function" || typeof integration.review !== "function")
    throw new TypeError("AUDITED_APPLICATIONS_NOT_CONFIGURED");
  let offset = 0, limit = 25, totalCount = 0, statusFilter = null, loading = false;
  let listSequence = 0, searchSequence = 0, searchLoading = false, searchMode = false;
  const shell = node("div", "", "grid");
  const intro = node("div", "", "bn info");
  intro.append(node("div", "รายการนี้อ่านผ่าน API ที่ตรวจสอบสิทธิ์และบันทึก Audit ทุกคำขอ · ไม่มีการใช้ข้อมูลสำรองจากคลังเดิมหรือข้อมูลใบสมัครดิบ"));
  const controls = node("div", "", "row wrap");
  const searchInput = node("input", "", "input");
  searchInput.type = "search"; searchInput.maxLength = 40; searchInput.placeholder = "ค้นหาเลขที่ใบสมัคร (อย่างน้อย 3 ตัวอักษร)";
  searchInput.setAttribute("aria-label", "ค้นหาเลขที่ใบสมัคร");
  searchInput.addEventListener("keydown", event => { if (event.key === "Enter") runNumberSearch(); });
  const searchButton = button("ค้นหาเลขที่ใบสมัคร", "btn s primary", () => runNumberSearch());
  const clearSearch = button("กลับไปรายการทั้งหมด", "btn s ghost", () => {
    searchSequence++; searchLoading = false; listSequence++; searchMode = false; searchInput.value = ""; offset = 0; loadList();
  });
  const status = node("select", "", "input"); status.setAttribute("aria-label", "กรองสถานะใบสมัคร");
  [["", "ทุกสถานะ"], ...Object.entries(STATUS_LABELS)].forEach(([value, label]) => { const opt = node("option", label); opt.value = value; status.append(opt); });
  status.addEventListener("change", () => { statusFilter = status.value || null; offset = 0; searchSequence++; searchLoading = false; listSequence++; searchMode = false; loadList(); });
  const refresh = button("โหลดใหม่", "btn s", () => { searchSequence++; searchLoading = false; listSequence++; searchMode = false; loadList(); });
  controls.append(searchInput, searchButton, clearSearch, status, refresh);
  const message = node("div", "", "sm fa"); message.setAttribute("role", "status"); message.setAttribute("aria-live", "polite");
  const listHost = node("div", "", "panel");
  const detailHost = node("div", "", "panel"); detailHost.hidden = true;
  const footer = node("div", "", "row wrap");
  const prev = button("ก่อนหน้า", "btn s", () => { if (offset >= limit) { offset -= limit; loadList(); } });
  const pageInfo = node("span", "", "sm fa grow");
  const next = button("ถัดไป", "btn s", () => { if (offset + limit < totalCount) { offset += limit; loadList(); } });
  footer.append(prev, pageInfo, next);
  shell.append(intro, controls, message, listHost, footer, detailHost);
  root.replaceChildren(shell);

  function setMessage(text, error = false) { message.textContent = text; message.className = error ? "bn bad" : "sm fa"; }
  function showDetailError(error) {
    detailHost.hidden = false; detailHost.replaceChildren();
    detailHost.append(node("div", "ไม่สามารถเปิดรายละเอียดใบสมัครได้", "ph"), node("div", ERROR_LABELS[error?.code] || "เกิดข้อผิดพลาดในการอ่านข้อมูล", "bn warn"));
  }
  async function openDetail(applicationId) {
    detailHost.hidden = false; detailHost.replaceChildren(node("div", "กำลังเรียกดูรายละเอียดผ่านระบบ Audit…", "pb sm fa"));
    try {
      const record = await integration.review(applicationId);
      if (!root.isConnected) return;
      const a = record, p = a.applicant;
      const header = node("div", "", "ph");
      header.append(node("h3", "ใบสมัคร " + (a.applicationNo || "ไม่ระบุเลขที่")), node("span", STATUS_LABELS[a.status] || a.status, "pill p-info"));
      const body = node("div", "", "pb");
      const applicant = node("div", "", "grid g2");
      field(applicant, "ชื่อ-สกุล", [p.prefix, p.firstName, p.lastName].filter(Boolean).join(" "));
      field(applicant, "เลขบัตรประชาชน", p.idLast4 ? "•••••••••" + p.idLast4 : "ไม่ระบุ");
      field(applicant, "วันเกิด", p.dateOfBirth);
      field(applicant, "โทรศัพท์", p.phone);
      field(applicant, "ที่อยู่", [p.address, p.moo ? "หมู่ " + p.moo : "", p.tambon].filter(Boolean).join(" "));
      field(applicant, "ตำบลตามทะเบียน", a.tambonName);
      field(applicant, "ยินยอม PDPA", p.consent ? "ยินยอม" : "ไม่พบการยินยอม");
      const funds = node("div", "", "sect"); funds.append(node("h4", "กองทุนที่สมัคร"));
      funds.append(node("div", a.funds.map(x => x.name).join(" · ") || "ไม่ระบุ", "sm"));
      const beneficiaries = node("div", "", "sect"); beneficiaries.append(node("h4", "ผู้รับผลประโยชน์"));
      if (!a.beneficiaries.length) beneficiaries.append(node("div", "ไม่ระบุ", "sm fa"));
      a.beneficiaries.forEach(b => beneficiaries.append(node("div", b.position + ". " + b.name + " · " + b.relationship + (b.age ? " · อายุ " + b.age : ""), "sm")));
      body.append(applicant, funds, beneficiaries);
      const meta = node("div", "", "xs fa"); meta.textContent = "ยื่นเมื่อ " + dateLabel(a.submittedAt || a.createdAt) + " · อัปเดต " + dateLabel(a.updatedAt);
      const close = button("ปิดรายละเอียด", "btn s ghost", () => { detailHost.hidden = true; detailHost.replaceChildren(); });
      detailHost.replaceChildren(header, body, meta, close);
    } catch (error) { if (root.isConnected) showDetailError(error); }
  }
  function renderList(rows) {
    const tableWrap = node("div", "", "tw"); const table = node("table", "", "t");
    const thead = node("thead"); const trh = node("tr");
    ["เลขที่ใบสมัคร", "ผู้สมัคร", "สถานะ", "กองทุน", "ยื่นเมื่อ", ""].forEach(label => trh.append(node("th", label)));
    thead.append(trh); const tbody = node("tbody");
    if (!rows.length) { const tr = node("tr"); const td = node("td", "ไม่พบใบสมัครในเงื่อนไขนี้"); td.colSpan = 6; tr.append(td); tbody.append(tr); }
    rows.forEach(row => {
      const tr = node("tr");
      tr.append(node("td", row.applicationNo || "—", "mono sm"), node("td", row.applicantName || "—"),
        node("td", STATUS_LABELS[row.status] || row.status),
        node("td", row.funds.map(x => x.name).join(" · ") || "—", "sm"),
        node("td", dateLabel(row.submittedAt || row.createdAt), "sm"));
      const action = node("td"); action.append(button("ดูรายละเอียด", "btn t", () => openDetail(row.id))); tr.append(action);
    });
    table.append(thead, tbody); tableWrap.append(table); listHost.replaceChildren(tableWrap);
  }
  function renderSearchResults(items) {
    const tableWrap = node("div", "", "tw"); const table = node("table", "", "t");
    const thead = node("thead"); const trh = node("tr");
    ["เลขที่ใบสมัคร", "สถานะ", "ยื่นเมื่อ", ""].forEach(label => trh.append(node("th", label)));
    thead.append(trh); const tbody = node("tbody");
    if (!items.length) { const tr = node("tr"); const td = node("td", "ไม่พบเลขที่ใบสมัครที่ตรงกัน"); td.colSpan = 4; tr.append(td); tbody.append(tr); }
    items.forEach(item => {
      const tr = node("tr");
      tr.append(node("td", item.applicationNo, "mono sm"), node("td", STATUS_LABELS[item.status] || item.status),
        node("td", dateLabel(item.submittedAt || item.createdAt), "sm"));
      const action = node("td"); action.append(button("ดูรายละเอียด", "btn t", () => openDetail(item.id))); tr.append(action);
      tbody.append(tr);
    });
    table.append(thead, tbody); tableWrap.append(table); listHost.replaceChildren(tableWrap);
  }
  async function runNumberSearch() {
    const query = searchInput.value;
    if (!searchIntegration || typeof searchIntegration.search !== "function") {
      setMessage("ระบบค้นหาเลขที่ใบสมัครยังไม่พร้อมใช้งาน", true); return;
    }
    if (query !== query.trim() || query.length < 3 || query.length > 40 || /[%_\\\s]/.test(query)) {
      setMessage("กรุณากรอกเลขที่ใบสมัครอย่างน้อย 3 ตัวอักษร โดยไม่เว้นวรรคหรือใช้อักขระพิเศษ", true); return;
    }
    const sequence = ++searchSequence; listSequence++; loading = false; searchLoading = true; searchMode = true;
    searchButton.disabled = true; refresh.disabled = true; prev.disabled = true; next.disabled = true;
    detailHost.hidden = true; detailHost.replaceChildren(); footer.hidden = true;
    setMessage("กำลังค้นหาเลขที่ใบสมัครผ่านระบบ Audit…");
    listHost.replaceChildren(node("div", "กำลังค้นหา…", "pb sm fa"));
    try {
      const result = await searchIntegration.search({ query, limit: 20 });
      if (!root.isConnected || sequence !== searchSequence) return;
      renderSearchResults(result.items);
      pageInfo.textContent = "พบ " + result.items.length + " รายการ";
      setMessage("ผลการค้นหาเลขที่ใบสมัคร · แสดงเฉพาะเลขที่ สถานะ และวันที่");
    } catch (error) {
      if (!root.isConnected || sequence !== searchSequence) return;
      listHost.replaceChildren(node("div", ERROR_LABELS[error?.code] || "ไม่สามารถค้นหาเลขที่ใบสมัครได้", "bn warn"));
      pageInfo.textContent = "ไม่สามารถยืนยันผลการค้นหาได้";
      setMessage("ระบบไม่ใช้ข้อมูลในเครื่องหรือข้อมูลสำรองแทนเมื่อค้นหาไม่สำเร็จ", true);
    } finally {
      if (sequence === searchSequence) { searchLoading = false; searchButton.disabled = false; refresh.disabled = false; }
    }
  }
  async function loadList() {
    if (loading || searchLoading) return; loading = true; searchMode = false;
    const requestSequence = ++listSequence;
    footer.hidden = false; refresh.disabled = true; prev.disabled = true; next.disabled = true;
    setMessage("กำลังโหลดรายการใบสมัคร…"); listHost.replaceChildren(node("div", "กำลังโหลด…", "pb sm fa"));
    try {
      const result = await integration.list({ statusFilter, limit, offset });
      if (!root.isConnected || requestSequence !== listSequence || searchMode) return;
      totalCount = result.totalCount; renderList(result.applications);
      pageInfo.textContent = "แสดง " + (result.applications.length ? offset + 1 : 0) + "–" + (offset + result.applications.length) + " จาก " + totalCount + " รายการ";
      prev.disabled = offset === 0; next.disabled = offset + limit >= totalCount;
      setMessage("ข้อมูลจาก Audited Application List · หน้า " + (Math.floor(offset / limit) + 1));
      if (initialApplicationId) { const id = initialApplicationId; initialApplicationId = null; await openDetail(id); }
    } catch (error) {
      if (!root.isConnected || requestSequence !== listSequence || searchMode) return;
      listHost.replaceChildren(node("div", ERROR_LABELS[error?.code] || "ไม่สามารถโหลดรายการใบสมัครได้", "bn warn"));
      pageInfo.textContent = "ไม่สามารถยืนยันจำนวนรายการได้"; setMessage("ระบบไม่ใช้ข้อมูลเก่าหรือข้อมูลสำรองแทนเมื่อ API อ่านไม่สำเร็จ", true);
    } finally { if (requestSequence === listSequence) { loading = false; refresh.disabled = false; } }
  }
  await loadList();
  return Object.freeze({ refresh: loadList, search: runNumberSearch });
}
