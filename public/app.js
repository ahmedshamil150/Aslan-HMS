/* ============ Asalan Medical Complex HMS - frontend ============ */
let TOKEN = localStorage.getItem("token") || "";
let USER = JSON.parse(localStorage.getItem("user") || "null");
let PAGE = "dashboard";
let C = {}; // cache

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rs = (n) => "Rs " + Number(n || 0).toLocaleString("en-PK");
const todayStr = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const nowTime = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
const thisMonth = () => todayStr().slice(0, 7);

/* Brand used on every printed document and receipt. */
const BRAND = {
  name: "ASALAN MEDICAL COMPLEX",
  address: "Tahli Mohri Road, Ghosia Chowk Rawalpindi",
  phone: "",
};

/* CNIC is required for every person: 13 digits, shown as 12345-1234567-1. */
function cleanCnic(v) {
  const digits = String(v || "").replace(/\D/g, "");
  return digits.length === 13 ? digits.slice(0, 5) + "-" + digits.slice(5, 12) + "-" + digits.slice(12) : "";
}
function askCnic(id) {
  const v = cleanCnic(val(id));
  if (!v) toast("CNIC is required — 13 digits, like 12345-1234567-1", true);
  return v;
}

const TABS = [
  { id: "dashboard", label: "Home" },
  { id: "patients", label: "Patient files" },
  { id: "doctors", label: "Doctors" },
  { id: "staff", label: "Staff", roles: ["Admin"] },
  { id: "visits", label: "Visits" },
  { id: "pharmacy", label: "Pharmacy" },
  { id: "billing", label: "Billing" },
  { id: "documents", label: "Documents", roles: ["Admin", "Receptionist", "Doctor"] },
  { id: "cashbook", label: "Money book", roles: ["Admin"] },
  { id: "expenses", label: "Expenses", roles: ["Admin"] },
  { id: "payroll", label: "Pay staff", roles: ["Admin"] },
  { id: "reports", label: "Reports", roles: ["Admin"] },
  { id: "audit", label: "Users", roles: ["Admin"] },
];
function payTypeOf(t) {
  t = String(t || "SALARIED").toUpperCase();
  if (t === "BOTH") return "BOTH";
  if (t === "COMMISSION") return "COMMISSION";
  return "SALARIED";
}
function payTypeLabel(t) {
  const x = payTypeOf(t);
  if (x === "BOTH") return "Salary + Commission";
  if (x === "COMMISSION") return "Commission only";
  return "Salary only";
}
function payTypeTag(d) {
  const t = payTypeOf(d.employment_type || d.type);
  if (t === "BOTH") return `<span class="tag ok">Salary + Commission</span><div class="muted">${rs(d.base_monthly_salary || d.base || d.salary)} + ${d.commission_percentage || d.commission || 0}%</div>`;
  if (t === "COMMISSION") return `<span class="tag warn">Commission ${d.commission_percentage || d.commission || 0}%</span>`;
  return `<span class="tag info">Salary ${rs(d.base_monthly_salary || d.base || d.salary)}</span>`;
}

let SERVER_DOWN = false;
function setServerDown(down) {
  if (down === SERVER_DOWN) return;
  SERVER_DOWN = down;
  const b = document.getElementById("netBanner");
  if (b) b.hidden = !down;
}
async function api(path, method = "GET", body) {
  let res;
  try {
    res = await fetch("/api" + path, {
      method,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + TOKEN },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (_) {
    setServerDown(true);
    const err = new Error("Cannot reach the server. Make sure the HMS server is running (start.bat), then retry.");
    err.offline = true;
    throw err;
  }
  setServerDown(false);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { logout(); throw new Error(data.error || "Unauthorized"); }
  if (!res.ok) throw new Error(data.error || "Request failed");
  return data;
}
function toast(msg, bad) {
  const t = $("#toast");
  t.textContent = msg; t.style.background = bad ? "#900" : "#333"; t.style.display = "block";
  clearTimeout(t._x); t._x = setTimeout(() => t.style.display = "none", 3000);
}

/* ---------- auth ---------- */
async function login() {
  try {
    const data = await api("/login", "POST", { username: $("#username").value.trim(), password: $("#password").value });
    TOKEN = data.token; USER = data.user;
    localStorage.setItem("token", TOKEN); localStorage.setItem("user", JSON.stringify(USER));
    startApp();
  } catch (e) { $("#loginErr").textContent = e.message; $("#loginErr").style.display = "block"; }
}
function logout() {
  TOKEN = ""; USER = null;
  localStorage.removeItem("token"); localStorage.removeItem("user");
  $("#appView").style.display = "none"; $("#loginView").style.display = "flex";
}
function startApp() {
  $("#loginView").style.display = "none"; $("#appView").style.display = "block";
  $("#userName").textContent = USER.full_name || USER.username; $("#userRole").textContent = USER.role;
  const nav = $("#nav");
  nav.innerHTML = TABS.filter(t => !t.roles || t.roles.includes(USER.role))
    .map(t => `<button data-page="${t.id}" class="${t.id === PAGE ? "active" : ""}">${t.label}</button>`).join("");
  if (!TABS.find(t => t.id === PAGE && (!t.roles || t.roles.includes(USER.role)))) PAGE = "dashboard";
  nav.onclick = e => { const b = e.target.closest("button[data-page]"); if (b) go(b.dataset.page); };
  go(PAGE);
}
$("#password").addEventListener("keydown", e => e.key === "Enter" && login());
$("#username").addEventListener("keydown", e => e.key === "Enter" && $("#password").focus());
function go(page) {
  PAGE = page;
  document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  render();
}

/* ---------- modal ---------- */
function openModal(title, html, buttons) {
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = html;
  $("#modalActions").innerHTML = (buttons || []).map((b, i) =>
    `<button id="mb${i}" class="${b.cls || ""}">${b.label}</button>`).join("");
  (buttons || []).forEach((b, i) => { $("#mb" + i).onclick = b.fn; });
  $("#overlay").classList.add("open");
}
function closeModal() { $("#overlay").classList.remove("open"); $("#modalBody").innerHTML = ""; const m = document.querySelector(".modal"); if (m) m.classList.remove("wide"); }
$("#overlay").addEventListener("click", e => { if (e.target.id === "overlay") closeModal(); });
const val = id => { const el = $("#" + id); return el ? el.value.trim() : ""; };
const sel = (arr, key, label, cur) => arr.map(o => `<option value="${o[key]}" ${String(o[key]) === String(cur) ? "selected" : ""}>${esc(o[label])}</option>`).join("");

async function render() {
  const el = $("#page");
  el.innerHTML = `<div class="empty">Loading...</div>`;
  try {
    const P = {
      dashboard: viewDashboard, patients: viewPatients, doctors: viewDoctors, staff: viewStaff,
      visits: viewVisits, pharmacy: viewPharmacy,
      billing: viewBilling, cashbook: viewCashbook, expenses: viewExpenses,
      documents: viewDocuments,
      payroll: viewPayroll, reports: viewReports, audit: viewAudit,
    };
    await P[PAGE]();
  } catch (e) { el.innerHTML = `<div class="empty">Error: ${esc(e.message)}</div>`; }
}
const set = (h) => { $("#page").innerHTML = h; };

/* ================= DASHBOARD ================= */
async function viewDashboard() {
  const d = await api("/dashboard");
  const quickActions = [
    canSee("patients") && USER.role !== "Doctor" ? `<button class="quick-action" onclick="patientForm()"><b>Register patient</b><span>Create a new patient file</span></button>` : "",
    canSee("appointments") ? `<button class="quick-action" onclick="quickVisit()"><b>New visit</b><span>Patient and appointment together</span></button>` : "",
    canAdmWrite() ? `<button class="quick-action" onclick="admitForm()"><b>Admit patient</b><span>Record hospital entry; discharge later records exit</span></button>` : "",
    canSee("billing") ? `<button class="quick-action" onclick="newInvoice()"><b>Make a bill</b><span>Collect payment and print receipt</span></button>` : "",
    canSee("billing") ? `<button class="quick-action" onclick="serviceInvoice()"><b>Service / injection</b><span>Dressing, injection or BP check by nurse or doctor</span></button>` : "",
    canSee("documents") ? `<button class="quick-action" onclick="go('documents')"><b>Print a document</b><span>Consent forms, discharge slip, letters</span></button>` : "",
    canSee("records") ? `<button class="quick-action" onclick="go('visits')"><b>Visits &amp; notes</b><span>Write diagnosis and prescription on a visit</span></button>` : "",
    canSee("pharmacy") ? `<button class="quick-action" onclick="go('pharmacy')"><b>Open pharmacy</b><span>Check stock and sell medicine</span></button>` : "",
    USER.role === "Admin" ? `<button class="quick-action" onclick="go('staff')"><b>Staff</b><span>Nurses, dispensers and other employees</span></button>` : "",
    USER.role === "Admin" ? `<button class="quick-action" onclick="go('payroll')"><b>Pay staff</b><span>Salary and doctor commission</span></button>` : "",
  ].filter(Boolean).join("");
  set(`
  <div class="page-head"><div><h2>Home</h2><p>Welcome, ${esc(USER.full_name || USER.username)} — ${esc(USER.role)}</p></div>
  </div>
  <div class="help"><b>Simple flow:</b> Register patient → New visit → Write the doctor's note → Make a bill. If the patient stays, click <b>Admit</b> on the visit and later <b>Discharge</b> to record the exit time.</div>
  <div class="quick-actions">${quickActions}</div>
  <div class="stats">
    ${USER.role === "Admin" ? `<div class="stat"><div class="lbl">Cash in hand</div><div class="num ${d.cashBalance < 0 ? "red" : ""}">${rs(d.cashBalance)}</div></div>
      <div class="stat"><div class="lbl">Received today</div><div class="num green">${rs(d.todayReceived)}</div></div>
      <div class="stat"><div class="lbl">Paid today</div><div class="num red">${rs(d.todayPaid)}</div></div>` : ""}
    <div class="stat"><div class="lbl">Patients</div><div class="num">${d.patients}</div></div>
    <div class="stat"><div class="lbl">Today's visits</div><div class="num">${d.todayAppointments} <span style="font-size:13px;color:#777">(${d.pendingAppointments} waiting)</span></div></div>
    ${canSee("admissions") ? `<div class="stat"><div class="lbl">Admitted now</div><div class="num ${d.admittedNow ? "" : ""}">${d.admittedNow} <span style="font-size:13px;color:#777">(${d.admittedToday} in today)</span></div></div>` : ""}
    ${canSee("billing") ? `<div class="stat"><div class="lbl">Bills not paid</div><div class="num ${d.unpaidAmount > 0 ? "red" : ""}">${d.unpaidInvoices} <span style="font-size:13px;color:#777">${rs(d.unpaidAmount)}</span></div></div>` : ""}
    ${canSee("pharmacy") ? `<div class="stat"><div class="lbl">Medicine alerts</div><div class="num ${d.lowStock ? "red" : ""}">${d.lowStock} low · ${d.expiringSoon} expiring</div></div>` : ""}
  </div>
  <div class="two">
    <div class="panel"><h3>Recent Appointments</h3>
      <table><thead><tr><th>Token</th><th>Patient</th><th>Doctor</th><th>Time</th><th>Status</th></tr></thead><tbody>
      ${d.recent.map(a => `<tr><td><b>#${a.token}</b></td><td>${esc(a.patient_name)}</td><td>${esc(a.doctor_name)}</td>
        <td>${esc(a.time || "")}</td><td><span class="tag ${a.status === "Completed" ? "ok" : a.status === "Cancelled" ? "bad" : "info"}">${esc(a.status)}</span></td></tr>`).join("") || `<tr><td colspan="5" class="empty">None</td></tr>`}
      </tbody></table></div>
    <div class="panel"><h3>Today's Cash Movement</h3>
      <table><thead><tr><th>Particulars</th><th class="right">In</th><th class="right">Out</th></tr></thead><tbody>
      ${d.recentLedger.map(e => `<tr><td>${esc(e.particulars)}</td><td class="right">${e.received ? rs(e.received) : ""}</td><td class="right">${e.paid ? rs(e.paid) : ""}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">No movement today</td></tr>`}
      </tbody></table></div>
  </div>
  ${canSee("admissions") && d.admitted.length ? `<div class="panel" style="margin-top:14px">
    <h3>Currently admitted — entry / exit</h3>
    <table><thead><tr><th>Patient</th><th>Entry</th><th>Stay</th><th>Ward / bed</th><th>Doctor</th><th></th></tr></thead><tbody>
    ${d.admitted.map(a => `<tr>
      <td><b>${esc(a.patient_name)}</b><div class="muted">${esc(a.mrn)}${a.patient_contact ? " · " + esc(a.patient_contact) : ""}</div></td>
      <td>${fmtDT(a.admission_at)}</td>
      <td><span class="tag warn">Day ${a.dayNumber}</span>${a.expected_days ? `<div class="muted">Expected ${a.expected_days} day(s)</div>` : ""}</td>
      <td>${esc([a.ward, a.bed].filter(Boolean).join(" / ") || "-")}</td>
      <td>${esc(a.doctor_name || "-")}</td>
      <td><button class="small okb" onclick="dischargeForm(${a.id})">Discharge</button></td>
    </tr>`).join("")}
    </tbody></table>
    <div style="margin-top:10px"><button class="small info" onclick="go('visits')">Open visits &amp; stays</button></div>
  </div>` : ""}`);
}
function canSee(res) {
  const P = { Admin: "*", Receptionist: { billing: 1, patients: 1, doctors: 1, appointments: 1, admissions: 1, documents: 1 }, Pharmacist: { billing: 1, pharmacy: 1, patients: 1, admissions: 1 }, Doctor: { records: 1, patients: 1, appointments: 1, admissions: 1, documents: 1 } }[USER.role];
  return P === "*" || P[res];
}

/* ================= PATIENTS ================= */
async function viewPatients() {
  const [patients, active] = await Promise.all([api("/patients"), api("/admissions?status=Admitted")]);
  C.patients = patients;
  C.activeAdmissions = active;
  const activeBy = Object.fromEntries(active.map(a => [a.patient_id, a]));
  set(`
  <div class="page-head"><div><h2>Patients</h2><p>${C.patients.length} registered — each gets an automatic file number (MRN)</p></div>
    <div style="display:flex;gap:8px">
      <input class="search" placeholder="Search name / MRN / CNIC / phone / address..." oninput="filterTable(this,'ptbl')"/>
      ${USER.role !== "Doctor" ? `<button class="btn-main" style="width:auto;padding:7px 14px" onclick="patientForm()">+ New patient</button>` : ""}</div></div>
  <div class="help">A patient who stays in the hospital gets an <b>Admitted</b> tag. Use <b>Admit</b> to record entry and the <b>Admissions</b> page to record exit.</div>
  <div class="panel" style="padding:0">
    <table id="ptbl"><thead><tr><th>MRN</th><th>Name</th><th>CNIC</th><th>Age/Gender</th><th>Contact</th><th>Blood</th><th>History</th><th></th></tr></thead><tbody>
    ${C.patients.map(p => {
      const stay = activeBy[p.id];
      return `<tr>
      <td><b>${esc(p.mrn)}</b></td>
      <td><b>${esc(p.full_name)}</b>
        ${p.relation_type || p.relation_name ? `<div class="muted" style="font-size:11px">${esc([p.relation_type, p.relation_name].filter(Boolean).join(" "))}</div>` : ""}
        ${stay ? `<div><span class="tag warn">Admitted · Day ${stay.dayNumber}</span></div>` : ""}</td>
      <td class="muted">${esc(p.cnic || "-")}</td><td>${p.age || "-"} / ${esc(p.gender || "-")}</td>
      <td>${esc(p.contact || "-")}${p.address ? `<div class="muted" style="font-size:11px">${esc(p.address)}</div>` : ""}</td><td>${esc(p.blood_group || "-")}</td>
      <td class="muted">${esc((p.medical_history || "-").slice(0, 40))}</td>
      <td class="row-actions">
        <button class="small info" onclick="patientHistory(${p.id})">History</button>
        ${canSee("admissions") ? (stay
          ? `<button class="small info" onclick="go('visits')">Stay</button>`
          : (canAdmWrite() ? `<button class="small okb" onclick="admitForm(${p.id})">Admit</button>` : "")) : ""}
        <button class="small info" onclick="patientDocs(${p.id})">Forms</button>
        ${USER.role !== "Doctor" ? `<button class="small info" onclick="patientForm(${p.id})">Edit</button>` : ""}
        ${canSee("billing") ? `<button class="small okb" onclick="newInvoice(${p.id})">Bill</button>` : ""}
        ${USER.role !== "Doctor" ? delBtn(`/patients/${p.id}`, `Delete ${p.full_name} (${p.mrn})? ALL their appointments, medical records and invoices will also be deleted. This cannot be undone.`) : ""}
      </td></tr>`;
    }).join("") || `<tr><td colspan="8" class="empty">No patients</td></tr>`}
    </tbody></table></div>`);
}
function patientForm(id) {
  const p = id ? C.patients.find(x => x.id === id) : {};
  openModal(id ? "Edit Patient - " + p.mrn : "Register New Patient", `
    <div class="form-grid">
      <div class="field full"><label>Full Name *</label><input id="f_name" value="${esc(p.full_name || "")}"/></div>
      <div class="field"><label>Relation</label><select id="f_rel_type">${["", "Son of", "Daughter of", "Wife of", "Husband of", "Father of", "Mother of", "Guardian of"].map(r => `<option ${p.relation_type === r ? "selected" : ""}>${r}</option>`).join("")}</select></div>
      <div class="field"><label>Relation name</label><input id="f_rel_name" value="${esc(p.relation_name || "")}" placeholder="Father / husband / guardian name"/></div>
      <div class="field"><label>Age</label><input id="f_age" type="number" value="${p.age || ""}"/></div>
      <div class="field"><label>Gender</label><select id="f_gender">${["", "Male", "Female", "Other"].map(g => `<option ${p.gender === g ? "selected" : ""}>${g}</option>`).join("")}</select></div>
      <div class="field"><label>Date of Birth</label><input id="f_dob" type="date" value="${esc(p.dob || "")}"/></div>
      <div class="field"><label>Blood Group</label><select id="f_blood">${["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map(b => `<option ${p.blood_group === b ? "selected" : ""}>${b}</option>`).join("")}</select></div>
      <div class="field"><label>Contact Number</label><input id="f_contact" value="${esc(p.contact || "")}" placeholder="03XX..."/></div>
      <div class="field"><label>CNIC</label><input id="f_cnic" value="${esc(p.cnic || "")}" placeholder="optional — 12345-1234567-1"/></div>
      <div class="field"><label>Emergency Contact</label><input id="f_emg" value="${esc(p.emergency_contact || "")}"/></div>
      <div class="field full"><label>Address</label><textarea id="f_addr" style="min-height:56px" placeholder="House / street, area, city">${esc(p.address || "")}</textarea></div>
      <div class="field full"><label>Medical History</label><textarea id="f_hist">${esc(p.medical_history || "")}</textarea></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save", cls: "btn-main", fn: async () => {
        try {
          if (!val("f_name")) { toast("Patient name is required", true); return; }
          let cnic = "";
          if (String(val("f_cnic")).trim()) { cnic = askCnic("f_cnic"); if (!cnic) return; }
          const body = { full_name: val("f_name"), age: val("f_age") ? Number(val("f_age")) : null, gender: val("f_gender"), dob: val("f_dob"), blood_group: val("f_blood"), contact: val("f_contact"), cnic, emergency_contact: val("f_emg"), medical_history: val("f_hist"), relation_type: val("f_rel_type"), relation_name: val("f_rel_name"), address: val("f_addr") };
          await api(id ? `/patients/${id}` : "/patients", id ? "PUT" : "POST", body);
          closeModal(); toast("Saved"); viewPatients();
        } catch (e) { toast(e.message, true); }
      } }]);
}
async function patientHistory(id) {
  const h = await api(`/patients/${id}/history`);
  const p = h.patient;
  openModal(`Patient History - ${p.full_name} (${p.mrn})`, `
    <p class="muted" style="margin-bottom:10px">Age ${p.age || "-"} | ${esc(p.gender || "-")} | Blood ${esc(p.blood_group || "-")} | Contact ${esc(p.contact || "-")}${p.cnic ? " | CNIC " + esc(p.cnic) : ""}${p.relation_type || p.relation_name ? " | " + esc([p.relation_type, p.relation_name].filter(Boolean).join(" ")) : ""}</p>
    ${p.address ? `<p class="muted" style="margin-bottom:10px"><b>Address:</b> ${esc(p.address)}</p>` : ""}
    <p style="margin-bottom:12px"><b>Medical History:</b> ${esc(p.medical_history || "None recorded")}</p>
    <div class="panel" style="margin-top:0"><h3>Visits / EHR Records</h3>
      ${h.records.map(r => `<div style="border-bottom:1px solid #ddd;padding:6px 0">
        <b>${esc(r.diagnosis)}</b> <span class="muted">- ${esc(r.doctor_name || "N/A")} | ${esc((r.created_at || "").slice(0, 10))}</span><br/>
        <span class="muted">Rx: ${esc(r.prescription || "-")}<br/>Labs: ${esc(r.lab_reports || "-")} | Notes: ${esc(r.treatment_notes || "-")}</span></div>`).join("") || `<div class="empty">No records</div>`}
    </div>
    <div class="panel"><h3>Appointments</h3>
      <table><thead><tr><th>Date</th><th>Token</th><th>Doctor</th><th>Reason</th><th>Status</th></tr></thead><tbody>
      ${h.appointments.map(a => `<tr><td>${esc(a.date)}</td><td>#${a.token}</td><td>${esc(a.doctor_name)}</td><td>${esc(a.reason || "-")}</td><td>${esc(a.status)}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">None</td></tr>`}
      </tbody></table></div>
    <div class="panel"><h3>Hospital stays (entry / exit)</h3>
      <table><thead><tr><th>Entry</th><th>Exit</th><th>Stay</th><th>Ward / bed</th><th>Doctor</th><th>Status</th></tr></thead><tbody>
      ${(h.admissions || []).map(a => `<tr>
        <td>${fmtDT(a.admission_at)}</td>
        <td>${a.discharge_at ? fmtDT(a.discharge_at) : "-"}</td>
        <td>${a.status === "Admitted" ? `<span class="tag warn">Day ${a.dayNumber}</span>` : `<b>${a.stayDays} day(s)</b>`}</td>
        <td>${esc([a.ward, a.bed].filter(Boolean).join(" / ") || "-")}</td>
        <td>${esc(a.doctor_name || "-")}</td>
        <td><span class="tag ${a.status === "Admitted" ? "warn" : "ok"}">${esc(a.status)}</span></td>
      </tr>`).join("") || `<tr><td colspan="6" class="empty">No hospital stays recorded</td></tr>`}
      </tbody></table></div>
    <div class="panel"><h3>Invoices</h3>
      <table><thead><tr><th>No</th><th>Date</th><th>Total</th><th>Status</th></tr></thead><tbody>
      ${h.invoices.map(i => `<tr><td>${esc(i.invoice_no)}</td><td>${esc((i.created_at || "").slice(0, 10))}</td><td>${rs(i.total)}</td><td>${esc(i.status)}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">None</td></tr>`}
      </tbody></table></div>`,
    [{ label: "Close", fn: closeModal },
     { label: "Print forms", cls: "btn-main", fn: () => { closeModal(); patientDocs(id); } }]);
}

/* ================= DOCTORS ================= */
async function viewDoctors() {
  C.doctors = await api("/doctors");
  const rep = USER.role === "Admin" ? await api(`/reports/commissions?month=${thisMonth()}`) : null;
  const byId = rep ? Object.fromEntries(rep.doctors.map(d => [d.id, d])) : {};
  set(`
  <div class="page-head"><div><h2>Doctors</h2><p>Doctor list and payment setup</p></div>
    ${USER.role === "Admin" ? `<button class="btn-main" style="width:auto;padding:7px 14px" onclick="doctorForm()">+ New doctor</button>` : ""}</div>
  ${USER.role === "Admin" ? `<div class="help"><b>How doctor pay works</b><br/>
    <b>Salary only</b> — hospital keeps OPD/procedure money; doctor is paid a fixed monthly amount.<br/>
    <b>Commission only</b> — doctor is paid a % of their paid OPD and procedure bills (no monthly salary).<br/>
    <b>Salary + Commission</b> — doctor gets both the monthly salary and the % share.</div>` : ""}
  <div class="panel" style="padding:0">
    <table><thead><tr><th>Name</th><th>Specialization</th><th>How they are paid</th><th>OPD fee</th><th>Hours</th>
      ${rep ? `<th class="right">This month billed</th><th class="right">Still to pay</th>` : ""}<th></th></tr></thead><tbody>
    ${C.doctors.map(d => {
      const r = byId[d.id] || {};
      return `<tr>
      <td><b>${esc(d.full_name)}</b><div class="muted">${esc(d.license_no || "")}${d.cnic ? " · CNIC " + esc(d.cnic) : ""}</div></td>
      <td>${esc(d.specialization || "-")}</td>
      <td>${payTypeTag(d)}</td>
      <td>${rs(d.opd_fee)}</td><td class="muted">${esc(d.consultation_hours || "-")}</td>
      ${rep ? `<td class="right">${rs((r.opd_rev || 0) + (r.proc_rev || 0))}</td><td class="right"><b>${rs(r.pending || 0)}</b></td>` : ""}
      <td class="row-actions">${USER.role === "Admin" ? `<button class="small info" onclick="personHistory('Doctor',${d.id})">Payment history</button>
        <button class="small info" onclick="doctorForm(${d.id})">Edit</button>
        ${delBtn(`/doctors/${d.id}`, `Delete ${d.full_name}? Only possible if they have no appointments or medical records.`)}` : ""}</td></tr>`;
    }).join("")}
    </tbody></table></div>`);
}
function doctorForm(id) {
  const d = id ? C.doctors.find(x => x.id === id) : { employment_type: "SALARIED" };
  const t = payTypeOf(d.employment_type);
  openModal(id ? "Edit doctor" : "Add doctor", `
    <div class="form-grid">
      <div class="field full"><label>Full name *</label><input id="f_name" value="${esc(d.full_name || "")}" placeholder="Dr ..."/></div>
      <div class="field"><label>Specialization</label><input id="f_spec" value="${esc(d.specialization || "")}"/></div>
      <div class="field"><label>License no (PMC)</label><input id="f_lic" value="${esc(d.license_no || "")}"/></div>
      <div class="field"><label>CNIC *</label><input id="f_cnic" value="${esc(d.cnic || "")}" placeholder="12345-1234567-1" required/></div>
      <div class="field full"><label>How is this doctor paid? *</label><select id="f_type" onchange="toggleContract()">
        <option value="SALARIED" ${t === "SALARIED" ? "selected" : ""}>Salary only — fixed monthly amount</option>
        <option value="COMMISSION" ${t === "COMMISSION" ? "selected" : ""}>Commission only — % of OPD and procedures</option>
        <option value="BOTH" ${t === "BOTH" ? "selected" : ""}>Salary + Commission — monthly amount plus %</option></select></div>
      <div class="field"><label>OPD fee charged to patient (Rs)</label><input id="f_fee" type="number" value="${d.opd_fee ?? 1000}"/></div>
      <div class="field" id="w_sal"><label>Monthly salary (Rs)</label><input id="f_sal" type="number" min="0" step="1" value="${d.base_monthly_salary ?? ""}"/></div>
      <div class="field" id="w_com"><label>Doctor's share % of paid OPD/procedures</label><input id="f_com" type="number" min="0" max="100" step="0.01" value="${d.commission_percentage ?? 67}"/></div>
      <div class="field full"><label>Consultation hours</label><input id="f_hours" value="${esc(d.consultation_hours || "")}" placeholder="Mon-Sat 10:00-15:00"/></div>
    </div>
    <p class="muted" id="typeHint" style="margin-top:8px"></p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save", cls: "btn-main", fn: async () => {
        try {
          const type = val("f_type");
          if (!val("f_name")) { toast("Name is required", true); return; }
          const cnic = askCnic("f_cnic");
          if (!cnic) return;
          await api(id ? `/doctors/${id}` : "/doctors", id ? "PUT" : "POST", {
            full_name: val("f_name"), specialization: val("f_spec"), license_no: val("f_lic"), cnic: cnic,
            employment_type: type, opd_fee: Number(val("f_fee") || 0),
            base_monthly_salary: (type === "SALARIED" || type === "BOTH") ? Number(val("f_sal") || 0) : null,
            commission_percentage: (type === "COMMISSION" || type === "BOTH") ? Number(val("f_com") || 0) : null,
            consultation_hours: val("f_hours"),
          });
          closeModal(); toast("Saved"); viewDoctors();
        } catch (e) { toast(e.message, true); }
      } }]);
  toggleContract();
}
function toggleContract() {
  const t = val("f_type");
  if ($("#w_sal")) $("#w_sal").style.display = (t === "SALARIED" || t === "BOTH") ? "" : "none";
  if ($("#w_com")) $("#w_com").style.display = (t === "COMMISSION" || t === "BOTH") ? "" : "none";
  const hint = {
    SALARIED: "Hospital keeps OPD and procedure income. Pay this doctor a fixed salary each month from Salaries.",
    COMMISSION: "No monthly salary. Doctor's due amount is their % of paid OPD and procedure bills this month.",
    BOTH: "Doctor gets the monthly salary PLUS their % of paid OPD and procedure bills this month.",
  }[t] || "";
  if ($("#typeHint")) $("#typeHint").textContent = hint;
}

/* ================= STAFF ================= */
async function viewStaff() {
  C.staff = await api("/staff");
  const totalSal = C.staff.reduce((s, x) => s + Number(x.basic_salary || 0), 0);
  const withSal = C.staff.filter(x => Number(x.basic_salary || 0) > 0).length;
  set(`
  <div class="page-head"><div><h2>Staff</h2><p>${C.staff.length} employees — nurses, dispensers, lab, admin and support</p></div>
    <div style="display:flex;gap:8px;align-items:center">
      <input class="search" placeholder="Search name / job title..." oninput="filterTable(this,'stbl')"/>
      <button class="btn-main" style="width:auto;padding:7px 14px" onclick="staffForm()">+ New staff</button>
    </div></div>
  <div class="help">Staff members can be chosen under <b>Performed by</b> when you bill a service or injection. Their salary is paid from <b>Pay staff</b>.</div>
  <div class="stats" style="margin-bottom:14px">
    <div class="stat"><div class="lbl">Staff members</div><div class="num">${C.staff.length}</div></div>
    <div class="stat"><div class="lbl">Monthly salary total</div><div class="num">${rs(totalSal)}</div></div>
    <div class="stat"><div class="lbl">On salary</div><div class="num">${withSal}</div></div>
  </div>
  <div class="panel" style="padding:0">
    <table id="stbl"><thead><tr><th>Name</th><th>CNIC</th><th>Job title</th><th class="right">Monthly salary</th><th>Joining date</th><th></th></tr></thead><tbody>
    ${C.staff.map(s => `<tr>
      <td><b>${esc(s.full_name)}</b></td>
      <td class="muted">${esc(s.cnic || "-")}</td>
      <td>${esc(s.designation || "-")}</td>
      <td class="right">${rs(s.basic_salary)}</td>
      <td>${esc(s.joining_date || "-")}</td>
      <td class="row-actions">
        <button class="small info" onclick="personHistory('Staff',${s.id})">Payment history</button>
        <button class="small info" onclick="staffForm(${s.id})">Edit</button>
        ${delBtn(`/staff/${s.id}`, `Delete ${s.full_name}? Their salary payment records are removed too.`)}
      </td></tr>`).join("") || `<tr><td colspan="6" class="empty">No staff yet — click + New staff</td></tr>`}
    </tbody></table></div>`);
}
function staffForm(id) {
  const fromPayroll = id ? (C.payroll && (C.payroll.rows || []).find(x => x.etype === "Staff" && x.id === id)) : null;
  const fromStaff = id ? (C.staff || []).find(x => x.id === id) : null;
  const s = (id && (PAGE === "payroll" ? fromPayroll : (fromStaff || fromPayroll))) || {};
  openModal(id ? "Edit staff" : "Add staff", `
    <div class="form-grid">
      <div class="field full"><label>Full name *</label><input id="f_name" value="${esc(s.full_name || s.name || "")}"/></div>
      <div class="field"><label>CNIC *</label><input id="f_cnic" value="${esc(s.cnic || "")}" placeholder="12345-1234567-1" required/></div>
      <div class="field"><label>Job title</label><input id="f_des" value="${esc(s.designation || "")}" placeholder="e.g. LHV, Nurse, Dispenser"/></div>
      <div class="field"><label>Monthly salary (Rs)</label><input id="f_sal" type="number" value="${s.basic_salary ?? s.basic ?? ""}"/></div>
      <div class="field full"><label>Joining date</label><input id="f_join" type="date" value="${esc(s.joining_date || "")}"/></div>
    </div>
    <p class="muted">This person can be selected as the performer of a service or injection in Billing.</p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save", cls: "btn-main", fn: async () => {
        try {
          if (!val("f_name")) { toast("Name is required", true); return; }
          const cnic = askCnic("f_cnic");
          if (!cnic) return;
          await api(id ? `/staff/${id}` : "/staff", id ? "PUT" : "POST", {
            full_name: val("f_name"), designation: val("f_des"), cnic: cnic,
            basic_salary: Number(val("f_sal") || 0), joining_date: val("f_join"),
          });
          C.staffList = null;
          closeModal(); toast("Saved");
          if (PAGE === "staff") viewStaff(); else if (PAGE === "payroll") viewPayroll(); else render();
        } catch (e) { toast(e.message, true); }
      } }]);
}

/* Old entry point kept as an alias: visits live on the combined Visits page. */
async function viewAppointments() { return viewVisits(); }
function apptForm() {
  const docOpts = C.doctors.map(d => `<option value="${d.id}">${esc(d.full_name)} — OPD ${rs(d.opd_fee)}</option>`).join("");
  openModal("Book appointment", `
    <div class="form-grid">
      <div class="field full"><label>Patient *</label><select id="f_pid">${sel(C.patients, "id", "full_name")}</select></div>
      <div class="field full"><label>Doctor *</label><select id="f_did">${docOpts}</select></div>
      <div class="field"><label>Date *</label><input id="f_date" type="date" value="${todayStr()}"/></div>
      <div class="field"><label>Time</label><input id="f_time" type="time" value="${nowTime()}"/></div>
      <div class="field full"><label>Reason for visit</label><input id="f_reason" placeholder="e.g. Fever, follow-up"/></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Book", cls: "btn-main", fn: async () => {
        try {
          const r = await api("/appointments", "POST", { patient_id: Number(val("f_pid")), doctor_id: Number(val("f_did")), date: val("f_date"), time: val("f_time"), reason: val("f_reason") });
          closeModal(); toast("Booked. Token #" + r.token); viewVisits();
        } catch (e) { toast(e.message, true); }
      } }]);
}
async function quickVisit() {
  if (!C.patients || !C.doctors) {
    [C.patients, C.doctors] = await Promise.all([api("/patients"), api("/doctors")]);
  }
  const patientOptions = [`<option value="">+ New patient</option>`]
    .concat((C.patients || []).map(p => `<option value="${p.id}">${esc(p.full_name)} — ${esc(p.mrn)}</option>`)).join("");
  const doctorOptions = (C.doctors || []).map(d => `<option value="${d.id}">${esc(d.full_name)} — ${rs(d.opd_fee)}</option>`).join("");
  openModal("New visit", `
    <div class="help" style="margin-top:0">Enter the patient and visit details here. You do not need to open another screen.</div>
    <div class="form-grid">
      <div class="field full"><label>Patient</label><select id="q_patient" onchange="toggleQuickPatient()">${patientOptions}</select></div>
      <div id="q_new_patient" class="form-grid full" style="padding:0">
        <div class="field full"><label>Patient name *</label><input id="q_name" placeholder="Full name"/></div>
        <div class="field full"><label>CNIC</label><input id="q_cnic" placeholder="optional — 12345-1234567-1"/></div>
        <div class="field"><label>Age</label><input id="q_age" type="number" min="0"/></div>
        <div class="field"><label>Gender</label><select id="q_gender"><option value="">- choose -</option><option>Male</option><option>Female</option><option>Other</option></select></div>
        <div class="field full"><label>Phone</label><input id="q_contact" placeholder="03XX..."/></div>
      </div>
      <div class="field full"><label>Doctor *</label><select id="q_doctor">${doctorOptions}</select></div>
      <div class="field"><label>Date *</label><input id="q_date" type="date" value="${todayStr()}"/></div>
      <div class="field"><label>Time</label><input id="q_time" type="time" value="${nowTime()}"/></div>
      <div class="field full"><label>Reason for visit</label><input id="q_reason" placeholder="e.g. Fever, follow-up"/></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save visit", cls: "btn-main", fn: async () => {
        try {
          const isNew = !val("q_patient");
          let cnic = "";
          if (isNew && String(val("q_cnic")).trim()) { cnic = askCnic("q_cnic"); if (!cnic) return; }
          const r = await api("/quick-visit", "POST", {
            patient_id: val("q_patient") ? Number(val("q_patient")) : null,
            full_name: val("q_name"), age: val("q_age"), gender: val("q_gender"), contact: val("q_contact"), cnic,
            doctor_id: Number(val("q_doctor")), date: val("q_date"), time: val("q_time"), reason: val("q_reason"),
          });
          closeModal(); toast("Visit saved. Token #" + r.token); viewVisits();
        } catch (e) { toast(e.message, true); }
      } }]);
  toggleQuickPatient();
}
function toggleQuickPatient() {
  const isNew = !val("q_patient");
  if ($("#q_new_patient")) $("#q_new_patient").style.display = isNew ? "grid" : "none";
}
async function apptStatus(id, status) {
  try {
    const r = await api(`/appointments/${id}`, "PUT", { status });
    toast(r.invoice ? `Visit completed. ${r.invoice.invoice_no} is ready for payment.` : "Updated");
    viewVisits();
  } catch (e) { toast(e.message, true); }
}
function billAppointment(id) {
  const a = C.appointments.find(x => x.id === id);
  newInvoice(a.patient_id, [{ item_type: "Consultation", description: "OPD - " + a.doctor_name, qty: 1, unit_price: a.opd_fee, doctor_id: a.doctor_id }], id);
}

/* ================= ADMISSIONS (ENTRY / EXIT) ================= */
let ADM_FILTER = "Admitted";
let VISIT_SCOPE = "today";
let ADMIT_OPTIONS = [];
let ADMIT_APPT_ID = null;
const ADM_WARDS = ["General", "Private", "Semi-private", "ICU", "Maternity", "Surgical", "Other"];
/* Suggested ward rent per day. The clerk can change it in the form; the
   amount is remembered on this PC so the next admission starts with it. */
const ADM_RENT = { General: 2000, "Semi-private": 3500, Private: 6000, ICU: 10000, Maternity: 3000, Surgical: 4000 };
function lastRent() {
  const n = Number(localStorage.getItem("hms_rent_last") || 0);
  return n > 0 ? n : "";
}
function rememberRent(v) {
  const n = Number(v || 0);
  if (n > 0) localStorage.setItem("hms_rent_last", String(n));
}
function wardRentFill() {
  const el = $("#f_rate");
  if (!el) return;
  const w = val("f_ward");
  const suggested = ADM_RENT[w];
  if (suggested) { el.value = suggested; rememberRent(suggested); }
}
function canAdmWrite() { return USER.role === "Admin" || USER.role === "Receptionist"; }
function localInputNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const o = {};
  for (const p of parts) o[p.type] = p.value;
  return `${o.year}-${o.month}-${o.day}T${o.hour === "24" ? "00" : o.hour}:${o.minute}`;
}
function dtInput(s) { return String(s || "").replace(" ", "T").slice(0, 16); }
function fmtDate(s) {
  if (!s) return "-";
  const d = new Date(String(s).slice(0, 10) + "T00:00");
  return isNaN(d) ? esc(s) : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
function fmtDT(s) {
  if (!s) return "-";
  const d = new Date(String(s).replace(" ", "T"));
  return isNaN(d) ? esc(s) : d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
async function viewVisits() {
  const [rows, appts, patients, doctors, records] = await Promise.all([
    api("/admissions"),
    canSee("appointments") ? api("/appointments") : Promise.resolve([]),
    canSee("patients") ? api("/patients") : Promise.resolve([]),
    canSee("doctors") ? api("/doctors") : Promise.resolve([]),
    canSee("records") ? api("/records") : Promise.resolve([]),
  ]);
  C.appointments = appts; C.patients = patients; C.doctors = doctors; C.records = records;
  const admitted = rows.filter(r => r.status === "Admitted");
  const discharged = rows.filter(r => r.status === "Discharged");
  C.admissions = { all: rows, admitted, discharged };
  const today = localInputNow().slice(0, 10);
  const inToday = rows.filter(r => String(r.admission_at || "").slice(0, 10) === today).length;
  const outToday = discharged.filter(r => String(r.discharge_at || "").slice(0, 10) === today).length;
  const avg = discharged.length ? discharged.reduce((s, a) => s + Number(a.stayDays || 0), 0) / discharged.length : 0;
  const list = ADM_FILTER === "Admitted" ? admitted : discharged;

  const todaysVisits = appts.filter(v => String(v.date || "").slice(0, 10) === today);
  const visits = VISIT_SCOPE === "all" ? appts : todaysVisits;
  const waiting = todaysVisits.filter(v => v.status === "Pending").length;
  const activeByPatient = Object.fromEntries(admitted.map(a => [a.patient_id, a]));
  const tokenByAppt = Object.fromEntries(appts.map(v => [v.id, v.token]));
  const notesByAppt = {};
  for (const r of records) if (r.appointment_id) (notesByAppt[r.appointment_id] = notesByAppt[r.appointment_id] || []).push(r);

  const visitRows = visits.map(v => {
    const stay = activeByPatient[v.patient_id];
    const notes = notesByAppt[v.id] || [];
    const canWriteVisit = USER.role === "Admin" || USER.role === "Receptionist";
    return `<tr>
      <td><b>#${v.token}</b></td>
      <td>${esc(v.date)}<div class="muted">${esc(v.time || "")}</div></td>
      <td><b>${esc(v.patient_name)}</b><div class="muted">${esc(v.mrn)}</div></td>
      <td>${esc(v.doctor_name)}</td>
      <td class="muted">${esc(v.reason || "-")}</td>
      <td>${notes.length ? `<span class="tag ok">${notes.length} note${notes.length === 1 ? "" : "s"}</span><div class="muted">${esc(notes[0].diagnosis || "").slice(0, 36)}</div>` : `<span class="muted">—</span>`}</td>
      <td><span class="tag ${v.status === "Completed" ? "ok" : v.status === "Cancelled" ? "bad" : "info"}">${esc(v.status)}</span>
        ${stay ? `<div><span class="tag warn">Admitted · Day ${stay.dayNumber}</span></div>` : ""}
        ${v.invoice_status ? `<div class="muted">Bill: ${esc(v.invoice_status)}</div>` : ""}</td>
      <td class="row-actions">
        ${v.status === "Pending" && canWriteVisit ? `<button class="small okb" onclick="apptStatus(${v.id},'Completed')">Done</button>
          <button class="small danger" onclick="apptStatus(${v.id},'Cancelled')">Cancel</button>` : ""}
        ${v.status === "Pending" && canSee("billing") ? `<button class="small info" onclick="billAppointment(${v.id})">Bill OPD</button>` : ""}
        ${v.invoice_status === "Unpaid" && canSee("billing") ? `<button class="small okb" onclick="payInvoice(${v.invoice_id});">Pay</button>` : ""}
        ${canSee("records") ? `<button class="small info" onclick="recordForm(${v.id})">${notes.length ? "Notes (" + notes.length + ")" : "+ Note"}</button>` : ""}
        ${canAdmWrite() && !stay ? `<button class="small okb" onclick="admitForm(${v.patient_id},${v.id})">Admit</button>` : ""}
        ${canWriteVisit ? delBtn(`/appointments/${v.id}`, `Delete visit #${v.token} (${v.patient_name})?`) : ""}
      </td></tr>`;
  }).join("") || `<tr><td colspan="8" class="empty">No visits ${VISIT_SCOPE === "today" ? "today" : ""}. Click <b>+ New visit</b> to add one.</td></tr>`;
  const headers = ADM_FILTER === "Admitted"
    ? ["Patient", "Ward / bed", "Entry (in)", "Stay so far", "Expected exit", "Doctor", ""]
    : ["Patient", "Ward / bed", "Entry (in)", "Exit (out)", "Total stay", "Doctor", ""];
  const body = list.map(a => {
    const patient = `<td><b>${esc(a.patient_name)}</b><div class="muted">${esc(a.mrn)}${a.patient_contact ? " · " + esc(a.patient_contact) : ""}${a.appointment_token ? " · Visit #" + esc(a.appointment_token) : ""}</div></td>`;
    const place = `<td>${esc([a.ward, a.bed].filter(Boolean).join(" / ") || "-")}</td>`;
    const doctor = `<td>${esc(a.doctor_name || "-")}</td>`;
    if (ADM_FILTER === "Admitted") {
      return `<tr>${patient}${place}
        <td>${fmtDT(a.admission_at)}</td>
        <td><span class="tag warn">Day ${a.dayNumber}</span>${a.stayHours ? `<div class="muted">${a.stayHours} hour(s)</div>` : ""}${Number(a.daily_rate) > 0 ? `<div class="muted">Rs ${Number(a.daily_rate).toLocaleString()}/day · ~Rs ${(Number(a.daily_rate) * Number(a.stayDays || 1)).toLocaleString()}</div>` : ""}</td>
        <td>${a.expected_exit ? fmtDate(a.expected_exit) : (a.expected_days ? a.expected_days + " day(s)" : "-")}</td>
        ${doctor}
        <td class="row-actions">
          ${canAdmWrite() ? `<button class="small okb" onclick="dischargeForm(${a.id})">Discharge</button>
          <button class="small info" onclick="admissionEdit(${a.id})">Edit</button>` : ""}
          <button class="small info" onclick="admissionDocs(${a.id},'admission')">Admission form</button>
          ${USER.role === "Admin" ? delBtn(`/admissions/${a.id}`, `Delete this admission record for ${a.patient_name}? The patient history of this stay is removed.`) : ""}
        </td></tr>`;
    }
    return `<tr>${patient}${place}
      <td>${fmtDT(a.admission_at)}</td>
      <td>${fmtDT(a.discharge_at)}</td>
      <td><b>${a.stayDays} day(s)</b><div class="muted">${a.stayHours} hour(s)</div>${Number(a.daily_rate) > 0 ? `<div class="muted">Rs ${(Number(a.daily_rate) * Number(a.stayDays || 1)).toLocaleString()} rent</div>` : ""}</td>
      ${doctor}
      <td class="row-actions">
        <button class="small info" onclick="admissionDocs(${a.id},'discharge')">Discharge slip</button>
        ${canAdmWrite() ? `<button class="small info" onclick="admissionEdit(${a.id})">Edit</button>` : ""}
        ${USER.role === "Admin" ? delBtn(`/admissions/${a.id}`, `Delete this admission record for ${a.patient_name}? The patient history of this stay is removed.`) : ""}
      </td></tr>`;
  }).join("") || `<tr><td colspan="7" class="empty">${ADM_FILTER === "Admitted" ? "No patients are admitted right now." : "No discharged stays yet."}</td></tr>`;
  const canVisitWrite = USER.role === "Admin" || USER.role === "Receptionist";
  const notesRows = records.slice(0, 60).map(r => `<tr>
    <td class="muted">${esc((r.created_at || "").slice(0, 10))}</td>
    <td><b>${esc(r.patient_name)}</b><div class="muted">${esc(r.mrn)}</div></td>
    <td>${r.appointment_id ? `<span class="tag info">Visit #${esc(tokenByAppt[r.appointment_id] || "?")}</span>` : `<span class="muted">—</span>`}</td>
    <td>${esc(r.doctor_name || "-")}</td>
    <td>${esc(r.diagnosis)}</td>
    <td class="muted">${esc(r.prescription || "-")}</td>
    <td class="muted">${esc(r.lab_reports || "-")}</td>
    <td>${(USER.role === "Admin" || USER.role === "Doctor") ? delBtn(`/records/${r.id}`, `Delete this medical note for ${r.patient_name}? EHR deletion is audit-logged.`) : ""}</td>
  </tr>`).join("") || `<tr><td colspan="8" class="empty">No medical notes yet.</td></tr>`;

  set(`
  <div class="page-head"><div><h2>Visits &amp; Medical Notes</h2><p>Patient visit, doctor's note and hospital stay in one place</p></div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      ${canVisitWrite ? `<button class="btn-main" style="width:auto;padding:7px 14px" onclick="quickVisit()">+ New visit</button>` : ""}
      ${canAdmWrite() ? `<button class="btn-main" style="width:auto;padding:7px 14px" onclick="admitForm()">+ Admit patient</button>` : ""}
    </div></div>
  <div class="help"><b>One simple flow:</b> a patient arrives → click <b>New visit</b>. The doctor clicks <b>+ Note</b> on that visit to write diagnosis and prescription. If the patient must stay, click <b>Admit</b> on the same visit. When they leave, click <b>Discharge</b>. The days are counted automatically.</div>
  <div class="stats" style="margin-bottom:14px">
    <div class="stat"><div class="lbl">Visits today</div><div class="num">${todaysVisits.length}</div></div>
    <div class="stat"><div class="lbl">Waiting now</div><div class="num ${waiting ? "red" : ""}">${waiting}</div></div>
    <div class="stat"><div class="lbl">Admitted now</div><div class="num">${admitted.length}</div></div>
    <div class="stat"><div class="lbl">Discharged today</div><div class="num">${outToday}</div></div>
    <div class="stat"><div class="lbl">Average stay</div><div class="num">${discharged.length ? avg.toFixed(1) + " day(s)" : "-"}</div></div>
  </div>

  ${canSee("appointments") ? `<div class="panel" style="padding:0;margin-bottom:14px">
    <div style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <b>${VISIT_SCOPE === "today" ? "Today's visits" : "All visits"}</b>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input class="search" placeholder="Search visit / patient / doctor..." oninput="filterTable(this,'vsttbl')"/>
        <button class="small ${VISIT_SCOPE === "today" ? "okb" : "info"}" onclick="visitScope('today')">Today</button>
        <button class="small ${VISIT_SCOPE === "all" ? "okb" : "info"}" onclick="visitScope('all')">All</button>
      </div>
    </div>
    <table id="vsttbl"><thead><tr><th>Token</th><th>Date / time</th><th>Patient</th><th>Doctor</th><th>Reason</th><th>Note</th><th>Status</th><th></th></tr></thead>
    <tbody>${visitRows}</tbody></table>
  </div>` : ""}

  ${canSee("admissions") ? `<div class="panel" style="padding:0;margin-bottom:14px">
    <div style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <b>Hospital stays (entry / exit)</b>
      <input class="search" placeholder="Search patient / ward / bed..." oninput="filterTable(this,'admtbl')"/>
    </div>
    <div style="padding:0 12px 10px;display:flex;gap:8px;flex-wrap:wrap">
      <button class="small ${ADM_FILTER === "Admitted" ? "okb" : "info"}" onclick="admFilter('Admitted')">Currently admitted (${admitted.length})</button>
      <button class="small ${ADM_FILTER === "Discharged" ? "okb" : "info"}" onclick="admFilter('Discharged')">Discharged (${discharged.length})</button>
      <span class="muted" style="align-self:center">Admitted today: ${inToday}</span>
    </div>
    <table id="admtbl"><thead><tr>${headers.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
  </div>` : ""}

  ${canSee("records") ? `<div class="panel" style="padding:0">
    <div style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <b>Medical notes (diagnosis &amp; prescription)</b>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input class="search" placeholder="Search note / patient / diagnosis..." oninput="filterTable(this,'notesTbl')"/>
        ${(USER.role === "Admin" || USER.role === "Doctor") ? `<button class="btn-main" style="width:auto;padding:7px 14px" onclick="recordForm()">+ New note</button>` : ""}
      </div>
    </div>
    <table id="notesTbl"><thead><tr><th>Date</th><th>Patient</th><th>Visit</th><th>Doctor</th><th>Diagnosis</th><th>Prescription</th><th>Labs</th><th></th></tr></thead>
    <tbody>${notesRows}</tbody></table>
  </div>` : ""}`);
}
function admFilter(f) { ADM_FILTER = f; viewVisits(); }
function visitScope(s) { VISIT_SCOPE = s; viewVisits(); }
function admitPatientSearch(q) {
  const sel = $("#f_pid");
  if (!sel) return;
  const needle = String(q || "").toLowerCase();
  const list = ADMIT_OPTIONS.filter(p => !needle ||
    (p.full_name + " " + p.mrn + " " + (p.contact || "") + " " + (p.cnic || "")).toLowerCase().includes(needle));
  sel.innerHTML = list.map(p => `<option value="${p.id}">${esc(p.full_name)} — ${esc(p.mrn)}${p.contact ? " · " + esc(p.contact) : ""}</option>`).join("")
    || `<option value="">No matching patient</option>`;
}
async function admitForm(patientId, appointmentId) {
  if (!C.patients || !C.doctors || !C.appointments) {
    const [p, d, v] = await Promise.all([
      api("/patients"),
      api("/doctors"),
      canSee("appointments") ? api("/appointments") : Promise.resolve([]),
    ]);
    C.patients = p; C.doctors = d; C.appointments = v;
  }
  const active = await api("/admissions?status=Admitted");
  const activeIds = new Set(active.map(a => a.patient_id));
  ADMIT_OPTIONS = C.patients.filter(p => !activeIds.has(p.id));
  const explicit = appointmentId ? (C.appointments || []).find(v => v.id === Number(appointmentId)) : null;
  const latest = !explicit && patientId
    ? (C.appointments || [])
        .filter(v => String(v.patient_id) === String(patientId) && String(v.date || "").slice(0, 10) === localInputNow().slice(0, 10))
        .sort((a, b) => b.id - a.id)[0]
    : null;
  const visit = explicit || latest;
  ADMIT_APPT_ID = visit ? visit.id : null;
  const entryValue = visit && visit.date
    ? `${visit.date}T${visit.time || nowTime()}`
    : localInputNow();
  openModal("Admit patient — record entry", `
    <div class="help" style="margin-top:0">${visit ? `This admission is linked to <b>Visit #${visit.token}</b> on ${esc(visit.date)}. ` : ""}<b>Entry:</b> choose the patient and check the date/time they came in. You will record the exit later with <b>Discharge</b>.</div>
    <div class="form-grid">
      <div class="field full"><label>Find patient (name / MRN / phone)</label><input id="f_psearch" placeholder="Type to narrow the patient list" oninput="admitPatientSearch(this.value)"/></div>
      <div class="field full"><label>Patient *</label><select id="f_pid">${ADMIT_OPTIONS.map(p => `<option value="${p.id}" ${String(p.id) === String(patientId || (visit && visit.patient_id)) ? "selected" : ""}>${esc(p.full_name)} — ${esc(p.mrn)}${p.contact ? " · " + esc(p.contact) : ""}</option>`).join("") || `<option value="">No patient available</option>`}</select></div>
      <div class="field"><label>Entry date &amp; time *</label><input id="f_entry" type="datetime-local" value="${entryValue}"/></div>
      <div class="field"><label>Ward</label><select id="f_ward" onchange="wardRentFill()"><option value="">—</option>${ADM_WARDS.map(w => `<option>${w}</option>`).join("")}</select></div>
      <div class="field"><label>Room / bed</label><input id="f_bed" placeholder="e.g. Room 4 / Bed 2"/></div>
      <div class="field"><label>Ward rent per day (Rs)</label><input id="f_rate" type="number" min="0" step="50" placeholder="e.g. 2000" value="${lastRent()}" oninput="rememberRent(this.value)"/></div>
      <div class="field"><label>Expected stay (days)</label><input id="f_days" type="number" min="0" placeholder="e.g. 3"/></div>
      <div class="field full"><label>Doctor</label><select id="f_doc"><option value="">— optional —</option>${(C.doctors || []).map(d => `<option value="${d.id}" ${visit && String(visit.doctor_id) === String(d.id) ? "selected" : ""}>${esc(d.full_name)}${d.specialization ? " — " + esc(d.specialization) : ""}</option>`).join("")}</select></div>
      <div class="field full"><label>Reason / diagnosis on admission</label><textarea id="f_reason" placeholder="Why is the patient staying?">${esc(visit ? (visit.reason || "") : "")}</textarea></div>
    </div>
    <p class="muted">The patient will show as <b>Admitted</b> on Home, Patients and this page until the exit is recorded.</p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save entry / Admit", cls: "btn-main", fn: async () => {
        try {
          const pid = Number(val("f_pid"));
          if (!pid) { toast("Choose a patient", true); return; }
          if (!val("f_entry")) { toast("Entry date and time is required", true); return; }
          await api("/admissions", "POST", {
            patient_id: pid, appointment_id: ADMIT_APPT_ID,
            admission_at: val("f_entry").replace("T", " "),
            expected_days: val("f_days") === "" ? null : Number(val("f_days")),
            ward: val("f_ward"), bed: val("f_bed"),
            daily_rate: val("f_rate") === "" ? 0 : Number(val("f_rate")),
            doctor_id: val("f_doc") ? Number(val("f_doc")) : null, reason: val("f_reason"),
          });
          closeModal(); toast("Patient admitted — entry time saved");
          ADMIT_APPT_ID = null;
          if (PAGE === "visits") viewVisits(); else if (PAGE === "patients") viewPatients(); else render();
        } catch (e) { toast(e.message, true); }
      } }]);
}
function admissionRow(id) {
  const all = (C.admissions && C.admissions.all) || [];
  return all.find(a => a.id === id);
}
async function admissionEdit(id) {
  let a = admissionRow(id);
  if (!a) a = await api(`/admissions/${id}`);
  if (!C.doctors) C.doctors = await api("/doctors");
  openModal("Edit stay — " + a.patient_name, `
    <div class="form-grid">
      <div class="field full"><label>Patient</label><input value="${esc(a.patient_name)} (${esc(a.mrn)})" disabled/></div>
      ${a.appointment_token ? `<div class="field full"><label>Linked visit</label><input value="Visit #${esc(a.appointment_token)} — ${esc(a.appointment_date || "")}" disabled/></div>` : ""}
      <div class="field"><label>Entry date &amp; time *</label><input id="f_entry" type="datetime-local" value="${dtInput(a.admission_at)}"/></div>
      <div class="field"><label>Expected stay (days)</label><input id="f_days" type="number" min="0" value="${a.expected_days ?? ""}"/></div>
      <div class="field"><label>Ward</label><select id="f_ward"><option value="">—</option>${ADM_WARDS.map(w => `<option ${a.ward === w ? "selected" : ""}>${w}</option>`).join("")}</select></div>
      <div class="field"><label>Room / bed</label><input id="f_bed" value="${esc(a.bed || "")}"/></div>
      <div class="field"><label>Ward rent per day (Rs)</label><input id="f_rate" type="number" min="0" step="50" value="${Number(a.daily_rate || 0) > 0 ? Number(a.daily_rate) : ""}" oninput="rememberRent(this.value)"/></div>
      <div class="field full"><label>Doctor</label><select id="f_doc"><option value="">— optional —</option>${(C.doctors || []).map(d => `<option value="${d.id}" ${String(a.doctor_id) === String(d.id) ? "selected" : ""}>${esc(d.full_name)}${d.specialization ? " — " + esc(d.specialization) : ""}</option>`).join("")}</select></div>
      <div class="field full"><label>Reason / diagnosis on admission</label><textarea id="f_reason">${esc(a.reason || "")}</textarea></div>
      ${a.status === "Discharged" ? `<div class="field"><label>Exit date &amp; time</label><input id="f_exit" type="datetime-local" value="${dtInput(a.discharge_at)}"/></div>
        <div class="field full"><label>Exit notes</label><textarea id="f_dnotes">${esc(a.discharge_notes || "")}</textarea></div>` : ""}
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save changes", cls: "btn-main", fn: async () => {
        try {
          if (!val("f_entry")) { toast("Entry date and time is required", true); return; }
          const body = {
            admission_at: val("f_entry").replace("T", " "),
            expected_days: val("f_days") === "" ? null : Number(val("f_days")),
            ward: val("f_ward"), bed: val("f_bed"),
            daily_rate: val("f_rate") === "" ? 0 : Number(val("f_rate")),
            doctor_id: val("f_doc") ? Number(val("f_doc")) : null, reason: val("f_reason"),
          };
          if (a.status === "Discharged") {
            if (!val("f_exit")) { toast("Exit date and time is required", true); return; }
            body.discharge_at = val("f_exit").replace("T", " ");
            body.discharge_notes = val("f_dnotes");
          }
          await api(`/admissions/${id}`, "PUT", body);
          closeModal(); toast("Stay updated"); viewVisits();
        } catch (e) { toast(e.message, true); }
      } }]);
}
async function dischargeForm(id) {
  let a = admissionRow(id);
  if (!a) a = await api(`/admissions/${id}`);
  if (!a) { toast("Admission not found", true); return; }
  openModal("Discharge — " + a.patient_name, `
    <div class="help" style="margin-top:0"><b>Entry:</b> ${fmtDT(a.admission_at)} (Day ${a.dayNumber}).<br/><b>Exit:</b> check the date and time the patient is leaving. Room rent is counted for every started day and added to the bill automatically.</div>
    <div class="form-grid">
      <div class="field full"><label>Patient</label><input value="${esc(a.patient_name)} (${esc(a.mrn)})" disabled/></div>
      <div class="field"><label>Exit date &amp; time *</label><input id="f_exit" type="datetime-local" value="${localInputNow()}" oninput="dischargeCalc(${a.id})"/></div>
      <div class="field"><label>Ward / bed</label><input value="${esc([a.ward, a.bed].filter(Boolean).join(" / ") || "-")}" disabled/></div>
      <div class="field"><label>Ward rent per day (Rs)</label><input id="f_rate" type="number" min="0" step="50" value="${Number(a.daily_rate || 0) > 0 ? Number(a.daily_rate) : ""}" placeholder="e.g. 2000" oninput="dischargeCalc(${a.id}); rememberRent(this.value)"/></div>
      <div class="field full"><label>Exit notes / condition on discharge</label><textarea id="f_dnotes" placeholder="e.g. Stable, advised follow-up after 1 week"></textarea></div>
    </div>
    <p class="muted" id="f_rentcalc" style="margin:8px 0 0"></p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Discharge (save exit)", cls: "okb", fn: async () => {
        try {
          const r = await submitDischarge(id);
          closeModal(); toast("Discharged —" + stayRentMsg(r));
          if (PAGE === "visits") { ADM_FILTER = "Discharged"; viewVisits(); } else render();
        } catch (e) { toast(e.message, true); }
      } },
     { label: "Discharge & print slip", cls: "btn-main", fn: async () => {
        try {
          const r = await submitDischarge(id);
          closeModal(); toast("Discharged —" + stayRentMsg(r));
          if (PAGE === "visits") ADM_FILTER = "Discharged";
          await admissionDocs(r.id, "discharge");
        } catch (e) { toast(e.message, true); }
      } }]);
  dischargeCalc(id);
}
function dischargeCalc(id) {
  const a = admissionRow(id);
  const el = $("#f_rentcalc");
  if (!a || !el) return;
  const entry = new Date(String(a.admission_at).replace(" ", "T"));
  const exitEl = $("#f_exit");
  const exit = exitEl && exitEl.value ? new Date(exitEl.value) : new Date();
  const rate = Number((val("f_rate") || "0"));
  if (!(exit > entry)) { el.textContent = "Exit time must be after the entry time."; return; }
  const days = Math.max(1, Math.ceil((exit - entry) / 86400000));
  el.innerHTML = rate > 0
    ? `Room rent: <b>${days} day(s) × Rs ${rate.toLocaleString()} = Rs ${(days * rate).toLocaleString()}</b>. It is added to this visit's unpaid bill automatically.`
    : "Type the ward rent per day to add room rent to the bill. Leave blank for no room charge.";
}
function stayRentMsg(r) {
  const msg = `total stay ${r.stayDays} day(s)`;
  if (!r || !r.rent) return " " + msg;
  if (r.rent.action === "already-paid") return ` ${msg}. Room rent not changed because invoice ${r.rent.invoice_no} is already paid.`;
  if (r.rent.action === "created" || r.rent.action === "updated") {
    return ` ${msg}, room rent Rs ${Number(r.rent.amount || 0).toLocaleString()} added to ${r.rent.invoice_no}.`;
  }
  return " " + msg;
}
async function submitDischarge(id) {
  if (!val("f_exit")) throw new Error("Exit date and time is required");
  return await api(`/admissions/${id}/discharge`, "POST", {
    discharge_at: val("f_exit").replace("T", " "),
    daily_rate: val("f_rate") === "" ? 0 : Number(val("f_rate")),
    discharge_notes: val("f_dnotes"),
  });
}
async function admissionDocs(id, kind) {
  let a;
  try { a = await api(`/admissions/${id}`); }
  catch (_) { a = admissionRow(id); }
  if (!a) { toast("Admission not found", true); return; }
  if (!C.patients || !C.doctors) {
    const [p, d] = await Promise.all([api("/patients"), api("/doctors")]);
    C.patients = p; C.doctors = d;
  }
  initDoc(kind === "admission" ? "admission_record" : "discharge_slip");
  DOC_PATIENT_ID = String(a.patient_id);
  applyPatient();
  if (a.doctor_id) { DOC_DOCTOR_ID = String(a.doctor_id); applyDoctor(); }
  fillAdmissionFields(a);
  go("documents");
  toast("Admission details filled — check the form and print");
}
function fillAdmissionFields(a) {
  if (!a || !DOC_VALUES) return;
  const [adDate, adTime] = String(a.admission_at || "").split(" ");
  const [disDate, disTime] = String(a.discharge_at || "").split(" ");
  const map = {
    admission_date: adDate, admission_time: adTime,
    discharge_date: disDate, discharge_time: disTime,
    ward: a.ward, room_bed: a.bed, diagnosis: a.reason,
    provisional_dx: a.reason, doctor_name: a.doctor_name, consultant: a.doctor_name,
  };
  Object.keys(map).forEach(k => { if (k in DOC_VALUES && map[k]) DOC_VALUES[k] = map[k]; });
}

/* ================= EHR RECORDS ================= */
/* Notes are displayed on the combined Visits page. */
async function viewRecords() { return viewVisits(); }
let NOTE_APPT_ID = null;
async function recordForm(appointmentId) {
  if (!C.patients || !C.doctors || (appointmentId && !C.appointments)) {
    const [p, d, v] = await Promise.all([
      api("/patients"),
      api("/doctors"),
      canSee("appointments") ? api("/appointments") : Promise.resolve([]),
    ]);
    C.patients = p; C.doctors = d; C.appointments = v;
  }
  const visit = appointmentId ? (C.appointments || []).find(v => v.id === Number(appointmentId)) : null;
  NOTE_APPT_ID = visit ? visit.id : null;
  const selPid = visit ? visit.patient_id : "";
  const selDid = visit ? visit.doctor_id : "";
  openModal(visit ? `Medical note — Visit #${visit.token}` : "Add Medical Record (EHR)", `
    ${visit ? `<div class="help" style="margin-top:0"><b>${esc(visit.patient_name)}</b> (${esc(visit.mrn)}) · Visit #${visit.token} · ${esc(visit.date)} ${esc(visit.time || "")} · ${esc(visit.doctor_name)}<br/>This note will be saved with this visit.</div>` : ""}
    <div class="form-grid">
      <div class="field full"><label>Patient *</label><select id="f_pid">${sel(C.patients, "id", "full_name", selPid)}</select></div>
      <div class="field full"><label>Attending Doctor</label><select id="f_did"><option value="">- select -</option>${sel(C.doctors, "id", "full_name", selDid)}</select></div>
      <div class="field full"><label>Diagnosis *</label><input id="f_dx"/></div>
      <div class="field full"><label>Prescription</label><textarea id="f_rx"></textarea></div>
      <div class="field"><label>Lab Reports</label><textarea id="f_lab"></textarea></div>
      <div class="field"><label>Treatment Notes</label><textarea id="f_notes"></textarea></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save Record", cls: "btn-main", fn: async () => {
        try {
          await api("/records", "POST", {
            patient_id: Number(val("f_pid")),
            appointment_id: NOTE_APPT_ID,
            doctor_id: val("f_did") ? Number(val("f_did")) : null,
            diagnosis: val("f_dx"), prescription: val("f_rx"),
            lab_reports: val("f_lab"), treatment_notes: val("f_notes"),
          });
          closeModal(); toast("Medical note saved"); NOTE_APPT_ID = null;
          if (PAGE === "visits") viewVisits(); else render();
        } catch (e) { toast(e.message, true); }
      } }]);
}

/* ================= PHARMACY ================= */
async function viewPharmacy() {
  const [items, profit, sales] = await Promise.all([api("/pharmacy"), api(`/pharmacy/profit?month=${thisMonth()}`), api(`/pharmacy/sales?month=${thisMonth()}`)]);
  C.pharmacy = items;
  const low = C.pharmacy.filter(i => i.stock_quantity <= i.reorder_level).length;
  set(`
  <div class="page-head"><div><h2>Pharmacy</h2><p>${C.pharmacy.length} medicines · ${low} running low</p></div>
    <div style="display:flex;gap:8px">
      <input class="search" placeholder="Search medicine..." oninput="filterTable(this,'phtbl')"/>
      <button class="btn-main" style="width:auto;padding:7px 14px" onclick="pharmacyForm()">+ Add medicine</button></div></div>
  <div class="stats" style="margin-bottom:14px">
    <div class="stat"><div class="lbl">Profit today</div><div class="num green">${rs(sales.todayProfit)}</div></div>
    <div class="stat"><div class="lbl">Profit this month</div><div class="num green">${rs(sales.monthProfit)}</div></div>
    <div class="stat"><div class="lbl">Medicine sales this month</div><div class="num">${rs(sales.monthRevenue)}</div></div>
    <div class="stat"><div class="lbl">Stock value (cost)</div><div class="num">${rs(profit.stockCost)}</div></div>
    <div class="stat"><div class="lbl">Expected profit on stock</div><div class="num green">${rs(profit.stockProfit)}</div></div>
  </div>
  <div class="help">Every sale's profit is saved with the bill, so changing a buy price later never changes past profit. Red stock numbers mean it is time to reorder.</div>

  <div class="panel" style="padding:0;margin-bottom:14px">
    <div style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <b>Medicine sales &amp; profit — ${esc(sales.month)}</b>
      <input class="search" placeholder="Search sale..." oninput="filterTable(this,'phsales')"/>
    </div>
    <table id="phsales"><thead><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Medicine</th><th>Qty</th><th>Sale</th><th>Cost</th><th>Profit</th></tr></thead><tbody>
    ${sales.rows.map(r => `<tr>
      <td class="muted">${esc(String(r.sold_at || "").slice(0, 16))}</td>
      <td>${esc(r.invoice_no)}</td>
      <td>${esc(r.patient_name)}<div class="muted">${esc(r.mrn || "")}</div></td>
      <td>${esc(r.medicine)}</td>
      <td>${r.qty}</td>
      <td>${rs(r.revenue)}</td>
      <td class="muted">${rs(r.cost_price * r.qty)}</td>
      <td><span class="tag ${r.profit >= 0 ? "ok" : "bad"}">${rs(r.profit)}</span></td>
    </tr>`).join("") || `<tr><td colspan="8" class="empty">No medicine sales yet this month. Use <b>Sell</b> on a medicine to start.</td></tr>`}
    </tbody>
    ${sales.rows.length ? `<tfoot><tr><td colspan="5"><b>Month totals (${sales.count} sale line${sales.count === 1 ? "" : "s"})</b></td><td><b>${rs(sales.monthRevenue)}</b></td><td></td><td><b>${rs(sales.monthProfit)}</b></td></tr></tfoot>` : ""}
    </table>
  </div>
  <div class="panel" style="padding:0">
    <table id="phtbl"><thead><tr><th>Medicine</th><th>Generic</th><th>Batch</th><th>Stock</th><th>Buy</th><th>Sale</th><th>Margin</th><th>Expiry</th><th></th></tr></thead><tbody>
    ${C.pharmacy.map(i => {
      const exp = new Date(i.expiry_date) < new Date(Date.now() + 90 * 864e5);
      const lowS = i.stock_quantity <= i.reorder_level;
      return `<tr>
      <td><b>${esc(i.medicine_name)}</b><div class="muted">${esc(i.category || "")}</div></td>
      <td class="muted">${esc(i.generic_name || "-")}</td><td>${esc(i.batch_number || "-")}</td>
      <td><span class="tag ${lowS ? "bad" : "ok"}">${i.stock_quantity}</span></td>
      <td>${rs(i.purchase_price)}</td><td>${rs(i.retail_sale_price)}</td>
      <td>${rs(i.retail_sale_price - i.purchase_price)}</td>
      <td>${esc(i.expiry_date || "-")} ${exp ? '<span class="tag warn">soon</span>' : ""}</td>
      <td class="row-actions">
        <button class="small okb" onclick="addStock(${i.id})">+ Stock</button>
        ${canSee("billing") ? `<button class="small info" onclick="sellItem(${i.id})">Sell</button>` : ""}
        <button class="small info" onclick="pharmacyForm(${i.id})">Edit</button>
        ${["Admin", "Pharmacist"].includes(USER.role) ? delBtn(`/pharmacy/${i.id}`, `Delete ${i.medicine_name} from inventory? Past invoices keep their lines but lose the stock link.`) : ""}</td></tr>`;
    }).join("") || `<tr><td colspan="9" class="empty">No items</td></tr>`}
    </tbody></table></div>`);
}
function pharmacyForm(id) {
  const i = id ? C.pharmacy.find(x => x.id === id) : {};
  openModal(id ? "Edit Item" : "Add Pharmacy Item", `
    <div class="form-grid">
      <div class="field"><label>Medicine Name *</label><input id="f_name" value="${esc(i.medicine_name || "")}"/></div>
      <div class="field"><label>Generic Name</label><input id="f_gen" value="${esc(i.generic_name || "")}"/></div>
      <div class="field"><label>Category</label><input id="f_cat" value="${esc(i.category || "")}" placeholder="Analgesic / Antibiotic"/></div>
      <div class="field"><label>Batch No</label><input id="f_batch" value="${esc(i.batch_number || "")}"/></div>
      <div class="field"><label>Stock Qty</label><input id="f_qty" type="number" value="${i.stock_quantity ?? 0}"/></div>
      <div class="field"><label>Reorder Level</label><input id="f_reo" type="number" value="${i.reorder_level ?? 10}"/></div>
      <div class="field"><label>Purchase Price (Rs)</label><input id="f_buy" type="number" value="${i.purchase_price ?? ""}"/></div>
      <div class="field"><label>Retail Sale Price (Rs)</label><input id="f_sell" type="number" value="${i.retail_sale_price ?? ""}"/></div>
      <div class="field"><label>Manufacture Date</label><input id="f_mfg" type="date" value="${esc(i.manufacture_date || "")}"/></div>
      <div class="field"><label>Expiry Date</label><input id="f_exp" type="date" value="${esc(i.expiry_date || "")}"/></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save", cls: "btn-main", fn: async () => {
        try {
          const body = { medicine_name: val("f_name"), generic_name: val("f_gen"), category: val("f_cat"), batch_number: val("f_batch"), stock_quantity: Number(val("f_qty") || 0), reorder_level: Number(val("f_reo") || 10), purchase_price: Number(val("f_buy") || 0), retail_sale_price: Number(val("f_sell") || 0), manufacture_date: val("f_mfg"), expiry_date: val("f_exp") };
          await api(id ? `/pharmacy/${id}` : "/pharmacy", id ? "PUT" : "POST", body);
          closeModal(); toast("Saved"); viewPharmacy();
        } catch (e) { toast(e.message, true); }
      } }]);
}
function addStock(id) {
  const i = C.pharmacy.find(x => x.id === id);
  openModal("Add Stock - " + i.medicine_name, `
    <p class="muted" style="margin-bottom:8px">Current stock: <b>${i.stock_quantity}</b> · Purchase price ${rs(i.purchase_price)} (procurement cost will hit the cash book)</p>
    <div class="field"><label>Quantity to add *</label><input id="f_qty" type="number"/></div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Add Stock", cls: "btn-main", fn: async () => {
        try { await api(`/pharmacy/${id}/stock`, "POST", { qty: Number(val("f_qty")) }); closeModal(); toast("Stock added"); viewPharmacy(); }
        catch (e) { toast(e.message, true); }
      } }]);
}

/* ================= BILLING ================= */
const SERVICE_CATALOG = [
  { name: "Tetanus Injection", price: 500 },
  { name: "Injection (IM / IV)", price: 300 },
  { name: "Dressing / Bandage", price: 500 },
  { name: "Nebulization", price: 500 },
  { name: "IV Fluids", price: 800 },
  { name: "BP / Sugar Check", price: 100 },
  { name: "Ear Syringing", price: 800 },
  { name: "Suture / Stitch Removal", price: 500 },
];
function serviceInvoice() {
  newInvoice(null, [{ item_type: "Service", description: "", qty: 1, unit_price: "", doctor_id: "", staff_id: "" }]);
}
async function manageServices() {
  const rows = await api("/services");
  C.services = rows;
  openModal("Services & prices", `
    <div class="help" style="margin-top:0">These are the quick services offered when making a bill. Set the exact price you charge.</div>
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <input id="sv_name" placeholder="Service name" style="flex:1"/>
      <input id="sv_price" type="number" placeholder="Price (Rs)" style="width:120px"/>
      <button class="small okb" onclick="saveService()">+ Add</button>
    </div>
    <table><thead><tr><th>Service</th><th class="right">Price</th><th></th></tr></thead><tbody>
      ${rows.map(s => `<tr><td><b>${esc(s.name)}</b></td><td class="right">${rs(s.price)}</td>
        <td class="row-actions">
          <button class="small info" onclick="editService(${s.id})">Edit</button>
          <button class="small danger" onclick="deleteService(${s.id})">Delete</button>
        </td></tr>`).join("") || `<tr><td colspan="3" class="empty">No services yet</td></tr>`}
    </tbody></table>
    <p class="muted">Changing a price only affects new bills; old receipts keep the price charged at the time.</p>`,
    [{ label: "Close", fn: closeModal }]);
}
async function saveService() {
  const name = val("sv_name").trim();
  const price = Number(val("sv_price"));
  if (!name) { toast("Service name is required", true); return; }
  if (!(price >= 0)) { toast("Enter a valid price", true); return; }
  try { await api("/services", "POST", { name, price }); toast("Service added"); manageServices(); }
  catch (e) { toast(e.message, true); }
}
function serviceById(id) { return (C.services || []).find(s => s.id === id) || {}; }
async function editService(id) {
  const s = serviceById(id);
  const name = prompt("Service name", s.name || "");
  if (name === null) return;
  const price = prompt("Price (Rs)", String(s.price ?? 0));
  if (price === null) return;
  try { await api(`/services/${id}`, "PUT", { name: name.trim(), price: Number(price) }); toast("Service updated"); manageServices(); }
  catch (e) { toast(e.message, true); }
}
async function deleteService(id) {
  const s = serviceById(id);
  if (!confirm(`Delete service "${s.name}"?`)) return;
  try { await api(`/services/${id}`, "DELETE"); toast("Service deleted"); manageServices(); }
  catch (e) { toast(e.message, true); }
}
function sellItem(id) {
  const it = C.pharmacy.find(x => x.id === id);
  if (!it) return;
  newInvoice(null, [{ item_type: "Pharmacy", description: it.medicine_name, qty: 1, unit_price: it.retail_sale_price, stock_item_id: it.id }]);
}
async function viewBilling() {
  C.invoices = await api("/billing/invoices");
  const unpaid = C.invoices.filter(i => i.status === "Unpaid");
  set(`
  <div class="page-head"><div><h2>Billing</h2><p>${C.invoices.length} bills · ${unpaid.length} unpaid (${rs(unpaid.reduce((s, i) => s + i.total, 0))})</p></div>
    <div style="display:flex;gap:8px">
      <button class="small info" onclick="manageServices()">Services &amp; prices</button>
      <button class="btn-main" style="width:auto;padding:7px 14px" onclick="newInvoice()">+ Make bill</button>
    </div></div>
  <div class="help">Make a bill, then click <b>Pay</b> after collecting money. Use <b>Receipt</b> to print.</div>
  <div class="panel" style="padding:0">
    <table><thead><tr><th>Invoice</th><th>Date</th><th>Patient</th><th class="right">Total</th><th>Method</th><th>Status</th><th>Cashier</th><th></th></tr></thead><tbody>
    ${C.invoices.map(i => `<tr>
      <td><b>${esc(i.invoice_no)}</b></td><td>${esc((i.created_at || "").slice(0, 10))}</td>
      <td>${esc(i.patient_name)}<div class="muted">${esc(i.mrn)}</div></td>
      <td class="right"><b>${rs(i.total)}</b></td><td>${esc(i.payment_method)}</td>
      <td><span class="tag ${i.status === "Paid" ? "ok" : i.status === "Void" ? "bad" : "warn"}">${esc(i.status)}</span></td>
      <td class="muted">${esc(i.cashier || "-")}</td>
      <td class="row-actions">
        ${i.status === "Unpaid" ? `<button class="small okb" onclick="payInvoice(${i.id})">Pay</button>` : ""}
        ${i.status !== "Void" ? `<button class="small info" onclick="showReceipts(${i.id})">Receipts</button>` : ""}
        ${i.status === "Unpaid" && USER.role === "Admin" ? `<button class="small danger" onclick="voidInvoice(${i.id})">Void</button>` : ""}
        ${USER.role === "Admin" ? delBtn(`/billing/invoice/${i.id}`, `Hard-delete ${i.invoice_no} (${rs(i.total)})? All its lines and cash book entries are removed. Prefer Void for paid bills.`) : ""}
      </td></tr>`).join("") || `<tr><td colspan="8" class="empty">No invoices</td></tr>`}
    </tbody></table></div>`);
}
let INV_ITEMS = [];
function newInvoice(patientId, presetItems, appointmentId) {
  if (!C.patients || !C.doctors || !C.pharmacy || !C.staffList || !C.services) Promise.all([api("/patients"), api("/doctors"), api("/pharmacy"), api("/staff-list"), api("/services").catch(() => SERVICE_CATALOG)]).then(([p, d, ph, s, sv]) => { C.patients = p; C.doctors = d; C.pharmacy = ph; C.staffList = s; C.services = sv; newInvoice(patientId, presetItems, appointmentId); });
  else {
    _apptId = appointmentId || null;
    INV_ITEMS = presetItems ? JSON.parse(JSON.stringify(presetItems)) : [{ item_type: "Consultation", description: "", qty: 1, unit_price: "", doctor_id: "", staff_id: "", stock_item_id: "" }];
    renderInvoiceModal(patientId, appointmentId);
  }
}
function renderInvoiceModal(patientId, appointmentId) {
  openModal(appointmentId ? "New Invoice (from Appointment)" : "New Invoice", `
    <div class="form-grid" style="margin-bottom:10px">
      <div class="field"><label>Patient *</label><select id="f_pid">${sel(C.patients, "id", "full_name", patientId)}</select></div>
      <div class="field"><label>Payment Method</label><select id="f_method"><option>Cash</option><option>Card</option><option>Bank</option></select></div>
      <div class="field"><label>Discount (Rs)</label><input id="f_disc" type="number" value="0"/></div>
      <div class="field"><label>Tax (Rs)</label><input id="f_tax" type="number" value="0"/></div>
    </div>
    <div class="field" style="margin-bottom:10px"><label>Quick service (injection, dressing, BP check...)</label>
      <select onchange="addServiceItem(this)">
        <option value="">— choose a service to add —</option>
        ${(C.services || []).map((s, ix) => `<option value="${ix}">${esc(s.name)} — ${rs(s.price)}</option>`).join("")}
      </select></div>
    <p class="muted" style="margin:-4px 0 10px">Choose who performed each service under <b>Performed by</b> — a doctor or a nurse/staff member. Missing someone? Add them right here.</p>
    <details style="margin:-4px 0 10px">
      <summary style="cursor:pointer;color:#0a5;font-weight:600">+ Add nurse / staff member</summary>
      <div class="form-grid" style="margin-top:8px">
        <div class="field"><label>Full name *</label><input id="qs_name" placeholder="e.g. Ayesha Bibi"/></div>
        <div class="field"><label>CNIC *</label><input id="qs_cnic" placeholder="12345-1234567-1" required/></div>
        <div class="field"><label>Job title</label><input id="qs_des" placeholder="e.g. LHV, Nurse, Dispenser"/></div>
        <div class="field" style="justify-content:flex-end"><button class="small info" style="width:100%" onclick="quickAddStaff()">Add &amp; select</button></div>
      </div>
      <p class="muted">Adds the person to Staff and selects them as the performer of the first service line. Salary can be set later on the Staff page.</p>
    </details>
    <table class="items-tbl"><thead><tr><th>Type</th><th>Description</th><th>Qty</th><th>Price</th><th>Performed by</th><th></th></tr></thead><tbody id="invItems"></tbody></table>
    <button class="small info" style="margin-top:6px" onclick="addInvItem()">+ Add Item</button>
    <p style="margin-top:8px"><b>Subtotal: <span id="invSub">Rs 0</span></b></p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save Invoice (Unpaid)", cls: "btn-main", fn: saveInvoice }]);
  renderInvRows(appointmentId);
}
function renderInvRows(appointmentId) {
  const tb = $("#invItems");
  tb.innerHTML = INV_ITEMS.map((i, ix) => `<tr>
    <td><select onchange="INV_ITEMS[${ix}].item_type=this.value;renderInvRows(${appointmentId || "null"})">
      ${["Consultation", "Service", "Procedure", "Lab", "Pharmacy", "Other"].map(t => `<option ${i.item_type === t ? "selected" : ""}>${t}</option>`).join("")}</select></td>
    <td><input value="${esc(i.description || "")}" onchange="INV_ITEMS[${ix}].description=this.value" placeholder="${i.item_type === "Pharmacy" ? "pick below or type" : ""}"/></td>
    <td style="width:55px"><input type="number" value="${i.qty || 1}" onchange="INV_ITEMS[${ix}].qty=Number(this.value);calcInv()"/></td>
    <td style="width:75px"><input type="number" value="${i.unit_price ?? ""}" onchange="INV_ITEMS[${ix}].unit_price=Number(this.value);calcInv()"/></td>
    <td style="width:160px"><select onchange="setInvPerformer(${ix}, this.value)">
      <option value="">—</option>
      <optgroup label="Doctors">${(C.doctors || []).map(d => `<option value="d:${d.id}" ${String(i.doctor_id) === String(d.id) ? "selected" : ""}>${esc(d.full_name)}</option>`).join("")}</optgroup>
      <optgroup label="Staff / Nurse">${(C.staffList || []).map(s => `<option value="s:${s.id}" ${String(i.staff_id) === String(s.id) ? "selected" : ""}>${esc(s.full_name)}${s.designation ? " — " + esc(s.designation) : ""}</option>`).join("")}</optgroup>
    </select></td>
    <td style="width:30px"><button class="small danger" onclick="INV_ITEMS.splice(${ix},1);renderInvRows(${appointmentId || "null"})">x</button></td></tr>
    ${i.item_type === "Pharmacy" ? `<tr><td></td><td colspan="5"><select onchange="pickPharmacy(${ix}, this.value)">
      <option value="">- pick from inventory (auto price + stock deduction) -</option>
      ${C.pharmacy.map(ph => `<option value="${ph.id}">${esc(ph.medicine_name)} — stock ${ph.stock_quantity} — ${rs(ph.retail_sale_price)}</option>`).join("")}</select></td></tr>` : ""}`).join("");
  calcInv();
}
function addInvItem() { INV_ITEMS.push({ item_type: "Consultation", description: "", qty: 1, unit_price: "", doctor_id: "", staff_id: "", stock_item_id: "" }); renderInvRows(); }
function setInvPerformer(ix, v) {
  if (!INV_ITEMS[ix]) return;
  INV_ITEMS[ix].doctor_id = v.startsWith("d:") ? Number(v.slice(2)) : "";
  INV_ITEMS[ix].staff_id = v.startsWith("s:") ? Number(v.slice(2)) : "";
  renderInvRows();
}
async function quickAddStaff() {
  const name = val("qs_name");
  if (!name) { toast("Staff name is required", true); return; }
  const cnic = askCnic("qs_cnic");
  if (!cnic) return;
  try {
    const r = await api("/staff-quick", "POST", {
      full_name: name, designation: val("qs_des"), cnic: cnic, joining_date: todayStr(),
    });
    C.staffList = await api("/staff-list");
    const ix = INV_ITEMS.findIndex(i => !i.staff_id && !i.doctor_id);
    const target = ix >= 0 ? ix : INV_ITEMS.length - 1;
    if (INV_ITEMS[target]) INV_ITEMS[target].staff_id = r.id;
    if ($("#qs_name")) $("#qs_name").value = "";
    if ($("#qs_cnic")) $("#qs_cnic").value = "";
    if ($("#qs_des")) $("#qs_des").value = "";
    renderInvRows(_apptId);
    toast(name + " added and selected as performer");
  } catch (e) { toast(e.message, true); }
}
function addServiceItem(sel) {
  const ix = sel.value;
  sel.value = "";
  if (ix === "") return;
  const s = (C.services || [])[Number(ix)];
  if (!s) return;
  INV_ITEMS.push({ item_type: "Service", description: s.name, qty: 1, unit_price: s.price, doctor_id: "", staff_id: "" });
  renderInvRows();
}
function pickPharmacy(ix, id) {
  if (!id) return;
  const ph = C.pharmacy.find(x => x.id === Number(id));
  INV_ITEMS[ix].stock_item_id = ph.id; INV_ITEMS[ix].description = ph.medicine_name; INV_ITEMS[ix].unit_price = ph.retail_sale_price;
  renderInvRows();
}
function calcInv() {
  const sub = INV_ITEMS.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.unit_price) || 0), 0);
  if ($("#invSub")) $("#invSub").textContent = rs(sub);
}
async function saveInvoice() {
  try {
    const items = INV_ITEMS.filter(i => i.description || i.unit_price).map(i => ({ item_type: i.item_type, description: i.description, qty: Number(i.qty) || 1, unit_price: Number(i.unit_price) || 0, doctor_id: i.doctor_id || null, staff_id: i.staff_id || null, stock_item_id: i.stock_item_id || null }));
    const r = await api("/billing/invoices", "POST", { patient_id: Number(val("f_pid")), appointment_id: appointmentIdSafe(), items, discount: Number(val("f_disc") || 0), tax: Number(val("f_tax") || 0), payment_method: val("f_method") });
    closeModal(); toast("Invoice " + r.invoice_no + " created");
    if (PAGE === "billing") viewBilling(); else render();
  } catch (e) { toast(e.message, true); }
}
let _apptId = null;
function appointmentIdSafe() { return _apptId; }
async function payInvoice(id) {
  openModal("Collect Payment", `
    <p style="margin-bottom:10px">Mark invoice as <b>Paid</b>? This will update the cash book and deduct pharmacy stock.</p>
    <div class="field"><label>Payment Method</label><select id="f_method"><option>Cash</option><option>Card</option><option>Bank</option></select></div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Confirm Payment", cls: "okb", fn: async () => {
        try { await api(`/billing/invoice/${id}/pay`, "POST", { payment_method: val("f_method") }); closeModal(); toast("Paid ✓"); viewBilling(); }
        catch (e) { toast(e.message, true); }
      } }]);
}
async function voidInvoice(id) {
  const reason = prompt("Void reason (audit logged):");
  if (reason === null) return;
  try { await api(`/billing/invoice/${id}/void`, "POST", { reason }); toast("Voided"); viewBilling(); } catch (e) { toast(e.message, true); }
}
/* Amount in words (Pakistani numbering: crore / lakh / thousand). */
function amountInWords(num) {
  num = Math.round(Math.abs(Number(num) || 0));
  if (!num) return "Rupees Zero Only";
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n) => n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? " " + a[n % 10] : "");
  const three = (n) => n > 99 ? a[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + two(n % 100) : "") : two(n);
  const parts = [];
  const crore = Math.floor(num / 10000000); num %= 10000000;
  const lakh = Math.floor(num / 100000); num %= 100000;
  const thousand = Math.floor(num / 1000); num %= 1000;
  if (crore) parts.push(three(crore) + " Crore");
  if (lakh) parts.push(two(lakh) + " Lakh");
  if (thousand) parts.push(two(thousand) + " Thousand");
  if (num) parts.push(three(num));
  return "Rupees " + parts.join(" ") + " Only";
}
/* QR code as crisp SVG (printed, not a remote image). */
function qrSvg(text, cell = 3) {
  try {
    if (typeof qrcode !== "function") return "";
    const qr = qrcode(0, "M");
    qr.addData(String(text));
    qr.make();
    return qr.createSvgTag(cell, 2);
  } catch (_) { return ""; }
}
function receiptVerifyUrl(i) {
  return `${location.origin}/verify.html?inv=${encodeURIComponent(i.invoice_no)}&t=${encodeURIComponent(i.verify_token || "")}`;
}
function receiptBrand(i, copyLabel) {
  const name = i.hospital || BRAND.name;
  const addr = i.hospital_address || BRAND.address;
  const phone = i.hospital_phone ? " · " + i.hospital_phone : "";
  return `<div class="rc-head">
    <img class="rc-logo" src="/brand-monogram.png" alt=""/>
    <div class="rc-brand"><h4>${esc(name)}</h4>
      <div class="addr">${esc(addr)}${esc(phone)}</div>
      <div class="tagline">Hospital Management System</div>
    </div>
    <div class="rc-copy">${copyLabel}</div>
  </div>`;
}
async function showReceipts(id) {
  const { invoice: i, items } = await api(`/billing/invoice/${id}`);
  const splits = items.filter(x => x.doctor_id).map(x => {
    const amount = x.qty * x.unit_price;
    const t = payTypeOf(x.doctor_type);
    const share = (t === "COMMISSION" || t === "BOTH") ? Math.round(amount * Number(x.commission_percentage || 0) / 100) : 0;
    return { name: x.doctor_name, type: t, pct: x.commission_percentage, amount, share };
  });
  const margin = items.filter(x => x.stock_item_id).reduce((s, x) => s + x.qty * (x.unit_price - x.purchase_price), 0);
  const qr = qrSvg(receiptVerifyUrl(i), 3);
  const isPaid = i.status === "Paid";
  const stamp = isPaid
    ? `<span class="rc-status">PAID</span>`
    : `<span class="rc-status unpaid">${esc(String(i.status || "UNPAID").toUpperCase())}</span>`;
  const dateShown = i.paid_at || i.created_at || "";
  const name = i.hospital || BRAND.name;
  const addr = i.hospital_address || BRAND.address;

  const patientCopy = `<div class="receipt">
    ${receiptBrand(i, "PATIENT RECEIPT<br/>" + (isPaid ? "PAID" : "PAYMENT DUE"))}
    <div class="rc-meta">
      <div>Invoice<b>${esc(i.invoice_no)}</b></div>
      <div>Date<b>${esc(String(dateShown).slice(0, 16))}</b></div>
      <div>Status<b>${stamp}</b></div>
      <div>Patient<b>${esc(i.patient_name)}</b></div>
      <div>MRN<b>${esc(i.mrn)}</b></div>
      <div>Age / Gender<b>${esc([i.age ? i.age + " yrs" : "", i.gender].filter(Boolean).join(" / ") || "-")}</b></div>
      <div>Contact<b>${esc(i.contact || "-")}</b></div>
      <div>Payment method<b>${esc(i.payment_method || "-")}</b></div>
      <div>Cashier<b>${esc(i.cashier || "-")}</b></div>
    </div>
    <table class="rc-items"><thead><tr><th>Description</th><th style="width:52px">Qty</th><th style="width:82px" class="right">Rate</th><th style="width:94px" class="right">Amount</th></tr></thead><tbody>
      ${items.map(x => {
        const who = x.staff_name || x.doctor_name;
        const whoNote = who ? `<div class="muted" style="font-size:9px">By ${esc(who)}${x.staff_designation ? " (" + esc(x.staff_designation) + ")" : ""}</div>` : "";
        return `<tr><td>${esc(x.item_type)}${x.description ? " — " + esc(x.description) : ""}${whoNote}</td><td>${x.qty}</td><td class="right">${rs(x.unit_price)}</td><td class="right">${rs(x.qty * x.unit_price)}</td></tr>`;
      }).join("")}
    </tbody></table>
    <div class="rc-sum">
      <div class="rc-qr">${qr}<small>Scan to verify<br/>this receipt</small></div>
      <div class="rc-totals"><table><tbody>
        <tr><td>Subtotal</td><td class="right">${rs(i.subtotal)}</td></tr>
        ${i.discount ? `<tr><td>Discount</td><td class="right">-${rs(i.discount)}</td></tr>` : ""}
        ${i.tax ? `<tr><td>Tax</td><td class="right">${rs(i.tax)}</td></tr>` : ""}
        <tr class="grand"><td>TOTAL</td><td class="right">${rs(i.total)}</td></tr>
      </tbody></table></div>
    </div>
    <div class="rc-words">Amount in words: ${esc(amountInWords(i.total))}</div>
    <div class="rc-note"><b>Return policy:</b> medicines are not returnable once dispensed. Keep this receipt for follow-up or adjustment. ${isPaid ? "Payment received with thanks." : "Please pay the balance at the billing counter."}</div>
    <div class="rc-sign"><div>Patient / Attendant</div><div>Billing Authority</div></div>
    <div class="rc-foot"><b>${esc(name)}</b> · ${esc(addr)}${i.hospital_phone ? " · " + esc(i.hospital_phone) : ""}<br/>Thank you for choosing ${esc(name)}</div>
  </div>`;

  const auditCopy = `<div class="receipt">
    ${receiptBrand(i, "INTERNAL<br/>AUDIT COPY")}
    <div class="rc-meta">
      <div>Invoice<b>${esc(i.invoice_no)}</b></div>
      <div>Created<b>${esc(String(i.created_at || "").slice(0, 16))}</b></div>
      <div>Status<b>${stamp}</b></div>
      <div>Cashier<b>${esc(i.cashier || "-")}</b></div>
      <div>Method<b>${esc(i.payment_method || "-")}</b></div>
      <div>Verification<b>${esc(i.verify_token || "-")}</b></div>
    </div>
    <table class="rc-items"><thead><tr><th>Doctor revenue split</th><th>Contract</th><th class="right">Bill amount</th><th class="right">Doctor share</th></tr></thead><tbody>
      ${splits.map(s => `<tr><td>${esc(s.name)}</td><td>${s.type === "SALARIED" ? "Salary only (hospital keeps bill)" : payTypeLabel(s.type) + " " + (s.pct || 0) + "%"}</td><td class="right">${rs(s.amount)}</td><td class="right">${rs(s.share)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">No doctor-linked items</td></tr>`}
    </tbody></table>
    <div class="rc-sum">
      <div class="rc-qr">${qr}<small>Scan to verify<br/>this receipt</small></div>
      <div class="rc-totals"><table><tbody>
        <tr><td>Pharmacy margin on this bill</td><td class="right">${rs(margin)}</td></tr>
        <tr><td>Discount / Tax</td><td class="right">${rs(i.discount)} / ${rs(i.tax)}</td></tr>
        <tr class="grand"><td>Hospital net credit</td><td class="right">${rs(i.total - splits.reduce((s, x) => s + x.share, 0))}</td></tr>
      </tbody></table></div>
    </div>
    <div class="rc-note">Audit verification &amp; ledger entry code: <b>${esc(i.invoice_no)}-${i.id}</b> · Voiding or receipt changes are logged with the cashier ID.</div>
    <div class="rc-sign"><div>Prepared by</div><div>Checked by</div></div>
    <div class="rc-foot"><b>${esc(name)}</b> · ${esc(addr)} · Internal document — not for patient use</div>
  </div>`;

  openModal("Receipt — " + i.invoice_no, `
  <div class="print-area">
    ${patientCopy}
    ${auditCopy}
  </div>`,
    [{ label: "Print Both Copies", cls: "btn-main", fn: () => window.print() },
     { label: "Close", fn: closeModal }]);
  const modal = document.querySelector(".modal");
  if (modal) modal.classList.add("wide");
}

/* ================= CASH BOOK ================= */
async function viewCashbook() {
  const from = ($("#cb_from") && $("#cb_from").value) || thisMonth() + "-01";
  const to = ($("#cb_to") && $("#cb_to").value) || todayStr();
  const L = await api(`/ledger?from=${from}&to=${to}`);
  const totalIn = L.entries.reduce((s, e) => s + e.received, 0);
  const totalOut = L.entries.reduce((s, e) => s + e.paid, 0);
  set(`
  <div class="page-head"><div><h2>Daily Cash Book</h2><p>Opening ${rs(L.opening)} · Closing balance <b class="${L.closing < 0 ? "red" : ""}" style="color:${L.closing < 0 ? "#c00" : "#070"}">${rs(L.closing)}</b></p></div>
    <div style="display:flex;gap:8px;align-items:center">
      <input type="date" id="cb_from" value="${from}" onchange="viewCashbook()" style="width:150px"/>
      <input type="date" id="cb_to" value="${to}" onchange="viewCashbook()" style="width:150px"/>
      <button class="small info" onclick="setOpening()">Opening cash</button>
      <button class="btn-main" style="width:auto;padding:7px 14px" onclick="manualEntry()">+ Manual entry</button></div></div>
  <div class="help">This is the hospital's money diary. Paid bills add money in. Salaries, expenses and medicine purchases add money out. Closing balance is cash in hand.</div>
  <div class="stats" style="margin-bottom:14px">
    <div class="stat"><div class="lbl">Total Received</div><div class="num green">${rs(totalIn)}</div></div>
    <div class="stat"><div class="lbl">Total Paid</div><div class="num red">${rs(totalOut)}</div></div>
    <div class="stat"><div class="lbl">Net Movement</div><div class="num">${rs(totalIn - totalOut)}</div></div>
  </div>
  <div class="panel" style="padding:0">
    <table><thead><tr><th>Date</th><th>Particulars</th><th>Ref</th><th class="right">Received</th><th class="right">Paid</th><th class="right">Balance</th><th></th></tr></thead><tbody>
    ${L.entries.map(e => `<tr>
      <td>${esc(e.entry_date)}</td><td>${esc(e.particulars)}</td><td class="muted">${esc(e.ref_type || "")}</td>
      <td class="right" style="color:#070">${e.received ? rs(e.received) : ""}</td>
      <td class="right" style="color:#c00">${e.paid ? rs(e.paid) : ""}</td>
      <td class="right"><b>${rs(e.balance)}</b></td>
      <td>${delBtn(`/ledger/${e.id}`, `Delete cash book entry "${e.particulars}"? Balance will be recalculated. System entries (invoice/expense/salary) are better deleted from their own module.`)}</td></tr>`).join("") || `<tr><td colspan="7" class="empty">No entries in range</td></tr>`}
    </tbody></table></div>`);
}
async function setOpening() {
  try {
    const s = await api("/settings");
    openModal("Opening cash in hand", `
      <p class="muted" style="margin-bottom:10px">This is the cash the hospital already had before using this system. All later in/out amounts are added on top.</p>
      <div class="field"><label>Opening balance (Rs)</label><input id="f_ob" type="number" value="${s.opening_balance || 0}"/></div>`,
      [{ label: "Cancel", fn: closeModal },
       { label: "Save", cls: "btn-main", fn: async () => {
          try { await api("/settings", "PUT", { opening_balance: Number(val("f_ob") || 0) }); closeModal(); toast("Opening cash saved"); viewCashbook(); }
          catch (e) { toast(e.message, true); }
        } }]);
  } catch (e) { toast(e.message, true); }
}
function manualEntry() {
  openModal("Manual Cash Book Entry", `
    <div class="form-grid">
      <div class="field"><label>Date *</label><input id="f_date" type="date" value="${todayStr()}"/></div>
      <div class="field"><label>Particulars *</label><input id="f_part" placeholder="e.g. Miscellaneous income"/></div>
      <div class="field"><label>Received (Rs)</label><input id="f_in" type="number" value="0"/></div>
      <div class="field"><label>Paid (Rs)</label><input id="f_out" type="number" value="0"/></div>
      <div class="field full"><label>Notes</label><input id="f_notes"/></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Add Entry", cls: "btn-main", fn: async () => {
        try {
          await api("/ledger", "POST", { entry_date: val("f_date"), particulars: val("f_part"), received: Number(val("f_in") || 0), paid: Number(val("f_out") || 0), notes: val("f_notes") });
          closeModal(); toast("Entry added"); viewCashbook();
        } catch (e) { toast(e.message, true); }
      } }]);
}

/* ================= EXPENSES ================= */
async function viewExpenses() {
  const from = ($("#ex_from") && $("#ex_from").value) || (thisMonth() + "-01");
  const to = ($("#ex_to") && $("#ex_to").value) || todayStr();
  const head = ($("#ex_head") && $("#ex_head").value) || "";
  const [all, heads] = await Promise.all([api("/expenses"), api("/expense-heads")]);
  C.expenses = all;
  C.expenseHeads = heads;
  const rows = all.filter(e => {
    const d = String(e.expense_date || "").slice(0, 10);
    return d >= from && d <= to && (!head || String(e.category) === head);
  });
  const total = rows.reduce((s, e) => s + Number(e.amount || 0), 0);
  const byHead = {};
  for (const e of rows) byHead[e.category] = (byHead[e.category] || 0) + Number(e.amount || 0);
  const headList = Object.entries(byHead).sort((a, b) => b[1] - a[1]);
  set(`
  <div class="page-head"><div><h2>Expenses</h2><p>Money out, filed under a head you control</p></div>
    <div style="display:flex;gap:8px">
      <button class="small info" onclick="manageHeads()">Expense heads</button>
      <button class="btn-main" style="width:auto;padding:7px 14px" onclick="expenseForm()">+ Add expense</button>
    </div></div>
  <div class="help">Create heads such as <b>Utility</b>, <b>Rent</b> or <b>Maintenance</b>, then add each bill under the right head. Every expense is also written to the cash book.</div>
  <div class="panel" style="padding:10px;margin-bottom:12px">
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
      <div class="field" style="margin:0"><label>From</label><input type="date" id="ex_from" value="${from}" onchange="viewExpenses()"/></div>
      <div class="field" style="margin:0"><label>To</label><input type="date" id="ex_to" value="${to}" onchange="viewExpenses()"/></div>
      <div class="field" style="margin:0"><label>Head</label><select id="ex_head" onchange="viewExpenses()"><option value="">All heads</option>${heads.map(h => `<option ${head === h.name ? "selected" : ""}>${esc(h.name)}</option>`).join("")}</select></div>
      <div style="margin-left:auto;text-align:right"><div class="muted">Total for range</div><b style="font-size:20px;color:#c00">${rs(total)}</b></div>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
      ${headList.map(([n, v]) => `<span class="tag info">${esc(n)}: ${rs(v)}</span>`).join("") || `<span class="muted">No expenses in this range</span>`}
    </div>
  </div>
  <div class="panel" style="padding:0">
    <table><thead><tr><th>Date</th><th>Head</th><th>Details</th><th>Mode</th><th>Receipt Ref</th><th class="right">Amount</th><th>Approved By</th><th></th></tr></thead><tbody>
    ${rows.map(e => `<tr>
      <td>${esc(e.expense_date)}</td><td><span class="tag info">${esc(e.category)}</span></td>
      <td class="muted">${esc(e.notes || "-")}</td><td>${esc(e.payment_mode)}</td><td class="muted">${esc(e.receipt_ref || "-")}</td>
      <td class="right"><b style="color:#c00">${rs(e.amount)}</b></td><td class="muted">${esc(e.approved_name || "-")}</td>
      <td>${delBtn(`/expenses/${e.id}`, `Delete expense "${e.category} ${rs(e.amount)}"? Its cash book entry is removed too.`)}</td></tr>`).join("") || `<tr><td colspan="8" class="empty">No expenses in this range</td></tr>`}
    </tbody></table></div>`);
}
function expenseForm() {
  const heads = C.expenseHeads || [];
  openModal("Add Expense", `
    <div class="form-grid">
      <div class="field"><label>Date *</label><input id="f_date" type="date" value="${todayStr()}"/></div>
      <div class="field"><label>Expense head *</label><select id="f_cat">
        ${heads.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join("") || `<option value="">— no heads yet —</option>`}
      </select></div>
      <div class="field full"><label>…or type a new head (optional)</label><input id="f_newhead" placeholder="e.g. Electricity bill, Rent, Cleaning"/></div>
      <div class="field"><label>Amount (Rs) *</label><input id="f_amt" type="number"/></div>
      <div class="field"><label>Payment Mode</label><select id="f_mode"><option>Cash</option><option>Card</option><option>Bank</option></select></div>
      <div class="field"><label>Receipt / Voucher Ref</label><input id="f_ref"/></div>
      <div class="field"><label>Details / notes</label><input id="f_notes" placeholder="What was bought or paid for"/></div>
    </div>
    <p class="muted">Expense heads are reusable. Manage them on the Expenses page with <b>Expense heads</b>.</p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save Expense", cls: "btn-main", fn: async () => {
        try {
          const amt = Number(val("f_amt"));
          if (!(amt > 0)) { toast("Enter an amount greater than zero", true); return; }
          let headId = Number(val("f_cat")) || null;
          let cat = (heads.find(h => h.id === headId) || {}).name || "";
          const newHead = val("f_newhead").trim();
          if (newHead) {
            const h = await api("/expense-heads", "POST", { name: newHead });
            headId = h.id;
            cat = h.name;
          }
          if (!cat) { toast("Choose or create an expense head", true); return; }
          await api("/expenses", "POST", { expense_date: val("f_date"), head_id: headId, category: cat, amount: amt, payment_mode: val("f_mode"), receipt_ref: val("f_ref"), notes: val("f_notes") });
          closeModal(); toast("Expense added to the cash book"); viewExpenses();
        } catch (e) { toast(e.message, true); }
      } }]);
}
function headName(id) { return ((C.expenseHeads || []).find(h => h.id === id) || {}).name || ""; }
async function manageHeads() {
  const heads = await api("/expense-heads");
  C.expenseHeads = heads;
  openModal("Expense heads", `
    <div class="help" style="margin-top:0">Use heads to group spending: <b>Utility</b>, <b>Rent</b>, <b>Maintenance</b>, <b>Supplies</b>…</div>
    <div style="display:flex;gap:8px;margin-bottom:12px">
      <input id="h_new" placeholder="New head name" style="flex:1" onkeydown="if(event.key==='Enter')saveHead()"/>
      <button class="small okb" onclick="saveHead()">+ Add head</button>
    </div>
    <table><thead><tr><th>Head</th><th class="right">Expenses</th><th></th></tr></thead><tbody>
      ${heads.map(h => `<tr><td><b>${esc(h.name)}</b></td><td class="right">${Number(h.used || 0)}</td>
        <td class="row-actions">
          <button class="small info" onclick="renameHead(${h.id})">Rename</button>
          ${Number(h.used || 0) ? `<span class="muted">in use</span>` : `<button class="small danger" onclick="deleteHead(${h.id})">Delete</button>`}
        </td></tr>`).join("") || `<tr><td colspan="3" class="empty">No heads yet</td></tr>`}
    </tbody></table>
    <p class="muted">A head that already has expenses cannot be deleted — rename it instead, so old reports stay correct.</p>`,
    [{ label: "Close", fn: closeModal }]);
}
async function saveHead() {
  const name = val("h_new").trim();
  if (!name) { toast("Type a head name", true); return; }
  try { await api("/expense-heads", "POST", { name }); toast("Head added"); manageHeads(); }
  catch (e) { toast(e.message, true); }
}
async function renameHead(id) {
  const old = headName(id);
  const name = prompt("New name for " + old, old);
  if (name === null) return;
  if (!name.trim()) { toast("Name cannot be empty", true); return; }
  try { await api(`/expense-heads/${id}`, "PUT", { name: name.trim() }); toast("Head renamed"); manageHeads(); }
  catch (e) { toast(e.message, true); }
}
async function deleteHead(id) {
  const name = headName(id);
  if (!confirm(`Delete expense head "${name}"?`)) return;
  try { await api(`/expense-heads/${id}`, "DELETE"); toast("Head deleted"); manageHeads(); }
  catch (e) { toast(e.message, true); }
}

/* ================= PAYROLL ================= */

async function viewPayroll() {
  const month = ($("#pr_month") && $("#pr_month").value) || thisMonth();
  const D = await api(`/payroll?month=${month}`);
  C.payroll = D;
  const totalDue = D.rows.reduce((s, r) => s + Number(r.due || r.basic || 0), 0);
  const totalPaid = D.rows.reduce((s, r) => s + Number(r.paid_amount || 0), 0);
  set(`
  <div class="page-head"><div><h2>Salaries</h2><p>What to pay this month, including doctor commission</p></div>
    <div style="display:flex;gap:8px;align-items:center">
      <input type="month" id="pr_month" value="${month}" onchange="viewPayroll()" style="width:160px"/>
      <button class="small info" onclick="staffForm()">+ Add staff</button>
    </div></div>
  <div class="help">Due amount for a doctor is salary, commission, or both — matching how they were set up on the Doctors page. Paying here also records money going out in the cash book.</div>
  <div class="stats" style="margin-bottom:14px">
    <div class="stat"><div class="lbl">Total due</div><div class="num">${rs(totalDue)}</div></div>
    <div class="stat"><div class="lbl">Paid</div><div class="num green">${rs(totalPaid)}</div></div>
    <div class="stat"><div class="lbl">Still to pay</div><div class="num red">${rs(Math.max(0, totalDue - totalPaid))}</div></div>
    <div class="stat"><div class="lbl">Rent / electricity this month</div><div class="num">${rs(D.fixedExpenses)}</div></div>
  </div>
  <div class="panel" style="padding:0">
    <table><thead><tr><th>Name</th><th>Role</th><th>Pay type</th><th class="right">Due</th><th class="right">Paid</th><th class="right">Remaining</th><th>Status</th><th></th></tr></thead><tbody>
    ${D.rows.map(r => {
      const due = Number(r.due || r.basic || 0), paid = Number(r.paid_amount || 0);
      const tagCls = payTypeOf(r.employment_type) === "COMMISSION" ? "warn" : payTypeOf(r.employment_type) === "BOTH" ? "ok" : "info";
      return `<tr>
      <td><b>${esc(r.name)}</b>${r.etype === "Doctor" && r.commission_due ? `<div class="muted">Salary ${rs(r.salary || 0)} + commission ${rs(r.commission_due)}</div>` : ""}</td>
      <td>${esc(r.designation || "-")}</td>
      <td>${r.etype === "Doctor" ? `<span class="tag ${tagCls}">${payTypeLabel(r.employment_type)}</span>` : "Staff"}</td>
      <td class="right">${rs(due)}</td><td class="right" style="color:#070">${rs(paid)}</td>
      <td class="right" style="color:#c00">${rs(Math.max(0, due - paid))}</td>
      <td><span class="tag ${r.status === "Paid" ? "ok" : r.status === "Partial" ? "warn" : "bad"}">${esc(r.status || "Pending")}</span></td>
      <td class="row-actions">
        <button class="small okb" onclick="paySalary('${r.etype}',${r.id},${due},'${esc(r.name).replace(/'/g, "\\'")}')">Pay</button>
        <button class="small info" onclick="personHistory('${r.etype}',${r.id})">History</button>
        <button class="small info" onclick="showSlip('${r.etype}',${r.id},'${esc(r.name).replace(/'/g, "\\'")}')">Payslip</button>
        ${r.etype === "Staff" ? `<button class="small info" onclick="staffForm(${r.id})">Edit</button>` : ""}
        ${r.paid_amount ? `<button class="small danger" onclick="delPayroll('${r.etype}',${r.id},'${esc(r.name).replace(/'/g, "\\'")}')">Undo pay</button>` : ""}</td></tr>`;
    }).join("")}
    </tbody></table></div>`);
}
function paySalary(a, b, c, d) {
  const el = a && a.dataset ? a : null;
  const type = el ? el.dataset.type : a, id = el ? Number(el.dataset.id) : Number(b), due = el ? Number(el.dataset.due) : Number(c), name = el ? el.dataset.name : d;
  const month = $("#pr_month").value;
  const row = (C.payroll.rows || []).find(r => r.etype === type && r.id === id);
  openModal(`Pay ${name}`, `
    <div class="form-grid">
      <div class="field"><label>Month</label><input value="${month}" disabled/></div>
      <div class="field"><label>Amount to pay now (Rs) *</label><input id="f_amt" type="number" value="${Math.max(0, due - Number(row?.paid_amount || 0))}"/></div>
      <div class="field"><label>Extra / overtime (Rs)</label><input id="f_ot" type="number" value="0"/></div>
      <div class="field"><label>Deductions (Rs)</label><input id="f_ded" type="number" value="0"/></div>
      <div class="field full"><label>Payment date</label><input id="f_date" type="date" value="${todayStr()}"/></div>
    </div>
    <p class="muted">${esc(row?.formula || "Due amount is calculated automatically.")} You can pay in parts.</p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Record payment", cls: "okb", fn: async () => {
        try {
          const r = await api("/payroll/pay", "POST", { employee_type: type, employee_id: id, month, basic: due, overtime: Number(val("f_ot") || 0), deductions: Number(val("f_ded") || 0), amount: Number(val("f_amt")), payment_date: val("f_date") });
          closeModal(); toast("Paid (" + r.status + ")"); viewPayroll();
        } catch (e) { toast(e.message, true); }
      } }]);
}
async function showSlip(a, b, c) {
  const el = a && a.dataset ? a : null;
  const type = el ? el.dataset.type : a, id = el ? Number(el.dataset.id) : Number(b), name = el ? el.dataset.name : c;
  const month = $("#pr_month").value;
  const s = await api(`/payroll/slip?type=${type}&id=${id}&month=${month}`);
  const net = Number(s.net);
  openModal("Payslip - " + name, `
  <div class="print-area">
    <div class="receipt">
      <h4>PAYSLIP<br/>${esc(s.hospital)}</h4>
      <div class="rc-sub">Pay Period: ${esc(s.month)}</div>
      <div class="line"></div>
      <table>
        <tr><td>Date of Joining: ${esc(s.joining_date)}</td><td>Employee Name: ${esc(s.name)}</td></tr>
        <tr><td>Pay Period: ${esc(s.month)}</td><td>Designation: ${esc(s.designation)}</td></tr>
        <tr><td>Pay type: ${esc(payTypeLabel(s.employment_type))}</td><td>&nbsp;</td></tr>
      </table>
      <div class="line"></div>
      <table>
        <thead><tr><th>Earnings</th><th style="text-align:right">Amount</th><th>Deductions</th><th style="text-align:right">Amount</th></tr></thead>
        <tbody>
          <tr><td>Salary</td><td style="text-align:right">${rs(s.basic)}</td><td>Deductions</td><td style="text-align:right">${rs(s.deductions)}</td></tr>
          ${s.commission ? `<tr><td>Commission</td><td style="text-align:right">${rs(s.commission)}</td><td></td><td></td></tr>` : ""}
          <tr><td>Overtime / extra</td><td style="text-align:right">${rs(s.overtime)}</td><td></td><td></td></tr>
          <tr><td><b>Total earnings</b></td><td style="text-align:right"><b>${rs(Number(s.basic) + Number(s.commission || 0) + Number(s.overtime))}</b></td><td><b>Total deductions</b></td><td style="text-align:right"><b>${rs(s.deductions)}</b></td></tr>
          <tr class="tot"><td>NET PAY</td><td style="text-align:right">${rs(net)}</td><td>Paid so far</td><td style="text-align:right">${rs(s.paid)}</td></tr>
        </tbody>
      </table>
      <div class="foot">${numberWords(net).toUpperCase()} RUPEES ONLY<br/><br/>
      Employer Signature: __________________ &nbsp;&nbsp; Employee Signature: __________________</div>
    </div>
  </div>`,
    [{ label: "Print Payslip", cls: "btn-main", fn: () => window.print() },
     { label: "Close", fn: closeModal }]);
}
/* Full salary/commission payment history for one doctor or staff member. */
async function personHistory(type, id) {
  try {
    const H = await api(`/payroll/history?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`);
    const e = H.employee, s = H.summary;
    const payTag = type === "Doctor"
      ? `<span class="tag ${payTypeOf(e.employment_type) === "SALARIED" ? "info" : payTypeOf(e.employment_type) === "COMMISSION" ? "warn" : "ok"}">${payTypeLabel(e.employment_type)}</span>`
      : `<span class="tag info">Salary</span>`;
    const payLine = type === "Doctor"
      ? (e.employment_type === "SALARIED" ? `Monthly salary ${rs(e.salary)}`
        : e.employment_type === "COMMISSION" ? `Commission ${e.commission_percentage}% of paid OPD/procedures`
        : `Salary ${rs(e.salary)} + ${e.commission_percentage}% commission`)
        + (e.opd_fee != null ? ` · OPD fee ${rs(e.opd_fee)}` : "")
      : `Monthly salary ${rs(e.salary)}`;
    const monthsHtml = H.months.length ? H.months.map(m => `
      <tr>
        <td><b>${esc(m.month)}</b>${m.payments.length ? `<div class="muted">${m.payments.length} payment${m.payments.length > 1 ? "s" : ""}</div>` : ""}</td>
        <td class="right">${rs(m.due)}</td>
        <td class="right">${rs(m.overtime)}</td>
        <td class="right">${rs(m.deductions)}</td>
        <td class="right" style="color:#070">${rs(m.paid)}</td>
        <td class="right" style="color:#c00">${rs(m.remaining)}</td>
        <td><span class="tag ${m.status === "Paid" ? "ok" : m.status === "Partial" ? "warn" : "bad"}">${esc(m.status)}</span></td>
        <td class="muted">${esc(m.payment_date || "-")}</td>
      </tr>`).join("") : `<tr><td colspan="8" class="empty">No salary payments recorded yet</td></tr>`;
    const txnHtml = H.payments.length ? H.payments.map(t => `
      <tr>
        <td>${esc(t.date || "-")}</td>
        <td>${esc(t.month || "-")}</td>
        <td class="right" style="color:#070"><b>${rs(t.amount)}</b></td>
        <td class="muted">${esc(t.particulars || "")}</td>
      </tr>`).join("") : `<tr><td colspan="4" class="empty">No individual payments yet</td></tr>`;
    openModal(`Payment history — ${e.name}`, `
    <div class="print-area">
      <div class="help" style="margin-bottom:12px">
        <b>${esc(e.name)}</b> · ${esc(e.designation)} ${payTag}<br/>
        ${e.cnic ? `CNIC: ${esc(e.cnic)} · ` : ""}${e.joining_date ? `Joined: ${esc(e.joining_date)} · ` : ""}${payLine}
        ${e.consultation_hours ? `<br/>Hours: ${esc(e.consultation_hours)}` : ""}
      </div>
      <div class="stats" style="margin-bottom:14px">
        <div class="stat"><div class="lbl">Total paid (all time)</div><div class="num green">${rs(s.total_paid)}</div></div>
        <div class="stat"><div class="lbl">Outstanding</div><div class="num red">${rs(s.total_remaining)}</div></div>
        <div class="stat"><div class="lbl">Payments made</div><div class="num">${s.payment_count}</div></div>
        <div class="stat"><div class="lbl">Last paid</div><div class="num" style="font-size:15px">${esc(s.last_payment || "-")}</div></div>
      </div>
      <p class="muted" style="margin-bottom:10px">This month (${esc(s.current_month)}): due <b>${rs(s.current_due)}</b>, paid ${rs(s.current_paid)}, remaining ${rs(Math.max(0, s.current_due - s.current_paid))}.</p>
      <h4 style="margin:10px 0 6px">Month-by-month salary</h4>
      <div class="panel" style="padding:0;margin-bottom:16px">
        <table><thead><tr><th>Month</th><th class="right">Due</th><th class="right">Extra</th><th class="right">Deductions</th><th class="right">Paid</th><th class="right">Remaining</th><th>Status</th><th>Last paid on</th></tr></thead>
        <tbody>${monthsHtml}</tbody></table>
      </div>
      <h4 style="margin:10px 0 6px">Every individual payment</h4>
      <div class="panel" style="padding:0">
        <table><thead><tr><th>Date</th><th>For month</th><th class="right">Amount</th><th>Particulars</th></tr></thead>
        <tbody>${txnHtml}</tbody></table>
      </div>
    </div>`,
      [{ label: "Print", cls: "btn-main", fn: () => window.print() },
       { label: "Close", fn: closeModal }]);
    const modal = document.querySelector(".modal");
    if (modal) modal.classList.add("wide");
  } catch (err) { toast(err.message, true); }
}
function numberWords(num) {
  num = Math.round(Number(num) || 0);
  if (num === 0) return "Zero";
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n) => n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? " " + a[n % 10] : "");
  const three = (n) => n > 99 ? a[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + two(n % 100) : "") : two(n);
  let s = "";
  const cr = Math.floor(num / 1e7); num %= 1e7;
  const la = Math.floor(num / 1e5); num %= 1e5;
  const th = Math.floor(num / 1e3); num %= 1e3;
  if (cr) s += two(cr) + " Crore ";
  if (la) s += two(la) + " Lakh ";
  if (th) s += two(th) + " Thousand ";
  if (num) s += three(num);
  return s.trim();
}

/* ================= REPORTS ================= */
function isoShift(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function reportRange(kind) {
  const today = todayStr();
  let from = today, to = today;
  if (kind === "yesterday") { from = to = isoShift(today, -1); }
  else if (kind === "week") {
    const d = new Date(today + "T00:00:00Z");
    const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
    from = isoShift(today, -dow);
    to = today;
  } else if (kind === "month") { from = thisMonth() + "-01"; to = today; }
  else if (kind === "lastmonth") {
    const last = isoShift(thisMonth() + "-01", -1);
    from = last.slice(0, 7) + "-01";
    to = last;
  }
  viewReports(from, to);
}
async function viewReports(fromArg, toArg) {
  const from = fromArg || ($("#rp_from") && $("#rp_from").value) || (thisMonth() + "-01");
  const to = toArg || ($("#rp_to") && $("#rp_to").value) || todayStr();
  const cMonth = ($("#rp_month") && $("#rp_month").value) || to.slice(0, 7);
  const [R, Cx] = await Promise.all([
    api(`/reports/money?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
    api(`/reports/commissions?month=${encodeURIComponent(cMonth)}`).catch(() => null),
  ]);
  const S = R.summary;
  const paidRows = R.invoices || [];
  const expRows = R.expensesList || [];
  const totalDay = R.days.reduce((a, d) => ({
    bills: a.bills + d.bills, bill_income: a.bill_income + d.bill_income, expenses: a.expenses + d.expenses,
    cash_in: a.cash_in + d.cash_in, cash_out: a.cash_out + d.cash_out, net: a.net + d.net,
  }), { bills: 0, bill_income: 0, expenses: 0, cash_in: 0, cash_out: 0, net: 0 });
  set(`
  <div class="page-head"><div><h2>Reports</h2><p>Money in, money out and detailed breakdowns for any date range</p></div></div>
  <div class="panel" style="padding:10px;margin-top:0">
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
      <div class="field" style="margin:0"><label>From</label><input type="date" id="rp_from" value="${from}" onchange="viewReports()"/></div>
      <div class="field" style="margin:0"><label>To</label><input type="date" id="rp_to" value="${to}" onchange="viewReports()"/></div>
      <button class="small btn-main" style="width:auto;padding:7px 14px" onclick="viewReports()">Apply</button>
      <span class="muted" style="margin-left:auto">${from === to ? "Single-day report" : "Range report"} · ${R.days.length} active day(s)</span>
    </div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">
      <button class="small info" onclick="reportRange('today')">Today</button>
      <button class="small info" onclick="reportRange('yesterday')">Yesterday</button>
      <button class="small info" onclick="reportRange('week')">This week</button>
      <button class="small info" onclick="reportRange('month')">This month</button>
      <button class="small info" onclick="reportRange('lastmonth')">Last month</button>
    </div>
  </div>
  <div class="stats" style="margin-top:14px">
    <div class="stat"><div class="lbl">Money in (cash)</div><div class="num green">${rs(S.cash_in)}</div></div>
    <div class="stat"><div class="lbl">Money out (cash)</div><div class="num red">${rs(S.cash_out)}</div></div>
    <div class="stat"><div class="lbl">Net cash</div><div class="num ${S.net_cash < 0 ? "red" : "green"}">${rs(S.net_cash)}</div></div>
    <div class="stat"><div class="lbl">Cash in hand</div><div class="num">${rs(S.cash_in_hand)}</div><div class="muted">up to ${esc(to)}</div></div>
  </div>
  <div class="stats" style="margin-top:10px">
    <div class="stat"><div class="lbl">Bill income</div><div class="num">${rs(S.bill_income)}</div><div class="muted">${S.paid_count} paid bill(s)</div></div>
    <div class="stat"><div class="lbl">Expenses recorded</div><div class="num">${rs(S.expenses)}</div><div class="muted">${S.expense_count} entry(ies)</div></div>
    <div class="stat"><div class="lbl">Pharmacy margin</div><div class="num">${rs(S.pharmacy_margin)}</div><div class="muted">on paid bills in range</div></div>
    <div class="stat"><div class="lbl">Unpaid bills now</div><div class="num red">${rs(S.unpaid_total)}</div><div class="muted">${S.unpaid_count} bill(s)</div></div>
  </div>
  <div class="panel"><h3>Day-by-day money</h3>
    <table><thead><tr><th>Date</th><th class="right">Bills</th><th class="right">Bill income</th><th class="right">Expenses</th><th class="right">Cash in</th><th class="right">Cash out</th><th class="right">Net</th></tr></thead><tbody>
      ${R.days.map(d => `<tr><td><b>${esc(d.date)}</b></td><td class="right">${d.bills}</td><td class="right">${rs(d.bill_income)}</td>
        <td class="right">${rs(d.expenses)}</td><td class="right" style="color:#070">${rs(d.cash_in)}</td>
        <td class="right" style="color:#c00">${rs(d.cash_out)}</td>
        <td class="right"><b style="color:${d.net < 0 ? "#c00" : "#070"}">${rs(d.net)}</b></td></tr>`).join("") || `<tr><td colspan="7" class="empty">No money movement in this range</td></tr>`}
    </tbody><tfoot><tr><th>TOTAL</th><th class="right">${totalDay.bills}</th><th class="right">${rs(totalDay.bill_income)}</th>
      <th class="right">${rs(totalDay.expenses)}</th><th class="right">${rs(totalDay.cash_in)}</th><th class="right">${rs(totalDay.cash_out)}</th>
      <th class="right">${rs(totalDay.net)}</th></tr></tfoot></table>
  </div>
  <div class="two">
    <div class="panel" style="margin-top:14px"><h3>Expenses by head</h3>
      <table><thead><tr><th>Head</th><th class="right">Entries</th><th class="right">Amount</th></tr></thead><tbody>
        ${(R.heads || []).map(h => `<tr><td>${esc(h.name)}</td><td class="right">${h.n}</td><td class="right"><b>${rs(h.amount)}</b></td></tr>`).join("") || `<tr><td colspan="3" class="empty">No expenses</td></tr>`}
      </tbody></table>
    </div>
    <div class="panel" style="margin-top:14px"><h3>Income by service type</h3>
      <table><thead><tr><th>Type</th><th class="right">Qty</th><th class="right">Amount</th></tr></thead><tbody>
        ${(R.types || []).map(t => `<tr><td>${esc(t.name)}</td><td class="right">${t.qty}</td><td class="right"><b>${rs(t.amount)}</b></td></tr>`).join("") || `<tr><td colspan="3" class="empty">No paid bills</td></tr>`}
      </tbody></table>
    </div>
  </div>
  <div class="two">
    <div class="panel" style="margin-top:14px"><h3>Payment methods</h3>
      <table><thead><tr><th>Method</th><th class="right">Bills</th><th class="right">Amount</th></tr></thead><tbody>
        ${(R.modes || []).map(m => `<tr><td>${esc(m.name)}</td><td class="right">${m.n}</td><td class="right"><b>${rs(m.amount)}</b></td></tr>`).join("") || `<tr><td colspan="3" class="empty">No paid bills</td></tr>`}
      </tbody></table>
    </div>
    <div class="panel" style="margin-top:14px"><h3>Cash book sources</h3>
      <table><thead><tr><th>Source</th><th class="right">In</th><th class="right">Out</th></tr></thead><tbody>
        ${(R.refTypes || []).map(t => `<tr><td>${esc(t.name)}</td><td class="right" style="color:#070">${rs(t.received)}</td><td class="right" style="color:#c00">${rs(t.paid)}</td></tr>`).join("") || `<tr><td colspan="3" class="empty">No cash movement</td></tr>`}
      </tbody></table>
    </div>
  </div>
  <div class="panel"><h3>Revenue by doctor (billed)</h3>
    <table><thead><tr><th>Doctor</th><th class="right">Items</th><th class="right">Billed</th></tr></thead><tbody>
      ${(R.doctors || []).map(d => `<tr><td>${esc(d.name)}</td><td class="right">${d.n}</td><td class="right"><b>${rs(d.amount)}</b></td></tr>`).join("") || `<tr><td colspan="3" class="empty">No doctor-linked paid items</td></tr>`}
    </tbody></table>
  </div>
  <div class="two">
    <div class="panel" style="margin-top:14px"><h3>Paid bills in range (${paidRows.length})</h3>
      <table><thead><tr><th>Date</th><th>Invoice</th><th>Patient</th><th>Method</th><th class="right">Total</th><th></th></tr></thead><tbody>
        ${paidRows.slice(0, 100).map(i => `<tr><td>${esc(String(i.paid_on || "").slice(0, 16))}</td><td><b>${esc(i.invoice_no)}</b></td>
          <td>${esc(i.patient_name)}<div class="muted">${esc(i.mrn)}</div></td><td>${esc(i.payment_method)}</td>
          <td class="right"><b>${rs(i.total)}</b></td><td><button class="small info" onclick="showReceipts(${i.id})">Receipt</button></td></tr>`).join("") || `<tr><td colspan="6" class="empty">No paid bills</td></tr>`}
      </tbody></table>${paidRows.length > 100 ? `<p class="muted">Showing first 100 of ${paidRows.length}.</p>` : ""}
    </div>
    <div class="panel" style="margin-top:14px"><h3>Expenses in range (${expRows.length})</h3>
      <table><thead><tr><th>Date</th><th>Head</th><th>Details</th><th class="right">Amount</th></tr></thead><tbody>
        ${expRows.slice(0, 100).map(e => `<tr><td>${esc(e.expense_date)}</td><td><span class="tag info">${esc(e.category)}</span></td>
          <td class="muted">${esc(e.notes || "-")}</td><td class="right"><b>${rs(e.amount)}</b></td></tr>`).join("") || `<tr><td colspan="4" class="empty">No expenses</td></tr>`}
      </tbody></table>${expRows.length > 100 ? `<p class="muted">Showing first 100 of ${expRows.length}.</p>` : ""}
    </div>
  </div>
  <div class="panel"><h3>Unpaid bills (as of today)</h3>
    <table><thead><tr><th>Invoice</th><th>Date</th><th>Patient</th><th class="right">Total</th><th></th></tr></thead><tbody>
      ${(R.unpaidList || []).map(i => `<tr><td><b>${esc(i.invoice_no)}</b></td><td>${esc(String(i.created_at || "").slice(0, 10))}</td>
        <td>${esc(i.patient_name)}<div class="muted">${esc(i.mrn)}</div></td><td class="right"><b>${rs(i.total)}</b></td>
        <td class="row-actions"><button class="small okb" onclick="payInvoice(${i.id})">Pay</button><button class="small info" onclick="showReceipts(${i.id})">Receipt</button></td></tr>`).join("") || `<tr><td colspan="5" class="empty">All bills are paid</td></tr>`}
    </tbody></table>
  </div>
  ${Cx ? `<div class="panel"><h3>Doctor pay — <input type="month" id="rp_month" value="${cMonth}" onchange="viewReports()" style="width:150px;font-size:13px;padding:2px 4px"/></h3>
    <table><thead><tr><th>Doctor</th><th>Pay type</th><th>How it is calculated</th><th class="right">OPD</th><th class="right">Procedures</th><th class="right">Due</th><th class="right">Paid</th><th class="right">Remaining</th></tr></thead><tbody>
      ${(Cx.doctors || []).map(d => `<tr><td><b>${esc(d.name)}</b><div class="muted">${d.bills} bills · ${d.appts} completed visits</div></td>
        <td>${payTypeTag(d)}</td><td class="muted">${esc(d.formula)}</td><td class="right">${rs(d.opd_rev)}</td><td class="right">${rs(d.proc_rev)}</td>
        <td class="right"><b>${rs(d.payout)}</b></td><td class="right">${rs(d.paid)}</td><td class="right" style="color:#c00">${rs(d.pending)}</td></tr>`).join("")}
    </tbody></table>
    <p class="muted">Salary-only: due = monthly salary. Commission: due = (OPD + procedures) × %. Salary + commission: both.</p>
  </div>` : ""}
  `);
}

/* ================= AUDIT & USERS ================= */

async function viewAudit() {
  const [a, u, bs] = await Promise.all([
    api("/audit"),
    api("/users"),
    api("/backup/status").catch(() => ({ tables: {}, rows: 0, backups: [] })),
  ]);
  set(`
  <div class="page-head"><div><h2>Users & activity log</h2><p>Who can log in, and a history of important actions</p></div>
    <button class="btn-main" style="width:auto;padding:7px 14px" onclick="userForm()">+ Add user</button></div>
  <div class="panel">
    <h3>Database &amp; automatic backups</h3>
    <p class="muted" style="margin-top:0">Your data is a private SQLite database inside Cloudflare Durable Object <b>HMSDatabase / main</b>. It is <b>not</b> D1, so it does not appear in the D1 list in Cloudflare. A full backup runs automatically every night at 01:30 Pakistan time, and the last 14 backups are kept safely in Cloudflare KV.</p>
    <div class="stats" style="margin-bottom:10px">
      <div class="stat"><div class="lbl">Tables</div><div class="num">${Object.keys(bs.tables || {}).length}</div></div>
      <div class="stat"><div class="lbl">Rows of data</div><div class="num">${Number(bs.rows || 0).toLocaleString()}</div></div>
      <div class="stat"><div class="lbl">Backups kept</div><div class="num">${(bs.backups || []).length}</div></div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button class="small okb" onclick="runBackup(this)">Run backup now</button>
      ${(bs.backups || []).length ? `<span class="muted">Latest backup: ${esc(String(bs.backups[0]).replace("daily/", "").replace(".json", ""))}</span>` : `<span class="muted">No backup yet — click Run backup now.</span>`}
    </div>
  </div>
  <div class="panel danger-zone">
    <h3>Delete all data</h3>
    <p class="muted" style="margin-top:0">Removes every patient, visit, doctor, staff member, medical note, admission, bill, medicine, salary, expense and ledger entry. <b>Login accounts are kept.</b> This cannot be undone — run a backup first if you may need the data back.</p>
    <button class="small danger" onclick="resetAllData()">Delete all data</button>
  </div>
  <div class="two">
    <div class="panel" style="margin-top:0"><h3>Login accounts</h3>
      <table><thead><tr><th>Username</th><th>Role</th><th>Name</th><th>CNIC</th><th></th></tr></thead><tbody>
      ${u.map(x => `<tr><td><b>${esc(x.username)}</b></td><td><span class="tag info">${esc(x.role)}</span></td><td>${esc(x.full_name || "-")}</td><td class="muted">${esc(x.cnic || "-")}</td>
        <td><button class="small info" onclick="userForm(${JSON.stringify(x).replace(/"/g, "&quot;")})">Edit</button>
        ${x.username !== USER.username ? `<button class="small danger" data-id="${x.id}" data-name="${esc(x.username)}" onclick="delUser(this)">Delete</button>` : `<span class="muted">you</span>`}</td></tr>`).join("")}
      </tbody></table>
      <p class="muted" style="margin-top:8px">Front desk: patients, visits, bills. Pharmacy: stock and bills. Doctor: medical notes. Admin: everything including salaries.</p>
    </div>
    <div class="panel" style="margin-top:0"><h3>Audit Trail</h3>
      <table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Details</th></tr></thead><tbody>
      ${a.slice(0, 50).map(x => `<tr><td class="muted">${esc((x.created_at || "").slice(5, 16))}</td><td>${esc(x.username || "-")}</td>
        <td><span class="tag">${esc(x.action)}</span></td><td class="muted">${esc((x.details || "").slice(0, 60))}</td></tr>`).join("")}
      </tbody></table></div>
  </div>`);
}
async function runBackup(btn) {
  if (btn) { btn.disabled = true; btn.textContent = "Backing up..."; }
  try {
    const r = await api("/backup/run", "POST");
    toast(`Backup saved — ${r.tables} tables, ${r.rows} rows`);
    viewAudit();
  } catch (e) {
    toast(e.message, true);
    if (btn) { btn.disabled = false; btn.textContent = "Run backup now"; }
  }
}
function resetAllData() {
  openModal("Delete all data", `
    <div class="help" style="margin-top:0;border-color:#d88;background:#fff8f8;color:#700"><b>This cannot be undone.</b> Every patient, visit, doctor, staff member, medical note, admission, bill, medicine, salary, expense and cash-book entry will be deleted. <b>Login accounts are kept.</b></div>
    <div class="form-grid"><div class="field full"><label>Type DELETE to confirm</label><input id="f_confirm" autocomplete="off" placeholder="DELETE"/></div></div>
    <p class="muted" style="margin-top:8px">Tip: click <b>Run backup now</b> first if you may want the data back.</p>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Delete everything", cls: "danger", fn: async () => {
        if (val("f_confirm").toUpperCase() !== "DELETE") { toast("Type DELETE to confirm", true); return; }
        try {
          const r = await api("/admin/reset", "POST", { confirm: "DELETE" });
          closeModal();
          toast(`All data deleted (${Number(r.total || 0).toLocaleString()} rows)`);
          C = {};
          viewAudit();
        } catch (e) { toast(e.message, true); }
     } }]);
}
function userForm(u) {
  const edit = !!u;
  openModal(edit ? `Edit user — ${u.username}` : "Add User", `
    <div class="form-grid">
      <div class="field"><label>Username *</label><input id="f_un" value="${edit ? esc(u.username) : ""}" ${edit ? "disabled" : ""}/></div>
      <div class="field"><label>Password ${edit ? "(leave blank to keep)" : "*"}</label><input id="f_pw" type="text" autocomplete="new-password"/></div>
      <div class="field"><label>Role *</label><select id="f_role">${["Admin", "Receptionist", "Pharmacist", "Doctor"].map(r => `<option ${edit && r === u.role ? "selected" : ""}>${r}</option>`).join("")}</select></div>
      <div class="field"><label>Full Name</label><input id="f_fn" value="${edit ? esc(u.full_name || "") : ""}"/></div>
      <div class="field full"><label>CNIC *</label><input id="f_cnic" placeholder="12345-1234567-1" required value="${edit ? esc(u.cnic || "") : ""}"/></div>
    </div>
    ${edit ? `<p class="muted">To change the password, type a new one. Blank keeps the current password. Changing another user's password signs them out.</p>` : ""}`,
    [{ label: "Cancel", fn: closeModal },
     { label: edit ? "Save changes" : "Create User", cls: "btn-main", fn: async () => {
        try {
          const cnic = askCnic("f_cnic");
          if (!cnic) return;
          if (edit) {
            await api("/users/" + u.id, "PUT", { password: val("f_pw"), role: val("f_role"), full_name: val("f_fn"), cnic });
            closeModal(); toast("User updated"); viewAudit();
          } else {
            if (!val("f_un")) { toast("Username is required", true); return; }
            if (!val("f_pw")) { toast("Password is required", true); return; }
            await api("/users", "POST", { username: val("f_un"), password: val("f_pw"), role: val("f_role"), full_name: val("f_fn"), cnic });
            closeModal(); toast("User created"); viewAudit();
          }
        }
        catch (e) { toast(e.message, true); }
      } }]);
}

/* ================= DOCUMENTS ================= */
let DOC_ID = "general_consent";
let DOC_VALUES = null;
let DOC_LINES = [];
let DOC_PATIENT_ID = "";
let DOC_DOCTOR_ID = "";
let DOC_SETTINGS = null;
let DOC_VIEW = "compose";           // "compose" | "register"
let DOC_REG = { from: "", to: "", q: "", type: "" };
const DOC_REG_ROWS = new Map();     // id -> summary row (for reprint/delete)

const DOC_CAT_LABELS = {
  consent: "Consent forms",
  patient: "Patient documents",
  billing: "Billing",
  hr: "Staff / HR",
  waste: "Waste management",
};

const DOC_DEFAULT_LINES = [
  { description: "Admission", qty: 1, rate: "" },
  { description: "Room / Ward Charge", qty: 1, rate: "" },
  { description: "Consultant", qty: 1, rate: "" },
  { description: "Anaesthesia", qty: 1, rate: "" },
  { description: "OT / Labour Room", qty: 1, rate: "" },
  { description: "Medicine", qty: 1, rate: "" },
  { description: "Lab / Investigations", qty: 1, rate: "" },
  { description: "Nursing", qty: 1, rate: "" },
  { description: "Aya", qty: 1, rate: "" },
  { description: "MO Charges", qty: 1, rate: "" },
];

function dRow(label, value) {
  return `<div class="d-row"><span class="d-lbl">${label}:</span><span class="d-fill">${esc(value ?? "")}</span></div>`;
}
function dMeta(v) {
  return `<div class="d-meta"><span>Ref No: <b>${esc(v.ref_no || "________")}</b></span><span>Date: <b>${esc(v.date || todayStr())}</b></span></div>`;
}
function dSign(...labels) {
  return `<div class="d-sign">${labels.map(l => `<div>${esc(l)}</div>`).join("")}</div>`;
}
function docLetterhead() {
  const s = DOC_SETTINGS || {};
  const contact = [
    s.hospital_phone ? "Phone: " + s.hospital_phone : "",
    s.hospital_email || "",
  ].filter(Boolean).join(" · ");
  return `<div class="d-head">
    <img class="d-brand" src="/brand-letterhead.png" alt="${esc(s.hospital || BRAND.name)}"/>
    ${contact ? `<div class="d-contact">${esc(contact)}</div>` : ""}
  </div>`;
}
function docSheet(t) {
  const s = DOC_SETTINGS || {};
  const contact = [s.hospital_phone || "", s.hospital_email || ""].filter(Boolean).join(" · ");
  const foot = [s.hospital_address || BRAND.address, contact].filter(Boolean).join(" · ");
  return `<div class="doc-sheet">
    <div class="d-watermark"></div>
    ${docLetterhead()}
    <div class="d-title">${esc(t.title)}</div>
    ${t.build(DOC_VALUES, DOC_LINES)}
    <div class="d-foot">${esc(foot)}<br/>Prepared ${esc(todayStr())}${USER ? " by " + esc(USER.username) : ""} · ${esc(s.hospital || BRAND.name)}</div>
  </div>`;
}
function docTotal(lines) {
  return (lines || []).reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);
}

const DOC_TEMPLATES = [
  /* ---------- CONSENT FORMS ---------- */
  {
    id: "general_consent", cat: "consent", title: "General Treatment Consent",
    desc: "Consent for examination, treatment and routine procedures.",
    fields: [
      { k: "ref_no", label: "Reference No.", ph: "e.g. AMC/CONS/001" },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "contact", label: "Contact number" },
      { k: "guardian", label: "Attendant / guardian" },
      { k: "relationship", label: "Relationship with patient" },
      { k: "diagnosis", label: "Diagnosis / condition", full: true },
      { k: "procedure", label: "Treatment / procedure advised", full: true },
      { k: "doctor_name", label: "Doctor" },
      { k: "allergies", label: "Known allergies / important history", type: "textarea", full: true },
    ],
    build(v) {
      return `${dMeta(v)}
      ${dRow("Patient name", v.patient_name)}
      ${dRow("MRN", v.mrn)}
      ${dRow("Age / Gender", [v.age, v.gender].filter(Boolean).join(" / "))}
      ${dRow("Contact", v.contact)}
      ${dRow("Attendant / guardian", [v.guardian, v.relationship ? "(" + v.relationship + ")" : ""].filter(Boolean).join(" "))}
      ${dRow("Diagnosis / condition", v.diagnosis)}
      ${dRow("Treatment / procedure advised", v.procedure)}
      ${dRow("Doctor", v.doctor_name)}
      ${v.allergies ? `<p class="d-para"><b>Known allergies / important history:</b> ${esc(v.allergies)}</p>` : ""}
      <p class="d-para">I, the undersigned, voluntarily give my consent to Asalan Medical Complex and its doctors and staff to examine me, perform investigations and provide the treatment / procedure described above.</p>
      <ol class="d-list">
        <li>The nature of my condition and the proposed treatment have been explained to me in a language I understand.</li>
        <li>The possible benefits, risks, complications and available alternatives have been explained to me.</li>
        <li>I understand that no guarantee has been given about the result of the treatment or procedure.</li>
        <li>I consent to the administration of medication, anaesthesia and such additional procedures as may be considered necessary in an emergency.</li>
        <li>I have had the opportunity to ask questions and all my questions have been answered satisfactorily.</li>
      </ol>
      <p class="d-para">I confirm that I have read and understood this consent, and that I am signing it freely without any pressure.</p>
      <div class="d-note"><b>Note:</b> Consent may be refused or withdrawn at any time before the treatment. Emergency treatment may still be provided where delay would endanger the patient.</div>
      ${dSign("Patient / Attendant signature", "Witness signature", "Doctor signature")}`;
    },
  },
  {
    id: "surgery_consent", cat: "consent", title: "Surgery / Procedure Consent",
    desc: "Informed consent for an operation or invasive procedure.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "contact", label: "Contact number" },
      { k: "guardian", label: "Attendant / guardian" },
      { k: "relationship", label: "Relationship with patient" },
      { k: "diagnosis", label: "Diagnosis", full: true },
      { k: "procedure", label: "Operation / procedure", full: true },
      { k: "surgeon", label: "Surgeon / operating doctor" },
      { k: "anaesthesia_type", label: "Anaesthesia planned", type: "select", options: ["", "General", "Spinal", "Local", "Sedation", "To be decided"] },
      { k: "blood", label: "Blood transfusion", type: "select", options: ["", "Not required", "May be required", "Consent given"] },
      { k: "risks", label: "Risks / complications explained", type: "textarea", full: true },
      { k: "alternatives", label: "Alternatives discussed", type: "textarea", full: true },
    ],
    build(v) {
      return `${dMeta(v)}
      ${dRow("Patient name", v.patient_name)}
      ${dRow("MRN", v.mrn)}
      ${dRow("Age / Gender", [v.age, v.gender].filter(Boolean).join(" / "))}
      ${dRow("Contact", v.contact)}
      ${dRow("Attendant / guardian", [v.guardian, v.relationship ? "(" + v.relationship + ")" : ""].filter(Boolean).join(" "))}
      ${dRow("Diagnosis", v.diagnosis)}
      ${dRow("Operation / procedure", v.procedure)}
      ${dRow("Surgeon", v.surgeon)}
      ${dRow("Anaesthesia planned", v.anaesthesia_type)}
      ${dRow("Blood transfusion", v.blood)}
      ${v.risks ? `<p class="d-para"><b>Risks / complications explained:</b> ${esc(v.risks)}</p>` : ""}
      ${v.alternatives ? `<p class="d-para"><b>Alternatives discussed:</b> ${esc(v.alternatives)}</p>` : ""}
      <p class="d-para">I, the undersigned, give my free and informed consent to <b>${esc(v.surgeon || "the treating surgeon")}</b> and the surgical team at Asalan Medical Complex to perform the operation / procedure named above, together with any additional procedure that may become necessary during the operation.</p>
      <p class="d-para">The nature of the operation, its benefits, material risks, possible complications, expected recovery period and available alternatives have been explained to me. I understand that medicine is not an exact science and that no guarantee has been given about the result.</p>
      <p class="d-para">I consent to the administration of anaesthesia as considered appropriate by the anaesthetist, and to the administration of blood or blood products if required.</p>
      <div class="d-note">I understand that I may withdraw this consent at any time before the operation begins.</div>
      ${dSign("Patient / Attendant signature", "Witness signature", "Surgeon signature")}`;
    },
  },
  {
    id: "anaesthesia_consent", cat: "consent", title: "Anaesthesia Consent",
    desc: "Consent for anaesthesia and sedation before a procedure.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "procedure", label: "Procedure", full: true },
      { k: "anaesthetist", label: "Anaesthetist" },
      { k: "anaesthesia_type", label: "Type of anaesthesia", type: "select", options: ["", "General", "Spinal", "Epidural", "Local", "Sedation", "To be decided"] },
      { k: "allergies", label: "Allergies / previous anaesthetic problems", type: "textarea", full: true },
      { k: "risks", label: "Risks explained", type: "textarea", full: true },
    ],
    build(v) {
      return `${dMeta(v)}
      ${dRow("Patient name", v.patient_name)}
      ${dRow("MRN", v.mrn)}
      ${dRow("Age / Gender", [v.age, v.gender].filter(Boolean).join(" / "))}
      ${dRow("Procedure", v.procedure)}
      ${dRow("Anaesthetist", v.anaesthetist)}
      ${dRow("Type of anaesthesia", v.anaesthesia_type)}
      ${v.allergies ? `<p class="d-para"><b>Allergies / previous anaesthetic problems:</b> ${esc(v.allergies)}</p>` : ""}
      ${v.risks ? `<p class="d-para"><b>Risks explained:</b> ${esc(v.risks)}</p>` : ""}
      <p class="d-para">I, the undersigned, consent to the administration of anaesthesia / sedation by <b>${esc(v.anaesthetist || "the anaesthetist")}</b> or a delegated member of the anaesthesia team, for the procedure named above.</p>
      <p class="d-para">The type of anaesthesia, its purpose, the expected effects and the material risks and complications have been explained to me. I understand that the anaesthetist may change the technique if this is considered safer in my interest.</p>
      <p class="d-para">I have disclosed all known allergies, previous anaesthetic problems and current medicines. I understand that I must follow the fasting and pre-operative instructions given to me.</p>
      ${dSign("Patient / Attendant signature", "Witness signature", "Anaesthetist signature")}`;
    },
  },
  {
    id: "blood_consent", cat: "consent", title: "Blood Transfusion Consent",
    desc: "Consent for transfusion of blood or blood products.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "blood_group", label: "Blood group", type: "select", options: ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] },
      { k: "units", label: "Units / products required" },
      { k: "reason", label: "Reason for transfusion", full: true },
      { k: "doctor_name", label: "Doctor" },
      { k: "risks", label: "Risks explained", type: "textarea", full: true },
      { k: "guardian", label: "Attendant / guardian" },
      { k: "relationship", label: "Relationship with patient" },
    ],
    build(v) {
      return `${dMeta(v)}
      ${dRow("Patient name", v.patient_name)}
      ${dRow("MRN", v.mrn)}
      ${dRow("Age / Gender", [v.age, v.gender].filter(Boolean).join(" / "))}
      ${dRow("Blood group", v.blood_group)}
      ${dRow("Units / products required", v.units)}
      ${dRow("Reason for transfusion", v.reason)}
      ${dRow("Doctor", v.doctor_name)}
      ${dRow("Attendant / guardian", [v.guardian, v.relationship ? "(" + v.relationship + ")" : ""].filter(Boolean).join(" "))}
      ${v.risks ? `<p class="d-para"><b>Risks explained:</b> ${esc(v.risks)}</p>` : ""}
      <p class="d-para">I, the undersigned, consent to the transfusion of blood or blood products considered necessary for my treatment by Asalan Medical Complex.</p>
      <p class="d-para">The reason for transfusion, its expected benefits and the possible risks have been explained to me. These include, but are not limited to, allergic reactions, fever, infection and other transfusion reactions. I understand that blood is screened according to hospital policy, but that no medical procedure is completely risk-free.</p>
      <p class="d-para">I understand that I may refuse transfusion, and that refusal may affect my treatment and health.</p>
      ${dSign("Patient / Attendant signature", "Witness signature", "Doctor signature")}`;
    },
  },

  /* ---------- PATIENT DOCUMENTS ---------- */
  {
    id: "discharge_slip", cat: "patient", title: "Discharge Slip",
    desc: "Patient discharge summary, diagnosis and follow-up advice.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MR No." },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "marital_status", label: "Marital status", type: "select", options: ["", "Single", "Married", "Widowed", "Divorced"] },
      { k: "guardian", label: "Name of attendant" },
      { k: "cnic", label: "CNIC No." },
      { k: "contact", label: "Phone No." },
      { k: "admission_date", label: "Date of admission", type: "date" },
      { k: "admission_time", label: "Time of admission", type: "time" },
      { k: "discharge_date", label: "Date of discharge / referral", type: "date" },
      { k: "discharge_time", label: "Time of discharge / referral", type: "time" },
      { k: "admitted_through", label: "Admitted through", type: "select", options: ["", "OPD", "Emergency", "OPS/ER", "Other"] },
      { k: "provisional_dx", label: "Provisional diagnosis", full: true },
      { k: "final_dx", label: "Final diagnosis", full: true },
      { k: "treatment_given", label: "Treatment given / procedures performed", type: "textarea", full: true },
      { k: "condition", label: "Condition on discharge", type: "select", options: ["", "Stable", "Improved", "Referred", "Expired", "Other"] },
      { k: "follow_up", label: "Follow-up advice / medicines", type: "textarea", full: true },
      { k: "doctor_name", label: "Treating doctor" },
    ],
    build(v) {
      return `${dMeta(v)}
      <table class="d-plain">
        <tr><td>MR No:</td><td>${esc(v.mrn)}</td><td>Date of Admission:</td><td>${esc(v.admission_date)}</td></tr>
        <tr><td>Name of Patient:</td><td>${esc(v.patient_name)}</td><td>Time of Admission:</td><td>${esc(v.admission_time)}</td></tr>
        <tr><td>Age:</td><td>${esc(v.age)}</td><td>Gender:</td><td>${esc(v.gender)}</td></tr>
        <tr><td>Marital Status:</td><td>${esc(v.marital_status)}</td><td>Name of Attendant:</td><td>${esc(v.guardian)}</td></tr>
        <tr><td>CNIC No:</td><td>${esc(v.cnic)}</td><td>Phone No:</td><td>${esc(v.contact)}</td></tr>
        <tr><td>Admitted Through:</td><td>${esc(v.admitted_through)}</td><td>Treating Doctor:</td><td>${esc(v.doctor_name)}</td></tr>
        <tr><td>Date of Discharge:</td><td>${esc(v.discharge_date)}</td><td>Time of Discharge:</td><td>${esc(v.discharge_time)}</td></tr>
      </table>
      <div class="d-sec">Diagnosis</div>
      ${dRow("Provisional diagnosis", v.provisional_dx)}
      ${dRow("Final diagnosis", v.final_dx)}
      <div class="d-sec">Treatment Given</div>
      <p class="d-para">${esc(v.treatment_given || "________________________________________________________________________________")}</p>
      <div class="d-sec">Condition on Discharge</div>
      <p class="d-para">${esc(v.condition || "________________________________________________________________________________")}</p>
      <div class="d-sec">Follow-up Advice / Discharge Medicines</div>
      <p class="d-para" style="white-space:pre-wrap">${esc(v.follow_up || "________________________________________________________________________________\n________________________________________________________________________________")}</p>
      <p class="d-small">Please bring this slip and all previous reports on your next visit. Follow the advice of your treating doctor. Return immediately if your condition worsens.</p>
      ${dSign("Patient / Attendant signature", "Nurse / Ward signature", "Doctor signature")}`;
    },
  },
  {
    id: "medical_certificate", cat: "patient", title: "Medical Certificate",
    desc: "Sickness, fitness or fit-to-resume-duty certificate.",
    fields: [
      { k: "cert_type", label: "Certificate type", type: "select", options: ["Sickness / Rest", "Fitness", "Fit to resume duty"], def: "Sickness / Rest" },
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "cnic", label: "CNIC No." },
      { k: "diagnosis", label: "Diagnosis / condition", full: true },
      { k: "from_date", label: "From date", type: "date" },
      { k: "to_date", label: "To date", type: "date" },
      { k: "rest_days", label: "Number of rest days", type: "number" },
      { k: "purpose", label: "Purpose / fitness for", full: true, ph: "e.g. duty, studies, travel" },
      { k: "remarks", label: "Remarks", type: "textarea", full: true },
      { k: "doctor_name", label: "Doctor" },
    ],
    build(v) {
      const type = v.cert_type || "Sickness / Rest";
      let statement = "";
      if (type === "Fitness") {
        statement = `This is to certify that <b>${esc(v.patient_name || "________________")}</b> (MRN: ${esc(v.mrn || "________")}), aged ${esc(v.age || "____")} years, was examined at Asalan Medical Complex and is found medically fit for <b>${esc(v.purpose || "the stated purpose")}</b>.`;
      } else if (type === "Fit to resume duty") {
        statement = `This is to certify that <b>${esc(v.patient_name || "________________")}</b> (MRN: ${esc(v.mrn || "________")}), aged ${esc(v.age || "____")} years, has recovered from the condition noted below and is fit to resume duty / studies with effect from <b>${esc(v.from_date || "________")}</b>.`;
      } else {
        statement = `This is to certify that <b>${esc(v.patient_name || "________________")}</b> (MRN: ${esc(v.mrn || "________")}), aged ${esc(v.age || "____")} years, was examined at Asalan Medical Complex and is suffering from <b>${esc(v.diagnosis || "________________")}</b>. He / She has been advised rest from <b>${esc(v.from_date || "________")}</b> to <b>${esc(v.to_date || "________")}</b>${v.rest_days ? ` (${esc(v.rest_days)} days)` : ""} and is unfit to attend duty / studies during this period.`;
      }
      return `${dMeta(v)}
      ${dRow("Certificate type", type)}
      ${dRow("Patient name", v.patient_name)}
      ${dRow("MRN", v.mrn)}
      ${dRow("Age / Gender", [v.age, v.gender].filter(Boolean).join(" / "))}
      ${dRow("CNIC No.", v.cnic)}
      ${dRow("Diagnosis / condition", v.diagnosis)}
      ${v.purpose && type !== "Fitness" ? dRow("Purpose", v.purpose) : ""}
      ${v.remarks ? dRow("Remarks", v.remarks) : ""}
      <p class="d-para" style="margin-top:14px">${statement}</p>
      <p class="d-para">This certificate is issued on the request of the patient for the purpose stated above. It is not valid for any other purpose.</p>
      ${dSign("Patient signature", "Doctor signature")}`;
    },
  },
  {
    id: "referral_letter", cat: "patient", title: "Referral Letter",
    desc: "Refer a patient to another doctor or hospital.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "contact", label: "Contact number" },
      { k: "diagnosis", label: "Diagnosis / working diagnosis", full: true },
      { k: "referred_to", label: "Referred to (doctor)" },
      { k: "facility", label: "Hospital / facility" },
      { k: "urgency", label: "Urgency", type: "select", options: ["", "Routine", "Urgent", "Emergency"] },
      { k: "reason", label: "Reason for referral", full: true },
      { k: "clinical_summary", label: "Clinical summary", type: "textarea", full: true },
      { k: "investigations", label: "Investigations attached / results", type: "textarea", full: true },
      { k: "doctor_name", label: "Referring doctor" },
    ],
    build(v) {
      return `${dMeta(v)}
      <p class="d-para"><b>To:</b><br/>${esc(v.referred_to || "________________")}<br/>${esc(v.facility || "")}</p>
      <p class="d-para"><b>Subject: Referral of ${esc(v.patient_name || "________________")} (MRN: ${esc(v.mrn || "________")})</b></p>
      <p class="d-para">Dear Colleague,</p>
      <p class="d-para">I am referring the above-named patient to you for further assessment and management. The patient is ${esc(v.age || "____")} years old, ${esc(v.gender || "____")}, and can be contacted at ${esc(v.contact || "________________")}.</p>
      ${dRow("Diagnosis / working diagnosis", v.diagnosis)}
      ${dRow("Urgency", v.urgency)}
      ${dRow("Reason for referral", v.reason)}
      ${v.clinical_summary ? `<p class="d-para"><b>Clinical summary:</b> ${esc(v.clinical_summary)}</p>` : ""}
      ${v.investigations ? `<p class="d-para"><b>Investigations / results:</b> ${esc(v.investigations)}</p>` : ""}
      <p class="d-para">I would be grateful for your opinion and further management. Please contact me if any additional information is required.</p>
      <p class="d-para">Yours sincerely,</p>
      ${dSign("Referring doctor", "Hospital stamp")}`;
    },
  },
  {
    id: "admission_record", cat: "patient", title: "Admission Record",
    desc: "Patient admission details, ward, consultant and diagnosis.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "cnic", label: "CNIC No." },
      { k: "contact", label: "Contact number" },
      { k: "guardian", label: "Attendant / guardian" },
      { k: "guardian_contact", label: "Attendant contact" },
      { k: "admission_date", label: "Admission date", type: "date" },
      { k: "admission_time", label: "Admission time", type: "time" },
      { k: "ward", label: "Ward" },
      { k: "room_bed", label: "Room / bed No." },
      { k: "consultant", label: "Consultant" },
      { k: "payment_mode", label: "Payment mode", type: "select", options: ["", "Cash", "Card", "Bank", "Insurance", "Other"] },
      { k: "diagnosis", label: "Diagnosis on admission", full: true },
      { k: "allergies", label: "Known allergies", type: "textarea", full: true },
      { k: "notes", label: "Notes / instructions", type: "textarea", full: true },
    ],
    build(v) {
      return `${dMeta(v)}
      <div class="d-sec">Patient details</div>
      <table class="d-plain">
        <tr><td>Patient name:</td><td>${esc(v.patient_name)}</td><td>MRN:</td><td>${esc(v.mrn)}</td></tr>
        <tr><td>Age / Gender:</td><td>${esc(v.age)} / ${esc(v.gender)}</td><td>CNIC:</td><td>${esc(v.cnic)}</td></tr>
        <tr><td>Contact:</td><td>${esc(v.contact)}</td><td>Attendant:</td><td>${esc(v.guardian)}</td></tr>
        <tr><td>Attendant contact:</td><td>${esc(v.guardian_contact)}</td><td>Payment mode:</td><td>${esc(v.payment_mode)}</td></tr>
      </table>
      <div class="d-sec">Admission details</div>
      <table class="d-plain">
        <tr><td>Admission date:</td><td>${esc(v.admission_date)}</td><td>Time:</td><td>${esc(v.admission_time)}</td></tr>
        <tr><td>Ward:</td><td>${esc(v.ward)}</td><td>Room / bed:</td><td>${esc(v.room_bed)}</td></tr>
        <tr><td>Consultant:</td><td colspan="3">${esc(v.consultant)}</td></tr>
      </table>
      <div class="d-sec">Clinical information</div>
      ${dRow("Diagnosis on admission", v.diagnosis)}
      ${v.allergies ? `<p class="d-para"><b>Known allergies:</b> ${esc(v.allergies)}</p>` : ""}
      ${v.notes ? `<p class="d-para"><b>Notes / instructions:</b> ${esc(v.notes)}</p>` : ""}
      <p class="d-small">I confirm that the information above is correct and that I have been informed about the admission, estimated charges and hospital rules.</p>
      ${dSign("Patient / Attendant signature", "Admitting officer", "Consultant")}`;
    },
  },

  /* ---------- BILLING ---------- */
  {
    id: "billing_estimate", cat: "billing", title: "Billing / Estimate Format",
    desc: "Itemised hospital bill or treatment estimate.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "patient_name", label: "Patient name", full: true },
      { k: "mrn", label: "MRN" },
      { k: "age", label: "Age", type: "number" },
      { k: "gender", label: "Gender", type: "select", options: ["", "Male", "Female", "Other"] },
      { k: "room_ward", label: "Room / Ward No." },
      { k: "admission_date", label: "Date of admission", type: "date" },
      { k: "discharge_date", label: "Date of discharge", type: "date" },
      { k: "consultant", label: "Consultant" },
      { k: "diagnosis", label: "Disease / diagnosis", full: true },
      { k: "notes", label: "Notes / payment terms", type: "textarea", full: true },
    ],
    build(v, lines) {
      const total = docTotal(lines);
      return `${dMeta(v)}
      <table class="d-plain">
        <tr><td>Patient Name:</td><td>${esc(v.patient_name)}</td><td>MRN:</td><td>${esc(v.mrn)}</td></tr>
        <tr><td>Room / Ward No:</td><td>${esc(v.room_ward)}</td><td>Age / Sex:</td><td>${esc(v.age)} / ${esc(v.gender)}</td></tr>
        <tr><td>Date of Admission:</td><td>${esc(v.admission_date)}</td><td>Date of Discharge:</td><td>${esc(v.discharge_date)}</td></tr>
        <tr><td>Consultant:</td><td>${esc(v.consultant)}</td><td>Disease:</td><td>${esc(v.diagnosis)}</td></tr>
      </table>
      <table style="margin-top:12px">
        <thead><tr><th style="width:36px">#</th><th>Details</th><th style="width:55px;text-align:right">Qty</th><th style="width:95px;text-align:right">Rate</th><th style="width:110px;text-align:right">Amount</th></tr></thead>
        <tbody>${(lines || []).map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.description)}</td><td style="text-align:right">${esc(l.qty)}</td><td style="text-align:right">${rs(l.rate)}</td><td style="text-align:right">${rs((Number(l.qty) || 0) * (Number(l.rate) || 0))}</td></tr>`).join("") || `<tr><td colspan="5" class="d-small">No charges added</td></tr>`}</tbody>
        <tfoot><tr><th colspan="4" style="text-align:right">Total Amount</th><th style="text-align:right">${rs(total)}</th></tr></tfoot>
      </table>
      <p class="d-para"><b>In words:</b> Rupees ${esc(numberWords(total))} Only</p>
      ${v.notes ? `<p class="d-para"><b>Notes:</b> ${esc(v.notes)}</p>` : ""}
      <div class="d-note">This is a hospital billing / estimate statement. Please keep it for your records. Payments are subject to verification by the billing authority.</div>
      ${dSign("Signature of Billing Authority", "Patient / Attendant signature")}`;
    },
  },

  /* ---------- STAFF / HR ---------- */
  {
    id: "appointment_letter", cat: "hr", title: "Staff Appointment Letter", usesPatient: false,
    desc: "Appointment letter for a doctor or staff member.",
    fields: [
      { k: "ref_no", label: "Reference No.", ph: "e.g. 8201/AMC/HR/Appt/01" },
      { k: "date", label: "Date", type: "date" },
      { k: "candidate_name", label: "Candidate name", full: true },
      { k: "father_name", label: "Father / husband name" },
      { k: "designation", label: "Position / designation" },
      { k: "department", label: "Department" },
      { k: "effective_date", label: "Effective from", type: "date" },
      { k: "reporting_to", label: "Reporting to", def: "CEO, Asalan Medical Complex" },
      { k: "contract_period", label: "Contract period", def: "One-year contract, extendable by mutual agreement" },
      { k: "monthly_salary", label: "Monthly salary (Rs)", type: "number" },
      { k: "notice_period", label: "Notice period", def: "One (1) month" },
      { k: "duties", label: "Roles and responsibilities (one per line)", type: "textarea", full: true, def: "Provide clinical services in the assigned department.\nMaintain accurate and complete patient medical records.\nFollow hospital SOPs, infection-control and patient-safety standards.\nParticipate in departmental meetings, audits and training.\nReport adverse events and patient-safety issues to management." },
      { k: "issued_by", label: "Issued by", def: "CEO (Asalan Medical Complex)" },
    ],
    build(v) {
      const duties = String(v.duties || "").split("\n").map(s => s.trim()).filter(Boolean);
      return `${dMeta(v)}
      <p class="d-para"><b>To:</b><br/>${esc(v.candidate_name || "________________")}<br/>S/O ${esc(v.father_name || "________________")}</p>
      <p class="d-para"><b>Subject: Appointment Letter – ${esc(v.designation || "________________")}</b></p>
      <p class="d-para">Dear ${esc(v.candidate_name || "________________")},</p>
      <p class="d-para">We are pleased to inform you that you have been appointed as <b>${esc(v.designation || "________________")}</b>${v.department ? ` in the ${esc(v.department)} department` : ""} at Asalan Medical Complex, effective from <b>${esc(v.effective_date || "________________")}</b>. Your qualifications and commitment are a valuable addition to our team.</p>
      <div class="d-sec">Terms of appointment</div>
      <ol class="d-list">
        <li><b>Position:</b> ${esc(v.designation || "________________")}</li>
        <li><b>Reporting to:</b> ${esc(v.reporting_to || "________________")}</li>
        <li><b>Contract period:</b> ${esc(v.contract_period || "________________")}</li>
        <li><b>Remuneration:</b> ${v.monthly_salary ? "Rs " + Number(v.monthly_salary).toLocaleString("en-PK") + " per month" : "As agreed"}</li>
        <li><b>Notice period:</b> Either party may terminate this contract by providing ${esc(v.notice_period || "one (1) month")} advance written notice or payment in lieu of notice. The hospital may terminate immediately in cases of gross misconduct or breach of patient safety.</li>
      </ol>
      <div class="d-sec">Roles and responsibilities</div>
      <ol class="d-list">${duties.map(d => `<li>${esc(d)}</li>`).join("") || `<li>As assigned by the hospital management.</li>`}</ol>
      <p class="d-para">You are expected to maintain medical ethics, confidentiality, patient respect and strict compliance with hospital SOPs and infection-prevention protocols. Any violation may result in disciplinary action, including termination.</p>
      <p class="d-para">We welcome you to Asalan Medical Complex and look forward to a productive and professional relationship. Please contact the undersigned for any questions related to this appointment.</p>
      <p class="d-para">Sincerely,</p>
      <div class="d-sign"><div>${esc(v.issued_by || "CEO (Asalan Medical Complex)")}<br/>Authorised Signatory</div></div>`;
    },
  },
  {
    id: "experience_certificate", cat: "hr", title: "Experience Certificate", usesPatient: false,
    desc: "Service / experience certificate for a staff member.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "employee_name", label: "Employee name", full: true },
      { k: "father_name", label: "Father / husband name" },
      { k: "designation", label: "Designation" },
      { k: "department", label: "Department" },
      { k: "joining_date", label: "Date of joining", type: "date" },
      { k: "leaving_date", label: "Date of leaving", type: "date" },
      { k: "conduct", label: "Conduct / performance", type: "select", options: ["", "Excellent", "Very good", "Good", "Satisfactory"] },
      { k: "issued_by", label: "Issued by", def: "CEO (Asalan Medical Complex)" },
    ],
    build(v) {
      return `${dMeta(v)}
      <p class="d-para">This is to certify that <b>${esc(v.employee_name || "________________")}</b>${v.father_name ? ` S/O ${esc(v.father_name)}` : ""} worked at Asalan Medical Complex as <b>${esc(v.designation || "________________")}</b>${v.department ? ` in the ${esc(v.department)} department` : ""} from <b>${esc(v.joining_date || "________")}</b> to <b>${esc(v.leaving_date || "________")}</b>.</p>
      <p class="d-para">During this period, his / her conduct and performance were found to be <b>${esc((v.conduct || "satisfactory").toLowerCase())}</b>. We wish him / her success in future endeavours.</p>
      <p class="d-para">This certificate is issued on the request of the employee for the purpose of employment / experience verification.</p>
      ${dSign("Authorised Signatory", "Hospital stamp")}`;
    },
  },

  /* ---------- WASTE MANAGEMENT ---------- */
  {
    id: "waste_handover", cat: "waste", title: "Waste Handover Record", usesPatient: false,
    desc: "Record of risk waste handed over to the disposal agency.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Date", type: "date" },
      { k: "time", label: "Time", type: "time" },
      { k: "ward", label: "Ward / department" },
      { k: "waste_type", label: "Waste type", type: "select", options: ["", "Yellow bag – risk waste", "White bag – non-risk waste", "Sharps container", "Other"] },
      { k: "bags", label: "Number of bags / containers", type: "number" },
      { k: "weight", label: "Weight (kg)" },
      { k: "handed_by", label: "Handed over by" },
      { k: "received_by", label: "Received by (agency)" },
      { k: "vehicle_no", label: "Vehicle No." },
      { k: "remarks", label: "Remarks", type: "textarea", full: true },
    ],
    build(v) {
      return `${dMeta(v)}
      <p class="d-para">This record confirms that the hospital waste described below was segregated, sealed and handed over to the authorised waste-management agency for transportation, treatment and final disposal.</p>
      <table class="d-plain">
        <tr><td>Date:</td><td>${esc(v.date)}</td><td>Time:</td><td>${esc(v.time)}</td></tr>
        <tr><td>Ward / department:</td><td>${esc(v.ward)}</td><td>Waste type:</td><td>${esc(v.waste_type)}</td></tr>
        <tr><td>Bags / containers:</td><td>${esc(v.bags)}</td><td>Weight:</td><td>${esc(v.weight)} kg</td></tr>
        <tr><td>Handed over by:</td><td>${esc(v.handed_by)}</td><td>Received by:</td><td>${esc(v.received_by)}</td></tr>
        <tr><td>Vehicle No.:</td><td colspan="3">${esc(v.vehicle_no)}</td></tr>
      </table>
      ${v.remarks ? `<p class="d-para"><b>Remarks:</b> ${esc(v.remarks)}</p>` : ""}
      <p class="d-small">Collection receipts, consignment notes and treatment / disposal documentation shall be retained with this record where provided.</p>
      ${dSign("Hospital representative", "Waste-management agency", "Witness")}`;
    },
  },
  {
    id: "waste_checklist", cat: "waste", title: "Waste Segregation Checklist", usesPatient: false,
    desc: "Internal inspection checklist for waste segregation.",
    fields: [
      { k: "date", label: "Inspection date", type: "date" },
      { k: "area", label: "Ward / area inspected" },
      { k: "inspector", label: "Inspected by" },
      { k: "designation", label: "Designation" },
      { k: "remarks", label: "Overall remarks", type: "textarea", full: true },
    ],
    build(v) {
      const items = [
        "Risk waste separated at point of generation",
        "Yellow bags available and correctly used",
        "Yellow bags not overfilled",
        "Yellow bags sealed and labeled",
        "Biohazard symbol displayed",
        "Sharps containers available and correctly labeled",
        "Sharps containers closed at approximately 3/4 full",
        "White bags / containers available for non-risk waste",
        "Separate collection trolleys used",
        "Appropriate PPE used by waste handlers",
        "Risk waste transferred to designated storage area",
        "Bio Med handover documentation maintained",
      ];
      return `${dMeta(v)}
      <table class="d-plain">
        <tr><td>Inspection date:</td><td>${esc(v.date)}</td><td>Ward / area:</td><td>${esc(v.area)}</td></tr>
        <tr><td>Inspected by:</td><td>${esc(v.inspector)}</td><td>Designation:</td><td>${esc(v.designation)}</td></tr>
      </table>
      <table style="margin-top:12px">
        <thead><tr><th style="width:34px">#</th><th>Inspection point</th><th style="width:52px;text-align:center">Yes</th><th style="width:52px;text-align:center">No</th><th style="width:150px">Remarks</th></tr></thead>
        <tbody>${items.map((it, i) => `<tr><td>${i + 1}</td><td>${it}</td><td style="text-align:center"><span class="d-box"></span></td><td style="text-align:center"><span class="d-box"></span></td><td></td></tr>`).join("")}</tbody>
      </table>
      ${v.remarks ? `<p class="d-para"><b>Overall remarks:</b> ${esc(v.remarks)}</p>` : ""}
      <p class="d-small">Corrective actions must be recorded and followed up by the Waste Management Officer / Focal Person.</p>
      ${dSign("Inspector signature", "Waste Management Officer", "Hospital Management")}`;
    },
  },
  {
    id: "waste_notification", cat: "waste", title: "Waste Officer Notification", usesPatient: false,
    desc: "Notify the appointment of the waste management focal person.",
    fields: [
      { k: "ref_no", label: "Reference No.", def: "7806/Notification/Infection/04" },
      { k: "date", label: "Date", type: "date" },
      { k: "officer_name", label: "Officer name", full: true },
      { k: "designation", label: "Designation", def: "Waste Management Officer / Focal Person" },
      { k: "institution", label: "Institution", def: "Asalan Medical Complex" },
      { k: "duties", label: "Duties and responsibilities (one per line)", type: "textarea", full: true, def: "Coordinate implementation of the approved Hospital Waste Management Plan / SOP.\nCoordinate and conduct periodic internal inspections of waste segregation, collection, transportation and storage.\nEnsure that waste-management records, registers, inspection checklists and supporting documents are maintained.\nCoordinate waste-management training and awareness activities for relevant hospital staff.\nAct as the hospital's focal person for liaison with the waste-management agency.\nCoordinate documentation of waste collection and handover, including receipts and consignment notes.\nCoordinate reporting, investigation and documentation of waste-related incidents and spills.\nReport significant waste-management issues to Hospital Management and recommend corrective actions." },
      { k: "issued_by", label: "Issued by", def: "CEO (Asalan Medical Complex)" },
    ],
    build(v) {
      const duties = String(v.duties || "").split("\n").map(s => s.trim()).filter(Boolean);
      return `${dMeta(v)}
      <p class="d-para"><b>NOTIFICATION</b></p>
      <p class="d-para"><b>Subject: Appointment of Waste Management Officer / Focal Person</b></p>
      <p class="d-para">In order to ensure effective implementation, coordination and monitoring of the Hospital Waste Management Plan at <b>${esc(v.institution || "Asalan Medical Complex")}</b>, the following officer is hereby designated as the Waste Management Officer / Focal Person with immediate effect:</p>
      ${dRow("Name", v.officer_name)}
      ${dRow("Designation", v.designation)}
      ${dRow("Institution", v.institution)}
      <div class="d-sec">Duties and responsibilities</div>
      <ol class="d-list">${duties.map(d => `<li>${esc(d)}</li>`).join("") || `<li>As assigned by hospital management.</li>`}</ol>
      <div class="d-sec">Implementation</div>
      <p class="d-para">All concerned departments and staff members are directed to cooperate with the Waste Management Officer / Focal Person and to comply with the approved hospital waste-management procedures.</p>
      <p class="d-para">This notification shall remain effective until amended or withdrawn by the competent authority of ${esc(v.institution || "Asalan Medical Complex")}.</p>
      <div class="d-sign"><div>${esc(v.issued_by || "CEO (Asalan Medical Complex)")}<br/>Authorised Signatory</div></div>`;
    },
  },
  {
    id: "waste_minutes", cat: "waste", title: "Waste Committee Minutes", usesPatient: false,
    desc: "Monthly waste management committee meeting minutes.",
    fields: [
      { k: "ref_no", label: "Reference No." },
      { k: "date", label: "Meeting date", type: "date" },
      { k: "time", label: "Time", type: "time" },
      { k: "venue", label: "Venue" },
      { k: "chairperson", label: "Chairperson" },
      { k: "committee", label: "Committee", def: "Hospital Waste Management Committee" },
      { k: "agenda", label: "Meeting agenda (one per line)", type: "textarea", full: true, def: "Review of biomedical waste disposal practices.\nProper use of colour-coded waste bins.\nSafe handling and collection of infectious waste.\nProper storage and disposal of hospital waste.\nUse of PPE by laboratory staff.\nReview of waste collection and disposal company records.\nInspection of waste storage area.\nIdentification of problems and corrective actions." },
      { k: "minutes", label: "Minutes of the meeting", type: "textarea", full: true },
      { k: "decisions", label: "Decisions / action plan (one per line: action | responsible person)", type: "textarea", full: true },
      { k: "attendance", label: "Attendance (one per line: name | designation)", type: "textarea", full: true },
      { k: "next_meeting", label: "Next meeting date", type: "date" },
      { k: "prepared_by", label: "Prepared by" },
    ],
    build(v) {
      const lines = (s) => String(s || "").split("\n").map(x => x.trim()).filter(Boolean);
      const agenda = lines(v.agenda);
      const decisions = lines(v.decisions);
      const attendance = lines(v.attendance);
      return `${dMeta(v)}
      <table class="d-plain">
        <tr><td>Meeting date:</td><td>${esc(v.date)}</td><td>Time:</td><td>${esc(v.time)}</td></tr>
        <tr><td>Venue:</td><td>${esc(v.venue)}</td><td>Chairperson:</td><td>${esc(v.chairperson)}</td></tr>
        <tr><td>Committee:</td><td colspan="3">${esc(v.committee)}</td></tr>
      </table>
      <div class="d-sec">1. Meeting agenda</div>
      <ol class="d-list">${agenda.map(a => `<li>${esc(a)}</li>`).join("") || `<li>As discussed.</li>`}</ol>
      <div class="d-sec">2. Minutes of the meeting</div>
      <p class="d-para" style="white-space:pre-wrap">${esc(v.minutes || "________________________________________________________________________________\n________________________________________________________________________________")}</p>
      <div class="d-sec">3. Decisions and action plan</div>
      <table><thead><tr><th style="width:34px">Ser</th><th>Decision / action</th><th style="width:170px">Responsible person</th></tr></thead>
        <tbody>${decisions.map((d, i) => { const p = d.split("|"); return `<tr><td>${i + 1}</td><td>${esc((p[0] || "").trim())}</td><td>${esc((p[1] || "").trim())}</td></tr>`; }).join("") || `<tr><td>1</td><td></td><td></td></tr><tr><td>2</td><td></td><td></td></tr><tr><td>3</td><td></td><td></td></tr>`}</tbody>
      </table>
      <div class="d-sec">4. Next meeting</div>
      ${dRow("Next meeting date", v.next_meeting)}
      <div class="d-sec">5. Attendance record</div>
      <table><thead><tr><th style="width:34px">Ser</th><th>Name</th><th>Designation</th><th style="width:150px">Signature</th></tr></thead>
        <tbody>${attendance.map((a, i) => { const p = a.split("|"); return `<tr><td>${i + 1}</td><td>${esc((p[0] || "").trim())}</td><td>${esc((p[1] || "").trim())}</td><td></td></tr>`; }).join("") || `<tr><td>1</td><td></td><td></td><td></td></tr><tr><td>2</td><td></td><td></td><td></td></tr><tr><td>3</td><td></td><td></td><td></td></tr><tr><td>4</td><td></td><td></td><td></td></tr>`}</tbody>
      </table>
      <p class="d-small">Minutes prepared by ${esc(v.prepared_by || "________________")} and confirmed by the Chairperson.</p>
      ${dSign("Prepared by", "Chairperson signature", "Hospital Management")}`;
    },
  },
];

function initDoc(id) {
  const t = DOC_TEMPLATES.find(x => x.id === id) || DOC_TEMPLATES[0];
  DOC_ID = t.id;
  DOC_VALUES = {};
  (t.fields || []).forEach(f => {
    DOC_VALUES[f.k] = f.def !== undefined ? f.def : (f.k === "date" ? todayStr() : "");
  });
  DOC_LINES = t.id === "billing_estimate" ? DOC_DEFAULT_LINES.map(l => ({ ...l })) : [];
}
function applyPatient() {
  if (!DOC_PATIENT_ID || !C.patients || !DOC_VALUES) return;
  const p = C.patients.find(x => String(x.id) === String(DOC_PATIENT_ID));
  if (!p) return;
  const map = { patient_name: p.full_name, mrn: p.mrn, age: p.age, gender: p.gender, contact: p.contact, cnic: p.cnic, blood_group: p.blood_group };
  Object.keys(map).forEach(k => { if (k in DOC_VALUES) DOC_VALUES[k] = map[k] ?? ""; });
}
function applyDoctor() {
  if (!DOC_DOCTOR_ID || !C.doctors || !DOC_VALUES) return;
  const d = C.doctors.find(x => String(x.id) === String(DOC_DOCTOR_ID));
  if (!d) return;
  const target = ["doctor_name", "surgeon", "anaesthetist", "consultant"].find(k => k in DOC_VALUES);
  if (target) DOC_VALUES[target] = d.full_name;
}

async function patientDocs(id) {
  if (!C.patients || !C.doctors) {
    const [p, d] = await Promise.all([api("/patients"), api("/doctors")]);
    C.patients = p; C.doctors = d;
  }
  const current = DOC_TEMPLATES.find(x => x.id === DOC_ID);
  if (!DOC_VALUES || (current && current.usesPatient === false)) initDoc("general_consent");
  DOC_PATIENT_ID = String(id);
  applyPatient();
  go("documents");
}
async function viewDocuments() {
  if (!C.patients || !C.doctors) {
    const [p, d] = await Promise.all([api("/patients"), api("/doctors")]);
    C.patients = p; C.doctors = d;
  }
  if (!DOC_SETTINGS) {
    try { DOC_SETTINGS = await api("/settings"); }
    catch (_) { DOC_SETTINGS = { hospital: "ASALAN MEDICAL COMPLEX" }; }
  }
  if (!DOC_VALUES) initDoc(DOC_ID);
  if (DOC_VIEW === "register") return renderDocRegister();
  renderDocPage();
}
function docView(v) {
  DOC_VIEW = v;
  render();
}
function renderDocPage() {
  const t = DOC_TEMPLATES.find(x => x.id === DOC_ID) || DOC_TEMPLATES[0];
  const cats = ["consent", "patient", "billing", "hr", "waste"];
  const patientPicker = t.usesPatient === false ? "" : `
    <div class="doc-form">
      <h3>Fill from hospital records</h3>
      <div class="form-grid">
        <div class="field"><label>Patient</label><select onchange="docPatient(this.value)">
          <option value="">— Select patient (optional) —</option>
          ${(C.patients || []).map(p => `<option value="${p.id}" ${String(p.id) === String(DOC_PATIENT_ID) ? "selected" : ""}>${esc(p.full_name)} — ${esc(p.mrn)}</option>`).join("")}
        </select></div>
        <div class="field"><label>Doctor</label><select onchange="docDoctor(this.value)">
          <option value="">— Select doctor (optional) —</option>
          ${(C.doctors || []).map(d => `<option value="${d.id}" ${String(d.id) === String(DOC_DOCTOR_ID) ? "selected" : ""}>${esc(d.full_name)}${d.specialization ? " — " + esc(d.specialization) : ""}</option>`).join("")}
        </select></div>
      </div>
      <p class="muted" style="margin-top:6px">Selecting a patient fills their name, MRN, age, gender, contact and blood group. You can edit any field below.</p>
    </div>`;
  set(`
  <div class="page-head"><div><h2>Documents</h2><p>Print consent forms, discharge slips, certificates, letters and hospital records</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="small" disabled>New document</button>
      <button class="small info" onclick="docView('register')">Register</button>
      ${USER.role === "Admin" ? `<button class="small info" onclick="docSettings()">Letterhead</button>` : ""}
      <button class="btn-main" style="width:auto;padding:7px 16px" onclick="printDocument()">Print / Save PDF</button>
    </div></div>
  <div class="help"><b>How to use:</b> choose a document on the left, fill the fields, then click <b>Print / Save PDF</b>. Selecting a patient fills their details automatically. Every print is saved in the <b>Register</b> so you can reprint it later.</div>
  <div class="doc-layout">
    <div class="doc-menu">
      ${cats.map(cat => `<h3>${DOC_CAT_LABELS[cat]}</h3>
        ${DOC_TEMPLATES.filter(x => x.cat === cat).map(x => `<button class="doc-pick ${x.id === t.id ? "active" : ""}" onclick="selectDoc('${x.id}')"><b>${esc(x.title)}</b><span>${esc(x.desc)}</span></button>`).join("")}`).join("")}
    </div>
    <div class="doc-work">
      ${patientPicker}
      <div class="doc-form">
        <h3>${esc(t.title)} details</h3>
        <div class="form-grid">${renderDocFields(t)}</div>
        ${t.id === "billing_estimate" ? renderDocLines() : ""}
        <div class="doc-actions" style="justify-content:flex-start;margin-top:14px;margin-bottom:0">
          <button class="small info" onclick="docReset()">Reset fields</button>
          <button class="btn-main" style="width:auto;padding:7px 16px" onclick="printDocument()">Print / Save PDF</button>
        </div>
      </div>
    </div>
  </div>
  <div class="doc-preview-wrap" style="margin-top:14px"><div class="print-area" id="docPreview">${docSheet(t)}</div></div>`);
}
function renderDocFields(t) {
  return (t.fields || []).map(f => {
    const v = DOC_VALUES[f.k] ?? "";
    const cls = "field" + (f.full ? " full" : "");
    if (f.type === "textarea") {
      return `<div class="${cls}"><label>${esc(f.label)}</label><textarea onchange="docField('${f.k}', this.value)" placeholder="${esc(f.ph || "")}">${esc(v)}</textarea></div>`;
    }
    if (f.type === "select") {
      return `<div class="${cls}"><label>${esc(f.label)}</label><select onchange="docField('${f.k}', this.value)">
        ${(f.options || []).map(o => `<option value="${esc(o)}" ${String(v) === String(o) ? "selected" : ""}>${esc(o || "—")}</option>`).join("")}
      </select></div>`;
    }
    const type = f.type || "text";
    return `<div class="${cls}"><label>${esc(f.label)}</label><input type="${type}" ${type === "number" ? 'min="0"' : ""} value="${esc(v)}" placeholder="${esc(f.ph || "")}" onchange="docField('${f.k}', this.value)"/></div>`;
  }).join("");
}
function renderDocLines() {
  const total = docTotal(DOC_LINES);
  return `<div style="margin-top:6px">
    <table class="items-tbl"><thead><tr><th>Charge description</th><th style="width:65px">Qty</th><th style="width:105px">Rate (Rs)</th><th style="width:105px" class="right">Amount</th><th style="width:32px"></th></tr></thead><tbody>
      ${DOC_LINES.map((l, ix) => `<tr>
        <td><input value="${esc(l.description)}" onchange="docLine(${ix},'description',this.value)"/></td>
        <td><input type="number" min="0" value="${esc(l.qty)}" onchange="docLine(${ix},'qty',this.value)"/></td>
        <td><input type="number" min="0" value="${esc(l.rate)}" onchange="docLine(${ix},'rate',this.value)"/></td>
        <td class="right" id="docLineAmt_${ix}">${rs((Number(l.qty) || 0) * (Number(l.rate) || 0))}</td>
        <td><button class="small danger" onclick="docRemoveLine(${ix})">x</button></td>
      </tr>`).join("")}
    </tbody></table>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;gap:10px;flex-wrap:wrap">
      <button class="small info" onclick="docAddLine()">+ Add charge</button>
      <b>Total: <span id="docLineTotal">${rs(total)}</span></b>
    </div>
  </div>`;
}
function selectDoc(id) {
  initDoc(id);
  applyPatient();
  applyDoctor();
  renderDocPage();
}
async function docPatient(id) {
  DOC_PATIENT_ID = id;
  applyPatient();
  if (id) {
    try {
      const rows = await api(`/admissions?patient_id=${id}`);
      const a = rows.find(r => r.status === "Admitted") || rows[0];
      if (a) {
        fillAdmissionFields(a);
        if (a.doctor_id && !DOC_DOCTOR_ID) { DOC_DOCTOR_ID = String(a.doctor_id); applyDoctor(); }
      }
    } catch (_) { /* admission fill is optional */ }
  }
  renderDocPage();
}
function docDoctor(id) {
  DOC_DOCTOR_ID = id;
  applyDoctor();
  renderDocPage();
}
function docField(k, v) {
  if (!DOC_VALUES) return;
  DOC_VALUES[k] = v;
  updateDocPreview();
}
function docLine(ix, key, value) {
  if (!DOC_LINES[ix]) return;
  DOC_LINES[ix][key] = key === "description" ? value : (Number(value) || 0);
  const cell = document.getElementById("docLineAmt_" + ix);
  if (cell) cell.textContent = rs((Number(DOC_LINES[ix].qty) || 0) * (Number(DOC_LINES[ix].rate) || 0));
  const total = document.getElementById("docLineTotal");
  if (total) total.textContent = rs(docTotal(DOC_LINES));
  updateDocPreview();
}
function docAddLine() {
  DOC_LINES.push({ description: "", qty: 1, rate: "" });
  renderDocPage();
}
function docRemoveLine(ix) {
  DOC_LINES.splice(ix, 1);
  renderDocPage();
}
function updateDocPreview() {
  const t = DOC_TEMPLATES.find(x => x.id === DOC_ID);
  const el = document.getElementById("docPreview");
  if (el && t) el.innerHTML = docSheet(t);
  const total = document.getElementById("docLineTotal");
  if (total) total.textContent = rs(docTotal(DOC_LINES));
}
function docReset() {
  initDoc(DOC_ID);
  applyPatient();
  applyDoctor();
  renderDocPage();
}
function printHtml(html) {
  const root = document.getElementById("docPrintRoot");
  if (!root) { window.print(); return; }
  root.innerHTML = html;
  document.body.classList.add("printing-doc");
  const done = () => {
    document.body.classList.remove("printing-doc");
    root.innerHTML = "";
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}
function currentDocMeta() {
  const t = DOC_TEMPLATES.find(x => x.id === DOC_ID) || {};
  const p = (C.patients || []).find(x => String(x.id) === String(DOC_PATIENT_ID));
  const v = DOC_VALUES || {};
  return {
    doc_type: DOC_ID,
    doc_title: t.title || "Document",
    patient_id: p ? p.id : null,
    patient_name: p ? p.full_name : "",
    doctor_name: v.doctor_name || v.surgeon || v.anaesthetist || v.consultant || "",
    ref_no: v.ref_no || "",
  };
}
async function saveDocumentToRegister(html) {
  try {
    const r = await api("/documents", "POST", { ...currentDocMeta(), content: html });
    toast("Saved to document register (#" + r.id + ")");
    if (DOC_VIEW === "register") loadDocRegister();
  } catch (e) {
    toast("Printed, but could not save to register: " + e.message, true);
  }
}
async function printDocument() {
  const src = document.getElementById("docPreview");
  if (!src) { window.print(); return; }
  const html = src.innerHTML;
  await saveDocumentToRegister(html);
  printHtml(html);
}

/* ---------- document register ---------- */
async function renderDocRegister() {
  set(`
  <div class="page-head"><div><h2>Document register</h2><p>Every printed document is saved here with its patient, date and user. Reprint any copy.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="small info" onclick="docView('compose')">New document</button>
      ${USER.role === "Admin" ? `<button class="small info" onclick="docSettings()">Letterhead</button>` : ""}
    </div></div>
  <div class="help"><b>How to use:</b> filter by date, type or name, then click <b>Reprint</b> to print another copy or save it as a PDF. Each reprint is counted.</div>
  <div class="doc-form">
    <div class="form-grid">
      <div class="field"><label>From date</label><input id="dr_from" type="date" value="${esc(DOC_REG.from)}" onchange="docRegFilter()"/></div>
      <div class="field"><label>To date</label><input id="dr_to" type="date" value="${esc(DOC_REG.to)}" onchange="docRegFilter()"/></div>
      <div class="field"><label>Document type</label><select id="dr_type" onchange="docRegFilter()">
        <option value="">All documents</option>
        ${DOC_TEMPLATES.map(x => `<option value="${x.id}" ${DOC_REG.type === x.id ? "selected" : ""}>${esc(x.title)}</option>`).join("")}
      </select></div>
      <div class="field"><label>Search</label><input id="dr_q" value="${esc(DOC_REG.q)}" placeholder="Patient, reference or user" oninput="docRegSearch(this.value)"/></div>
    </div>
    <div style="display:flex;justify-content:flex-end;margin-top:8px">
      <button class="small" onclick="docRegClear()">Clear filters</button>
    </div>
  </div>
  <div id="docRegBody"><div class="empty">Loading...</div></div>`);
  await loadDocRegister();
}
function docRegFilter() {
  DOC_REG.from = val("dr_from");
  DOC_REG.to = val("dr_to");
  DOC_REG.type = val("dr_type");
  loadDocRegister();
}
let _docRegTimer = null;
function docRegSearch(v) {
  DOC_REG.q = v;
  clearTimeout(_docRegTimer);
  _docRegTimer = setTimeout(loadDocRegister, 300);
}
function docRegClear() {
  DOC_REG = { from: "", to: "", q: "", type: "" };
  renderDocRegister();
}
async function loadDocRegister() {
  const body = document.getElementById("docRegBody");
  if (!body) return;
  body.innerHTML = `<div class="empty">Loading...</div>`;
  try {
    const qs = new URLSearchParams();
    ["from", "to", "q", "type"].forEach(k => { if (DOC_REG[k]) qs.set(k, DOC_REG[k]); });
    const rows = await api("/documents" + (qs.toString() ? "?" + qs : ""));
    DOC_REG_ROWS.clear();
    rows.forEach(r => DOC_REG_ROWS.set(String(r.id), r));
    body.innerHTML = `<div class="panel" style="padding:0"><table><thead><tr>
      <th>Date &amp; time</th><th>Document</th><th>Patient</th><th>Reference</th><th>Printed by</th><th>Copies</th><th></th>
    </tr></thead><tbody>
      ${rows.map(r => `<tr>
        <td class="muted">${esc(fmtDateTime(r.created_at))}</td>
        <td><b>${esc(r.doc_title)}</b></td>
        <td>${esc(r.patient_name || "-")}</td>
        <td>${esc(r.ref_no || "-")}</td>
        <td>${esc(r.created_by_name || "-")}</td>
        <td>${r.print_count || 1}</td>
        <td class="row-actions">
          <button class="small info" onclick="reprintDocument(${r.id})">Reprint</button>
          ${USER.role === "Admin" ? `<button class="small danger" onclick="deleteRegister(${r.id})">Delete</button>` : ""}
        </td>
      </tr>`).join("") || `<tr><td colspan="7" class="empty">No documents found for these filters.</td></tr>`}
    </tbody></table></div>`;
  } catch (e) {
    body.innerHTML = `<div class="empty">Error: ${esc(e.message)}</div>`;
  }
}
function fmtDateTime(s) {
  if (!s) return "";
  return String(s).replace("T", " ").slice(0, 16);
}
async function reprintDocument(id) {
  try {
    const d = await api("/documents/" + id);
    printHtml(d.content);
    api("/documents/" + id + "/reprinted", "POST").then(loadDocRegister).catch(() => {});
    toast("Reprinting " + d.doc_title);
  } catch (e) { toast(e.message, true); }
}
async function deleteRegister(id) {
  const row = DOC_REG_ROWS.get(String(id));
  const label = row ? `${row.doc_title}${row.patient_name ? " for " + row.patient_name : ""}` : "this entry";
  if (!confirm(`Delete ${label} from the register? This does not affect the patient's file.`)) return;
  try { await api("/documents/" + id, "DELETE"); toast("Register entry deleted"); loadDocRegister(); }
  catch (e) { toast(e.message, true); }
}
function docSettings() {
  const s = DOC_SETTINGS || {};
  openModal("Document letterhead", `
    <p class="muted" style="margin-bottom:10px">The official Asalan Medical Complex letterhead and monogram are printed automatically. Add a phone or email if you want them shown, and confirm the address used in the footer.</p>
    <div class="form-grid">
      <div class="field full"><label>Hospital name</label><input id="f_dh_name" value="${esc(s.hospital || BRAND.name)}"/></div>
      <div class="field full"><label>Address</label><input id="f_dh_addr" value="${esc(s.hospital_address || BRAND.address)}" placeholder="Street, area, city"/></div>
      <div class="field"><label>Phone</label><input id="f_dh_phone" value="${esc(s.hospital_phone || "")}" placeholder="0300-0000000"/></div>
      <div class="field"><label>Email</label><input id="f_dh_email" value="${esc(s.hospital_email || "")}" placeholder="info@example.com"/></div>
    </div>`,
    [{ label: "Cancel", fn: closeModal },
     { label: "Save letterhead", cls: "btn-main", fn: async () => {
        try {
          const body = { hospital_name: val("f_dh_name"), hospital_address: val("f_dh_addr"), hospital_phone: val("f_dh_phone"), hospital_email: val("f_dh_email") };
          await api("/settings", "PUT", body);
          DOC_SETTINGS = { ...(DOC_SETTINGS || {}), hospital: body.hospital_name || BRAND.name, hospital_address: body.hospital_address, hospital_phone: body.hospital_phone, hospital_email: body.hospital_email };
          closeModal(); toast("Letterhead saved"); renderDocPage();
        } catch (e) { toast(e.message, true); }
      } }]);
}

/* ---------- delete helpers ---------- */
function delBtn(url, msg, label = "Delete") {
  return `<button class="small danger" data-url="${esc(url)}" data-msg="${esc(msg)}" onclick="delRec(this)">${label}</button>`;
}
async function delRec(el) {
  const url = typeof el === "string" ? el : el && el.dataset ? el.dataset.url : "";
  const msg = typeof el === "string" ? "Delete this record?" : (el && el.dataset ? el.dataset.msg : "") || "Delete this record?";
  if (!url) return;
  if (!confirm(msg)) return;
  const btn = el && el.tagName === "BUTTON" ? el : null;
  if (btn) { btn.disabled = true; btn.textContent = "Deleting..."; }
  try { await api(url, "DELETE"); toast("Deleted"); render(); }
  catch (e) { toast(e.message, true); if (btn) { btn.disabled = false; btn.textContent = "Delete"; } }
}
async function delPayroll(a, b, c) {
  const el = a && a.dataset ? a : null;
  const type = el ? el.dataset.type : a, id = el ? Number(el.dataset.id) : Number(b), name = el ? el.dataset.name : c;
  const month = ($("#pr_month") && $("#pr_month").value) || thisMonth();
  if (!confirm(`Delete salary payment record of ${name} for ${month}? The matching cash book entry is removed too.`)) return;
  try { await api("/payroll/delete", "POST", { employee_type: type, employee_id: id, month }); toast("Payroll record deleted"); viewPayroll(); } catch (e) { toast(e.message, true); }
}
async function delUser(a, b) {
  const el = a && a.dataset ? a : null;
  const id = el ? Number(el.dataset.id) : Number(a), uname = el ? el.dataset.name : b;
  if (!confirm(`Delete user account "${uname}"?`)) return;
  try { await api(`/users/${id}`, "DELETE"); toast("User deleted"); viewAudit(); } catch (e) { toast(e.message, true); }
}

/* ---------- util ---------- */
function filterTable(input, tableId) {
  const q = input.value.toLowerCase();
  document.querySelectorAll(`#${tableId} tbody tr`).forEach(tr => { tr.style.display = tr.textContent.toLowerCase().includes(q) ? "" : "none"; });
}

/* ---------- boot ---------- */
$("#netRetry").addEventListener("click", () => location.reload());
(async function init() {
  if (TOKEN) {
    try { const me = await api("/me"); USER = me.user; localStorage.setItem("user", JSON.stringify(USER)); startApp(); return; }
    catch (e) { if (!e.offline) TOKEN = ""; }
  }
  $("#loginView").style.display = "flex";
})();
