const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/* Cloudflare Workers has no disk and no sockets: the database is
   Durable Object SQLite and requests arrive as fetch(). Everything
   below is shared by both runtimes. */
const IS_WORKER = typeof globalThis.WebSocketPair !== "undefined";
const TZ = (typeof process !== "undefined" && process.env && process.env.HMS_TZ) || "Asia/Karachi";

/* esbuild must not try to bundle the optional SQLite drivers. */
function nodeRequire(name) { return eval("require")(name); }

const DatabaseSync = (() => {
  if (IS_WORKER) return null;
  try { return nodeRequire("node:sqlite").DatabaseSync; }
  catch (_) {
    try {
      const Better = nodeRequire("better-sqlite3");
      return class { constructor(f) { this.inner = new Better(f); }
        prepare(s) { return this.inner.prepare(s); }
        exec(s) { return this.inner.exec(s); }
        close() { return this.inner.close(); } };
    } catch (_) {
      console.error("\n  This app needs Node.js 22 or newer (built-in SQLite).");
      console.error("  In cPanel choose Node 22+, or run:  npm install better-sqlite3\n");
      process.exit(1);
    }
  }
})();

const PORT = process.env.PORT || 3000;
// Default: shared on the local network (LAN). Use start-local.bat to lock to this PC only.
const HOST = process.env.HOST || "0.0.0.0";
const DB_FILE = IS_WORKER ? ":memory:" : path.join(__dirname, "hospital.db");
const PUBLIC_DIR = IS_WORKER ? "/public" : path.join(__dirname, "public");
const HOSPITAL = "ASALAN MEDICAL COMPLEX";
const HOSPITAL_ADDRESS = "Tahli Mohri Road, Ghosia Chowk Rawalpindi";

const db = IS_WORKER ? null : new DatabaseSync(DB_FILE);
if (!IS_WORKER) DB().exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

/* ---- database access layer -------------------------------------------
   Every query in this file goes through DB(). On Windows/cPanel that is
   the local SQLite file. On Cloudflare it is Durable Object SQLite,
   which is the same SQLite engine but exposed synchronously, so no
   query had to be rewritten. */
let _cfAdapter = null, _cfFor = null;
function cfAdapter(sql) {
  const stamp = () => localDateTime();
  const fix = (q) => String(q)
    .replace(/datetime\s*\(\s*'now'\s*,\s*'localtime'\s*\)/gi, () => `'${stamp()}'`)
    .replace(/date\s*\(\s*'now'\s*,\s*'localtime'\s*\)/gi, () => `'${stamp().slice(0, 10)}'`)
    .replace(/datetime\s*\(\s*'now'\s*\)/gi, () => `'${stamp()}'`)
    .replace(/date\s*\(\s*'now'\s*\)/gi, () => `'${stamp().slice(0, 10)}'`);
  const args = (p) => p.map((v) => v === undefined ? null : (typeof v === "boolean" ? (v ? 1 : 0) : v));
  return {
    prepare(query) {
      const q = fix(query);
      return {
        get: (...p) => sql.exec(q, ...args(p)).toArray()[0],
        all: (...p) => sql.exec(q, ...args(p)).toArray(),
        run: (...p) => {
          const cur = sql.exec(q, ...args(p));
          let id = 0;
          try { id = Number(sql.exec("SELECT last_insert_rowid() AS id").one().id || 0); } catch (_) {}
          return { changes: Number(cur.rowsWritten || 0), lastInsertRowid: id };
        },
      };
    },
    exec(query) {
      const q = String(query).trim();
      // DO storage commits once per request; explicit transactions are not allowed.
      if (/^(BEGIN|COMMIT|ROLLBACK|END)\b/i.test(q)) return;
      return sql.exec(fix(q));
    },
    close() {},
  };
}
function DB() {
  const sql = globalThis.__HMS_SQL__;
  if (!sql) return db;
  if (_cfFor !== sql) { _cfFor = sql; _cfAdapter = cfAdapter(sql); }
  return _cfAdapter;
}

/* Full logical snapshot of every table (used by the nightly backup). */
function dumpDatabase() {
  const tables = {};
  const names = DB().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  for (const t of names) tables[t] = DB().prepare(`SELECT * FROM "${t}"`).all();
  return { taken_at: localDateTime(), tz: TZ, tables };
}

/* Configuration comes from Worker vars (Cloudflare) or process.env (Node). */
function envVar(k) {
  const v = (globalThis.__HMS_VARS__ && globalThis.__HMS_VARS__[k]) ||
            (typeof process !== "undefined" && process.env && process.env[k]);
  return v == null ? "" : String(v);
}

/* Every printed receipt gets a short verification code. The public
   /api/verify endpoint only proves that the hospital issued this invoice and
   its amount/status; it never exposes patient details. */
async function receiptToken(inv) {
  const salt = envVar("HMS_VERIFY_SALT") || "amc-receipt-v1";
  const text = `${inv.invoice_no}|${inv.created_at || ""}|${Number(inv.total || 0)}|${salt}`;
  const bits = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bits)].slice(0, 10).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* ================= SCHEMA ================= */
const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL, role TEXT NOT NULL, full_name TEXT);
CREATE TABLE patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT, mrn TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL, age INTEGER, gender TEXT, dob TEXT,
  contact TEXT, cnic TEXT, emergency_contact TEXT, blood_group TEXT,
  medical_history TEXT, registration_date TEXT, account_status TEXT DEFAULT 'Active');
CREATE TABLE doctors (
  id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT NOT NULL,
  specialization TEXT, license_no TEXT, cnic TEXT,
  employment_type TEXT NOT NULL DEFAULT 'SALARIED',
  base_monthly_salary REAL, commission_percentage REAL, opd_fee REAL, consultation_hours TEXT);
CREATE TABLE staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT NOT NULL,
  designation TEXT, basic_salary REAL, joining_date TEXT);
CREATE TABLE appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL,
  doctor_id INTEGER NOT NULL, date TEXT NOT NULL, time TEXT,
  token INTEGER, reason TEXT, opd_fee REAL,
  status TEXT DEFAULT 'Pending', created_by TEXT);
CREATE TABLE medical_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT, patient_id INTEGER NOT NULL,
  appointment_id INTEGER, doctor_id INTEGER, diagnosis TEXT,
  prescription TEXT, lab_reports TEXT, treatment_notes TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE pharmacy_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, batch_number TEXT, medicine_name TEXT NOT NULL,
  category TEXT, generic_name TEXT, stock_quantity INTEGER DEFAULT 0,
  reorder_level INTEGER DEFAULT 10, purchase_price REAL DEFAULT 0,
  retail_sale_price REAL DEFAULT 0, manufacture_date TEXT, expiry_date TEXT);
CREATE TABLE invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT UNIQUE NOT NULL,
  patient_id INTEGER NOT NULL, appointment_id INTEGER, subtotal REAL DEFAULT 0,
  discount REAL DEFAULT 0, tax REAL DEFAULT 0, total REAL DEFAULT 0,
  payment_method TEXT DEFAULT 'Cash', status TEXT DEFAULT 'Unpaid',
  cashier_id INTEGER, void_reason TEXT,
  created_at TEXT DEFAULT (datetime('now')), paid_at TEXT);
CREATE TABLE invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL,
  item_type TEXT NOT NULL, description TEXT, qty INTEGER DEFAULT 1,
  unit_price REAL DEFAULT 0, doctor_id INTEGER, staff_id INTEGER, stock_item_id INTEGER);
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, expense_date TEXT NOT NULL,
  category TEXT NOT NULL, amount REAL NOT NULL, approved_by INTEGER,
  receipt_ref TEXT, payment_mode TEXT DEFAULT 'Cash', notes TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE payroll (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee_type TEXT NOT NULL,
  employee_id INTEGER NOT NULL, month TEXT NOT NULL, basic REAL DEFAULT 0,
  overtime REAL DEFAULT 0, deductions REAL DEFAULT 0, paid_amount REAL DEFAULT 0,
  payment_date TEXT, status TEXT DEFAULT 'Pending',
  UNIQUE(employee_type, employee_id, month));
CREATE TABLE ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT, entry_date TEXT NOT NULL,
  particulars TEXT NOT NULL, ref_type TEXT, ref_id INTEGER,
  received REAL DEFAULT 0, paid REAL DEFAULT 0, notes TEXT,
  created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT,
  action TEXT, details TEXT, created_at TEXT DEFAULT (datetime('now')));
`;

function now() { return localDateTime().slice(0, 10); }
function monthOf(d) { return (d || now()).slice(0, 7); }
function localDateTime(d) {
  const x = d || new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(x);
  const o = {};
  for (const p of parts) o[p.type] = p.value;
  return `${o.year}-${o.month}-${o.day} ${o.hour === "24" ? "00" : o.hour}:${o.minute}`;
}
function parseLocalDateTime(s) {
  const m = String(s || "").match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
}
function stayInfo(row) {
  const start = parseLocalDateTime(row.admission_at);
  const end = row.discharge_at ? parseLocalDateTime(row.discharge_at) : new Date();
  if (!start || !end || end < start) return { stayHours: 0, stayDays: 1, dayNumber: 1, expected_exit: "" };
  const ms = end - start;
  const hours = Math.floor(ms / 3600000);
  const days = Math.max(1, Math.ceil(ms / 86400000));
  const dayNumber = Math.floor(ms / 86400000) + 1;
  let expected_exit = "";
  if (row.expected_days) {
    const ex = new Date(start.getTime() + Number(row.expected_days) * 86400000);
    expected_exit = localDateTime(ex).slice(0, 10);
  }
  return { stayHours: hours, stayDays: days, dayNumber, expected_exit };
}
const ADMISSION_SELECT = `SELECT a.*, pt.full_name patient_name, pt.mrn, pt.contact patient_contact,
    pt.age, pt.gender, d.full_name doctor_name, ap.token appointment_token, ap.date appointment_date
  FROM admissions a JOIN patients pt ON pt.id=a.patient_id
  LEFT JOIN doctors d ON d.id=a.doctor_id
  LEFT JOIN appointments ap ON ap.id=a.appointment_id`;
function getAdmission(id) {
  const row = DB().prepare(ADMISSION_SELECT + " WHERE a.id=?").get(Number(id));
  return row ? { ...row, ...stayInfo(row) } : null;
}

/* Doctor pay: SALARIED (monthly only), COMMISSION (% of OPD+procedures), BOTH (salary + %) */
function doctorPayType(t) {
  t = String(t || "SALARIED").toUpperCase().replace(/\s+/g, "_");
  if (t === "BOTH" || t === "SALARY_COMMISSION" || t === "SALARY+COMMISSION") return "BOTH";
  if (t === "COMMISSION") return "COMMISSION";
  return "SALARIED";
}
function validateDoctor(data) {
  const type = doctorPayType(data.employment_type);
  const salary = data.base_monthly_salary == null || data.base_monthly_salary === "" ? null : Number(data.base_monthly_salary);
  const commission = data.commission_percentage == null || data.commission_percentage === "" ? null : Number(data.commission_percentage);
  const opdFee = data.opd_fee == null || data.opd_fee === "" ? 0 : Number(data.opd_fee);
  if (!Number.isFinite(opdFee) || opdFee < 0) throw new Error("OPD fee must be zero or more");
  if ((type === "SALARIED" || type === "BOTH") && (salary == null || !Number.isFinite(salary) || salary < 0)) {
    throw new Error("Monthly salary is required for this pay type");
  }
  if ((type === "COMMISSION" || type === "BOTH") && (commission == null || !Number.isFinite(commission) || commission < 0 || commission > 100)) {
    throw new Error("Doctor's share must be between 0 and 100%");
  }
  return {
    ...data,
    employment_type: type,
    base_monthly_salary: type === "COMMISSION" ? null : salary,
    commission_percentage: type === "SALARIED" ? null : commission,
    opd_fee: opdFee,
  };
}
/* Every person registered in the system must have a valid 13-digit CNIC. */
function normalizeCnic(v) {
  const digits = String(v == null ? "" : v).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length !== 13) throw new Error("CNIC must be 13 digits, like 12345-1234567-1");
  return digits.slice(0, 5) + "-" + digits.slice(5, 12) + "-" + digits.slice(12);
}
function requireCnic(v, who) {
  const c = normalizeCnic(v);
  if (!c) throw new Error(who + " CNIC is required");
  return c;
}
function doctorRevenue(id, month) {
  return DB().prepare(`SELECT
      COALESCE(SUM(CASE WHEN ii.item_type='Consultation' THEN ii.qty*ii.unit_price END),0) opd_rev,
      COALESCE(SUM(CASE WHEN ii.item_type='Procedure' THEN ii.qty*ii.unit_price END),0) proc_rev,
      COALESCE(SUM(ii.qty*ii.unit_price),0) total_rev, COUNT(*) bills
    FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id
    WHERE ii.doctor_id=? AND i.status='Paid' AND substr(i.created_at,1,7)=?`).get(id, month);
}
function doctorCompensation(d, month, pr) {
  const type = doctorPayType(d.employment_type);
  const rev = doctorRevenue(d.id, month);
  const salary = (type === "SALARIED" || type === "BOTH") ? Number(d.base_monthly_salary || 0) : 0;
  const pct = Number(d.commission_percentage || 0);
  const commission = (type === "COMMISSION" || type === "BOTH")
    ? Math.round((Number(rev.opd_rev) + Number(rev.proc_rev)) * pct / 100) : 0;
  const ot = Number(pr?.overtime || 0);
  const ded = Number(pr?.deductions || 0);
  const due = salary + commission + ot - ded;
  let formula = "";
  if (type === "SALARIED") formula = `Monthly salary ${salary} + OT ${ot} − deductions ${ded}`;
  else if (type === "COMMISSION") formula = `(OPD ${rev.opd_rev} + procedures ${rev.proc_rev}) × ${pct}%`;
  else formula = `Salary ${salary} + (OPD ${rev.opd_rev} + procedures ${rev.proc_rev}) × ${pct}% + OT ${ot} − deductions ${ded}`;
  return { type, salary, commission, pct, due, formula, rev, ot, ded };
}

function initDB() {
  const hasMeta = DB().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='meta'").get();
  let ver = null;
  if (hasMeta) { try { ver = DB().prepare("SELECT value FROM meta WHERE key='schema'").get()?.value; } catch (_) {} }
  if (ver === "3") return;
  const tables = DB().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  for (const t of tables) DB().exec(`DROP TABLE IF EXISTS "${t.name}"`);
  DB().exec(SCHEMA);
  DB().prepare("INSERT INTO meta (key,value) VALUES ('schema','3'), ('opening_balance',?)")
    .run(envVar("HMS_ENV") === "production" ? "0" : "114000");
  seed();
}

function L(date, particulars, received, paid, refType, refId, notes) {
  DB().prepare("INSERT INTO ledger (entry_date,particulars,ref_type,ref_id,received,paid,notes) VALUES (?,?,?,?,?,?,?)")
    .run(date, particulars, refType || null, refId || null, received || 0, paid || 0, notes || null);
}
function audit(userId, username, action, details) {
  DB().prepare("INSERT INTO audit_log (user_id,username,action,details) VALUES (?,?,?,?)")
    .run(userId || null, username || null, action, details || "");
}
function createVisitInvoice(appointmentId, actorId) {
  const appointment = DB().prepare(`SELECT a.*, d.full_name doctor_name
    FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.id=?`).get(appointmentId);
  if (!appointment) throw new Error("Appointment not found");
  const existing = DB().prepare("SELECT id,invoice_no FROM invoices WHERE appointment_id=?").get(appointmentId);
  if (existing) return existing;
  const no = nextNo("invoices", "INV-", "invoice_no");
  const total = Number(appointment.opd_fee || 0);
  const info = DB().prepare(`INSERT INTO invoices
    (invoice_no,patient_id,appointment_id,subtotal,total,payment_method,status,cashier_id,created_at)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(
    no, appointment.patient_id, appointment.id, total, total, "Cash", "Unpaid", actorId || null, localDateTime());
  const invoiceId = Number(info.lastInsertRowid);
  DB().prepare(`INSERT INTO invoice_items
    (invoice_id,item_type,description,qty,unit_price,doctor_id)
    VALUES (?,?,?,?,?,?)`).run(invoiceId, "Consultation", "OPD - " + appointment.doctor_name, 1, total, appointment.doctor_id);
  return { id: invoiceId, invoice_no: no };
}
/* Ward rent is billed for every started day of the stay. It is added to the
   linked visit bill when that bill is still unpaid, otherwise to a new bill.
   Re-running this updates the same rent line instead of duplicating it. */
function recomputeInvoiceTotals(invoiceId) {
  const inv = DB().prepare("SELECT * FROM invoices WHERE id=?").get(invoiceId);
  if (!inv) return null;
  const sub = Number(DB().prepare("SELECT COALESCE(SUM(qty*unit_price),0) s FROM invoice_items WHERE invoice_id=?").get(invoiceId).s || 0);
  const total = sub - Number(inv.discount || 0) + Number(inv.tax || 0);
  DB().prepare("UPDATE invoices SET subtotal=?, total=? WHERE id=?").run(sub, total, invoiceId);
  return { subtotal: sub, total };
}
function applyAdmissionRent(a) {
  if (!a || a.status !== "Discharged" || !(Number(a.daily_rate) > 0)) return null;
  const info = stayInfo(a);
  const days = Math.max(1, Number(info.stayDays) || 1);
  const rate = Number(a.daily_rate);
  const amount = days * rate;
  const label = `Ward rent — ${a.ward || "Admission"} (${days} day${days === 1 ? "" : "s"} × Rs ${rate})`;
  const existing = a.rent_item_id
    ? DB().prepare("SELECT ii.*, i.status invoice_status, i.invoice_no FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id WHERE ii.id=?").get(a.rent_item_id)
    : null;
  if (existing && existing.invoice_status === "Unpaid") {
    DB().prepare("UPDATE invoice_items SET description=?, qty=?, unit_price=? WHERE id=?").run(label, days, rate, existing.id);
    const t = recomputeInvoiceTotals(existing.invoice_id);
    return { action: "updated", days, rate, amount, invoice_id: existing.invoice_id, invoice_no: existing.invoice_no, total: t && t.total };
  }
  if (existing && existing.invoice_status === "Paid") {
    return { action: "already-paid", days, rate, amount, invoice_id: existing.invoice_id, invoice_no: existing.invoice_no };
  }
  let inv = a.appointment_id
    ? DB().prepare("SELECT * FROM invoices WHERE appointment_id=? AND status='Unpaid' ORDER BY id DESC").get(a.appointment_id)
    : null;
  if (!inv) {
    const no = nextNo("invoices", "INV-", "invoice_no");
    const ins = DB().prepare(`INSERT INTO invoices
      (invoice_no,patient_id,appointment_id,subtotal,total,payment_method,status,cashier_id,created_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(no, a.patient_id, null, 0, 0, "Cash", "Unpaid", null, localDateTime());
    inv = DB().prepare("SELECT * FROM invoices WHERE id=?").get(Number(ins.lastInsertRowid));
  }
  const line = DB().prepare(`INSERT INTO invoice_items (invoice_id,item_type,description,qty,unit_price)
    VALUES (?,?,?,?,?)`).run(inv.id, "Rent", label, days, rate);
  DB().prepare("UPDATE admissions SET rent_item_id=? WHERE id=?").run(Number(line.lastInsertRowid), a.id);
  const t = recomputeInvoiceTotals(inv.id);
  return { action: "created", days, rate, amount, invoice_id: inv.id, invoice_no: inv.invoice_no, total: t && t.total };
}
function seed() {
  if (envVar("HMS_ENV") === "production") {
    const pass = envVar("HMS_ADMIN_PASSWORD") || "ChangeMe-Now-2026";
    DB().prepare("INSERT INTO users (username,password,role,full_name) VALUES (?,?,?,?)")
      .run("admin", pass, "Admin", "Hospital Administrator");
    audit(null, "system", "SEED", "Fresh production database");
    return;
  }
  // users
  const u = DB().prepare("INSERT INTO users (username,password,role,full_name) VALUES (?,?,?,?)");
  u.run("admin", "admin123", "Admin", "Hospital Administrator");
  u.run("reception", "reception123", "Receptionist", "Front Desk");
  u.run("pharmacy", "pharmacy123", "Pharmacist", "Pharmacy Counter");
  u.run("doctor", "doctor123", "Doctor", "On-Call Doctor");

  // doctors (dual compensation model)
  const d = DB().prepare("INSERT INTO doctors (full_name,specialization,license_no,employment_type,base_monthly_salary,commission_percentage,opd_fee,consultation_hours) VALUES (?,?,?,?,?,?,?,?)");
  d.run("Dr Tehniyat", "Gynecology", "PMC-11001", "SALARIED", 130000, null, 1000, "Mon-Sat 10:00-15:00");
  d.run("Dr Adeela", "General Physician", "PMC-11002", "COMMISSION", null, 67, 1000, "Daily 11:00-17:00");
  d.run("Dr Moaz", "General Physician", "PMC-11003", "BOTH", 40000, 30, 500, "Mon-Sat 09:00-13:00");
  d.run("Dr Momin", "General Physician", "PMC-11004", "SALARIED", 60000, null, 500, "Mon-Sat 16:00-20:00");

  // staff (from SALARIES DETAILS.xlsx)
  const s = DB().prepare("INSERT INTO staff (full_name,designation,basic_salary,joining_date) VALUES (?,?,?,?)");
  s.run("Ahmad", "Assistant", 25000, "2024-01-10");
  s.run("Hamza", "Assistant", 25000, "2024-03-15");
  s.run("Merin", "LHV", 40000, "2022-06-01");
  s.run("Farwa", "LHV", 40000, "2022-08-12");
  s.run("Prince", "OT Person", 25000, "2023-02-20");
  s.run("Munir", "Sweeper", 20000, "2021-05-05");
  s.run("Sweeper 2", "Sweeper", 16000, "2023-11-01");
  s.run("Naziya", "Lady Worker", 20000, "2023-04-18");
  s.run("Shahida", "Lady Worker", 20000, "2023-07-02");
  s.run("IT Person", "IT Support", 25000, "2024-09-01");

  // patients
  const p = DB().prepare("INSERT INTO patients (mrn,full_name,age,gender,dob,contact,emergency_contact,blood_group,medical_history,registration_date,account_status) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  p.run("AMC-0001", "Ahmed Raza", 34, "Male", "1992-04-12", "03001234567", "03007654321", "O+", "None known", now(), "Active");
  p.run("AMC-0002", "Fatima Khan", 28, "Female", "1998-09-03", "03111234567", "03117654321", "A+", "Mild asthma", now(), "Active");
  p.run("AMC-0003", "Muhammad Bilal", 52, "Male", "1974-01-25", "03211234567", "03217654321", "B+", "Diabetes, Hypertension", now(), "Active");
  p.run("AMC-0004", "Ayesha Siddiqui", 41, "Female", "1985-06-18", "03331234567", "03337654321", "AB+", "Thyroid", now(), "Active");
  p.run("AMC-0005", "Bilquis Bibi", 63, "Female", "1963-11-30", "03451234567", "03457654321", "O-", "Arthritis, BP", now(), "Active");
  p.run("AMC-0006", "Zafar Iqbal", 47, "Male", "1979-02-14", "03001112223", "03003334445", "A-", "Smoker", now(), "Active");

  // pharmacy items
  const ph = DB().prepare("INSERT INTO pharmacy_items (batch_number,medicine_name,category,generic_name,stock_quantity,reorder_level,purchase_price,retail_sale_price,manufacture_date,expiry_date) VALUES (?,?,?,?,?,?,?,?,?,?)");
  ph.run("B-2201", "Panadol 500mg", "Analgesic", "Paracetamol", 500, 50, 2.5, 4, "2026-01-01", "2028-01-01");
  ph.run("B-2202", "Brufen 400mg", "Analgesic", "Ibuprofen", 300, 40, 5, 8, "2026-02-01", "2028-02-01");
  ph.run("B-2203", "Augmentin 625mg", "Antibiotic", "Co-Amoxiclav", 180, 30, 42, 60, "2026-03-01", "2027-09-01");
  ph.run("B-2204", "Risek 20mg", "PPI", "Omeprazole", 220, 40, 12, 18, "2026-01-15", "2028-01-15");
  ph.run("B-2205", "Ventolin Inhaler", "Rescue Inhaler", "Salbutamol", 8, 15, 280, 350, "2026-04-01", "2027-12-01");
  ph.run("B-2206", "ORS Sachet", "Rehydration", "Oral Rehydration Salts", 400, 60, 8, 12, "2026-05-01", "2028-05-01");
  ph.run("B-2207", "Ceftrex 500mg", "Antibiotic", "Cefixime", 60, 25, 95, 130, "2026-02-20", "2027-08-20");
  ph.run("B-2208", "Betadine 100ml", "Antiseptic", "Povidone Iodine", 45, 15, 130, 175, "2026-01-10", "2029-01-10");

  // appointments (today + history)
  const docs = [1, 2, 3, 4];
  const ap = DB().prepare("INSERT INTO appointments (patient_id,doctor_id,date,time,token,reason,opd_fee,status,created_by) VALUES (?,?,?,?,?,?,?,?,?)");
  ap.run(1, 1, now(), "10:30", 1, "ANC follow-up", 1000, "Pending", "reception");
  ap.run(2, 2, now(), "11:15", 2, "Fever and sore throat", 1000, "Pending", "reception");
  ap.run(3, 4, now(), "17:00", 3, "BP and sugar check", 500, "Pending", "reception");
  ap.run(4, 1, now(), "12:00", 4, "Thyroid review", 1000, "Completed", "reception");

  // medical records
  const mr = DB().prepare("INSERT INTO medical_records (patient_id,appointment_id,doctor_id,diagnosis,prescription,lab_reports,treatment_notes) VALUES (?,?,?,?,?,?,?)");
  mr.run(4, 4, 1, "Hypothyroidism, stable", "Thyroxine 50mcg daily before breakfast", "TSH 4.2 (in range)", "Review after 3 months");
  mr.run(3, null, 4, "Controlled hypertension", "Telmisartan 40mg daily", "FBS 118, HbA1c 6.8", "Continue medication, low salt diet");

  /* ---- generate ~150 paid invoices across last 30 days (realistic cash book) ---- */
  const inv = DB().prepare("INSERT INTO invoices (invoice_no,patient_id,subtotal,discount,tax,total,payment_method,status,cashier_id,created_at,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  const iti = DB().prepare("INSERT INTO invoice_items (invoice_id,item_type,description,qty,unit_price,doctor_id,stock_item_id) VALUES (?,?,?,?,?,?,?)");
  const docData = [{ id: 1, name: "Dr Tehniyat", fee: 1000 }, { id: 2, name: "Dr Adeela", fee: 1000 }, { id: 3, name: "Dr Moaz", fee: 500 }, { id: 4, name: "Dr Momin", fee: 500 }];
  const meds = [{ id: 1, n: "Panadol 500mg", p: 4, c: 2.5 }, { id: 2, n: "Brufen 400mg", p: 8, c: 5 }, { id: 4, n: "Risek 20mg", p: 18, c: 12 }, { id: 6, n: "ORS Sachet", p: 12, c: 8 }];
  const others = [{ n: "BP Checking", p: 100 }, { n: "Emergency", p: 2000 }, { n: "UPT", p: 200 }, { n: "Dressing", p: 500 }];
  let invNo = 1000;
  const dstr = (off) => { const x = new Date(); x.setDate(x.getDate() - off); return x.toISOString().slice(0, 10); };
  function mkInvoice(date, items) {
    const sub = items.reduce((s, i) => s + i.qty * i.unit_price, 0);
    const r = inv.run(`INV-${invNo++}`, 1 + Math.floor(Math.random() * 6), sub, 0, 0, sub, "Cash", "Paid", 1, date + " 12:00:00", date + " 12:05:00");
    const iid = Number(r.lastInsertRowid);
    const parts = new Set();
    for (const i of items) {
      iti.run(iid, i.item_type, i.description, i.qty, i.unit_price, i.doctor_id || null, i.stock_item_id || null);
      if (i.item_type === "Consultation" && i.doctor_name) parts.add("OPD (" + i.doctor_name + ")");
      else parts.add(i.item_type === "Pharmacy" ? "MEDICINES" : i.item_type.toUpperCase());
    }
    L(date, [...parts].join(" / "), sub, 0, "invoice", iid, null);
    return iid;
  }
  for (let day = 30; day >= 0; day--) {
    const date = dstr(day);
    const n = 9 + Math.floor(Math.random() * 7); // 9-15 patients per day
    for (let k = 0; k < n; k++) {
      const items = [];
      const dc = docData[Math.floor(Math.random() * 4)];
      items.push({ item_type: "Consultation", description: "OPD - " + dc.name, qty: 1, unit_price: dc.fee, doctor_id: dc.id, doctor_name: dc.name });
      if (Math.random() < 0.7) { const m = meds[Math.floor(Math.random() * meds.length)]; items.push({ item_type: "Pharmacy", description: m.n, qty: 1 + Math.floor(Math.random() * 5), unit_price: m.p, stock_item_id: m.id }); }
      if (Math.random() < 0.35) { const o = others[Math.floor(Math.random() * others.length)]; items.push({ item_type: "Other", description: o.n, qty: 1, unit_price: o.p }); }
      if (Math.random() < 0.08) items.push({ item_type: "Lab", description: ["CBC", "LFT", "FBS", "Urine R/E"][Math.floor(Math.random() * 4)], qty: 1, unit_price: 300 + Math.floor(Math.random() * 12) * 250 });
      mkInvoice(date, items);
    }
  }
  // big procedure income (like their Procedure column)
  mkInvoice(dstr(12), [{ item_type: "Procedure", description: "Minor Surgery - Dr Tehniyat", qty: 1, unit_price: 46000, doctor_id: 1, doctor_name: "Dr Tehniyat" }]);
  mkInvoice(dstr(6), [{ item_type: "Procedure", description: "D&C - Dr Tehniyat", qty: 1, unit_price: 22000, doctor_id: 1, doctor_name: "Dr Tehniyat" }, { item_type: "Lab", description: "LFT + CBC", qty: 1, unit_price: 3500 }]);
  // unpaid invoice
  const ru = inv.run("INV-2001", 3, 820, 0, 0, 820, "Cash", "Unpaid", 1, now() + " 09:00:00", null);
  iti.run(Number(ru.lastInsertRowid), "Consultation", "OPD - Dr Momin", 1, 500, 4, null);
  iti.run(Number(ru.lastInsertRowid), "Pharmacy", "Risek 20mg", 1, 18, null, 4);
  iti.run(Number(ru.lastInsertRowid), "Lab", "FBS", 1, 300, null, null);

  // expenses
  const ex = DB().prepare("INSERT INTO expenses (expense_date,category,amount,approved_by,receipt_ref,payment_mode,notes) VALUES (?,?,?,?,?,?,?)");
  function mkExp(date, cat, amt, ref, mode, notes, ledger = true) {
    const r = ex.run(date, cat, amt, 1, ref, mode, notes);
    if (ledger) L(date, cat.toUpperCase() + (notes ? " - " + notes : ""), 0, amt, "expense", Number(r.lastInsertRowid), ref);
  }
  mkExp(dstr(26), "Utility", 147000, "RENT-SEP", "Bank", "Hospital Rent");
  mkExp(dstr(22), "Utility", 73156, "ELECT-SEP", "Cash", "Electricity Bill");
  mkExp(dstr(18), "Pharmacy Procurement", 84200, "PUR-118", "Cash", "Medicine stock purchase");
  mkExp(dstr(4), "Supplies", 4200, "SUP-33", "Cash", "Medical supplies");
  mkExp(dstr(1), "Maintenance", 500, null, "Cash", "Petrol");

  // payroll for current month (amounts from SALARIES DETAILS.xlsx)
  const pm = monthOf();
  const pr = DB().prepare("INSERT INTO payroll (employee_type,employee_id,month,basic,overtime,deductions,paid_amount,payment_date,status) VALUES (?,?,?,?,?,?,?,?,?)");
  function mkPay(type, id, basic, paid, payDate) {
    pr.run(type, id, pm, basic, 0, 0, paid, paid > 0 ? payDate : null, paid >= basic ? "Paid" : paid > 0 ? "Partial" : "Pending");
    if (paid > 0) {
      const nm = type === "Doctor" ? DB().prepare("SELECT full_name FROM doctors WHERE id=?").get(id).full_name : DB().prepare("SELECT full_name FROM staff WHERE id=?").get(id).full_name;
      L(payDate || dstr(2), "SALARY - " + nm, 0, paid, "payroll", null, type + "#" + id + " " + pm);
    }
  }
  mkPay("Doctor", 1, 130000, 65000, dstr(8)); // Dr Tehniyat half paid
  mkPay("Doctor", 3, 60000, 0);               // Dr Moaz pending
  mkPay("Doctor", 4, 60000, 0);               // Dr Momin pending
  mkPay("Staff", 1, 25000, 0);                // Ahmad pending
  mkPay("Staff", 2, 25000, 0);                // Hamza pending
  mkPay("Staff", 3, 40000, 40000, dstr(9));   // Merin paid
  mkPay("Staff", 4, 40000, 40000, dstr(9));   // Farwa paid
  mkPay("Staff", 5, 25000, 25000, dstr(9));   // Prince paid
  mkPay("Staff", 6, 20000, 20000, dstr(9));   // Munir paid
  mkPay("Staff", 7, 16000, 16000, dstr(10));  // Sweeper 2 paid
  mkPay("Staff", 8, 20000, 20000, dstr(9));   // Naziya paid
  mkPay("Staff", 9, 20000, 20000, dstr(9));   // Shahida paid
  mkPay("Staff", 10, 25000, 25000, dstr(10)); // IT paid

  audit(null, "system", "SEED", "Demo database initialized");
}

const TABLE_COLS = {};
function bootDatabase() {
  initDB();

/* ================= DOCUMENT REGISTER =================
   Created separately from SCHEMA so upgrades never touch existing hospital data. */
DB().exec(`
  CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_type TEXT NOT NULL,
    doc_title TEXT NOT NULL,
    patient_id INTEGER,
    patient_name TEXT,
    doctor_name TEXT,
    ref_no TEXT,
    content TEXT NOT NULL,
    created_by INTEGER,
    created_by_name TEXT,
    created_at TEXT DEFAULT (datetime('now','localtime')),
    print_count INTEGER DEFAULT 1,
    last_printed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_documents_created ON documents(created_at);
  CREATE INDEX IF NOT EXISTS idx_documents_patient ON documents(patient_id);
`);

/* ================= ADMISSIONS / IN-PATIENT STAYS =================
   Entry and exit times for patients who stay in the hospital.
   Created separately from SCHEMA so upgrades never touch existing data. */
DB().exec(`
  CREATE TABLE IF NOT EXISTS admissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    patient_id INTEGER NOT NULL,
    doctor_id INTEGER,
    ward TEXT,
    bed TEXT,
    reason TEXT,
    admission_at TEXT NOT NULL,
    expected_days INTEGER,
    discharge_at TEXT,
    discharge_notes TEXT,
    status TEXT DEFAULT 'Admitted',
    created_by INTEGER,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_admissions_patient ON admissions(patient_id);
  CREATE INDEX IF NOT EXISTS idx_admissions_status ON admissions(status);
  CREATE INDEX IF NOT EXISTS idx_admissions_entry ON admissions(admission_at);
`);

/* ================= LOGIN SESSIONS (persistent) =================
   Kept in the database so logins survive a server restart, which
   happens regularly on shared hosting / app-pool recycling. */
DB().exec(`
  CREATE TABLE IF NOT EXISTS app_sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    username TEXT,
    role TEXT,
    full_name TEXT,
    created_at TEXT DEFAULT (datetime('now','localtime')),
    last_seen TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON app_sessions(user_id);
`);

/* Non-destructive column additions for databases created by older versions. */
function ensureColumn(table, column, decl) {
  const has = DB().prepare("SELECT name FROM pragma_table_info(?)").all(table).some((c) => c.name === column);
  if (!has) DB().exec(`ALTER TABLE "${table}" ADD COLUMN ${column} ${decl}`);
}
ensureColumn("patients", "cnic", "TEXT");
ensureColumn("doctors", "cnic", "TEXT");
ensureColumn("staff", "cnic", "TEXT");
ensureColumn("users", "cnic", "TEXT");
ensureColumn("invoice_items", "staff_id", "INTEGER");
ensureColumn("invoice_items", "cost_price", "REAL");
/* Link a hospital stay to the visit that caused it. */
ensureColumn("admissions", "appointment_id", "INTEGER");
/* Daily ward/bed rent, added to the bill automatically on discharge. */
ensureColumn("admissions", "daily_rate", "REAL");
ensureColumn("admissions", "rent_item_id", "INTEGER");
/* Patient family relation (son of / daughter of / wife of ...) and address. */
ensureColumn("patients", "relation_type", "TEXT");
ensureColumn("patients", "relation_name", "TEXT");
ensureColumn("patients", "address", "TEXT");
/* Each expense can be filed under a configurable expense head. */
ensureColumn("expenses", "head_id", "INTEGER");

/* ================= SERVICES & EXPENSE HEADS (user configuration) =================
   Kept separately from the core schema so existing hospital data is never touched.
   These are configuration, not patient data: they survive "Delete all data". */
DB().exec(`
  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    category TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
  CREATE TABLE IF NOT EXISTS expense_heads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    note TEXT,
    active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );
`);
if (!DB().prepare("SELECT COUNT(*) c FROM services").get().c) {
  const ins = DB().prepare("INSERT INTO services (name,price,category) VALUES (?,?,?)");
  [
    ["Tetanus Injection", 500, "Injection"],
    ["Injection (IM / IV)", 300, "Injection"],
    ["Dressing / Bandage", 500, "Dressing"],
    ["Nebulization", 500, "Procedure"],
    ["IV Fluids", 800, "Procedure"],
    ["BP / Sugar Check", 100, "Check-up"],
    ["Ear Syringing", 800, "Procedure"],
    ["Suture / Stitch Removal", 500, "Procedure"],
  ].forEach(([name, price, category]) => ins.run(name, price, category));
}
if (!DB().prepare("SELECT COUNT(*) c FROM expense_heads").get().c) {
  const ins = DB().prepare("INSERT INTO expense_heads (name) VALUES (?)");
  ["Utility", "Maintenance", "Supplies", "Pharmacy Procurement",
   "Doctor Commission Payouts", "Salaries", "Other"].forEach((name) => ins.run(name));
}

/* column whitelist per table (so beforeInsert-injected fields like mrn/token are saved) */
for (const t of ["users", "patients", "doctors", "staff", "appointments", "medical_records",
                 "pharmacy_items", "invoices", "invoice_items", "expenses", "payroll", "ledger", "audit_log"]) {
  try { TABLE_COLS[t] = DB().prepare("SELECT name FROM pragma_table_info(?)").all(t).map((c) => c.name); } catch (_) {}
}
}
if (!IS_WORKER) bootDatabase();

/* ================= RBAC ================= */
const PERMS = {
  Admin: "*",
  Receptionist: { patients: "rw", doctors: "r", appointments: "rw", admissions: "rw", records: "-", pharmacy: "r", billing: "rw", documents: "rw", expenses: "r", payroll: "-", ledger: "-", reports: "-", audit: "-", users: "-" },
  Pharmacist: { patients: "r", doctors: "r", appointments: "r", admissions: "r", records: "-", pharmacy: "rw", billing: "rw", expenses: "r", payroll: "-", ledger: "r", reports: "r", audit: "-", users: "-" },
  Doctor: { patients: "r", doctors: "r", appointments: "r", admissions: "r", records: "rw", pharmacy: "r", billing: "-", documents: "rw", expenses: "-", payroll: "r", ledger: "-", reports: "-", audit: "-", users: "-" },
};
function can(user, resource, act) {
  const p = PERMS[user.role];
  if (p === "*") return true;
  const v = p[resource];
  if (!v || v === "-") return false;
  return act === "r" ? v.includes("r") : v.includes("w");
}

/* ================= HELPERS ================= */
const sessions = new Map();
const LOGIN_FAILS = new Map();
function loginBlocked(key) {
  const rec = LOGIN_FAILS.get(key);
  if (!rec) return false;
  if (rec.until && rec.until > Date.now()) return true;
  if (rec.until) LOGIN_FAILS.delete(key);
  return false;
}
function loginFailed(key) {
  if (LOGIN_FAILS.size > 5000) LOGIN_FAILS.clear();
  const rec = LOGIN_FAILS.get(key) || { count: 0, until: 0 };
  rec.count += 1;
  if (rec.count >= 8) { rec.until = Date.now() + 10 * 60 * 1000; rec.count = 0; }
  LOGIN_FAILS.set(key, rec);
}
/* Passwords are stored as PBKDF2-SHA256 hashes. Old plain-text rows are
   upgraded automatically the next time that user signs in. */
const WEB_CRYPTO = globalThis.crypto;
function safeEqual(a, b) {
  const x = String(a), y = String(b);
  if (x.length !== y.length) return false;
  let out = 0;
  for (let i = 0; i < x.length; i++) out |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return out === 0;
}
async function hashPassword(password, salt) {
  const enc = new TextEncoder();
  const key = await WEB_CRYPTO.subtle.importKey("raw", enc.encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  const bits = await WEB_CRYPTO.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function makePasswordHash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `pbkdf2$${salt}$${await hashPassword(password, salt)}`;
}
async function verifyPassword(row, password) {
  const stored = String((row && row.password) || "");
  if (stored.startsWith("pbkdf2$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    return safeEqual(await hashPassword(password, parts[1]), parts[2]);
  }
  return safeEqual(stored, String(password || ""));
}
function auth(req) {
  const h = req.headers.authorization || "";
  const token = h.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const hit = sessions.get(token);
  if (hit) return hit;
  const row = DB().prepare("SELECT user_id, username, role, full_name FROM app_sessions WHERE token=?").get(token);
  if (!row) return null;
  const user = { id: row.user_id, username: row.username, role: row.role, full_name: row.full_name };
  sessions.set(token, user);
  return user;
}
function json(res, code, data) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => { raw += c; if (raw.length > 2e6) reject(new Error("too large")); });
    req.on("end", () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}
function setting(k) { return DB().prepare("SELECT value FROM meta WHERE key=?").get(k)?.value; }
function setSetting(k, v) { DB().prepare("INSERT INTO meta (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(k, String(v)); }
function nextSeq(table, col, prefix) {
  const safe = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp("^" + safe + "(\\d+)$");
  const rows = DB().prepare(`SELECT ${col} v FROM ${table} WHERE ${col} LIKE ?`).all(prefix + "%");
  let max = 0;
  for (const r of rows) {
    const m = String(r.v || "").match(re);
    if (m && Number(m[1]) > max) max = Number(m[1]);
  }
  return max + 1;
}
function nextNo(table, prefix, col) {
  return prefix + String(nextSeq(table, col, prefix)).padStart(4, "0");
}
function nextMrn() {
  return "AMC-" + String(nextSeq("patients", "mrn", "AMC-")).padStart(4, "0");
}
function requirePerm(resource, act) {
  return (user) => can(user, resource, act);
}

/* ================= LEDGER ================= */
function ledgerRows(from, to) {
  const opening = Number(setting("opening_balance") || 0);
  const all = DB().prepare("SELECT * FROM ledger ORDER BY entry_date, id").all();
  let bal = opening, closing = opening;
  const out = [];
  for (const e of all) {
    bal += e.received - e.paid;
    if (!to || e.entry_date <= to) closing = bal;
    if ((!from || e.entry_date >= from) && (!to || e.entry_date <= to)) out.push({ ...e, balance: bal });
  }
  return { opening, entries: out, closing };
}

/* ================= API ROUTER ================= */
/* ================= REQUEST HANDLER =================
   Shared by the local Node server and the Cloudflare Worker. */
async function handle(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  const q = url.searchParams;

  if (p.startsWith("/api/")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") return res.writeHead(204).end();

    try {
      if (p === "/api/health") return json(res, 200, { ok: true, service: "asalan-hms", time: localDateTime() });
      if (p === "/api/login" && req.method === "POST") {
        const { username, password } = await readBody(req);
        const ip = String(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || "local");
        const rlKey = ip + "|" + String(username || "").toLowerCase();
        if (loginBlocked(rlKey)) return json(res, 429, { error: "Too many failed logins. Please try again in 10 minutes." });
        const row = DB().prepare("SELECT * FROM users WHERE username=?").get(String(username || ""));
        const ok = row ? await verifyPassword(row, password) : false;
        if (!ok) { loginFailed(rlKey); return json(res, 401, { error: "Invalid username or password" }); }
        const user = row;
        LOGIN_FAILS.delete(rlKey);
        if (!String(row.password || "").startsWith("pbkdf2$")) {
          try { DB().prepare("UPDATE users SET password=? WHERE id=?").run(await makePasswordHash(password), row.id); } catch (_) {}
        }
        const token = crypto.randomBytes(24).toString("hex");
        sessions.set(token, { id: user.id, username: user.username, role: user.role, full_name: user.full_name });
        DB().prepare("INSERT OR REPLACE INTO app_sessions (token,user_id,username,role,full_name,last_seen) VALUES (?,?,?,?,?,?)")
          .run(token, user.id, user.username, user.role, user.full_name, localDateTime());
        DB().prepare("DELETE FROM app_sessions WHERE created_at < datetime('now','localtime','-30 days')").run();
        audit(user.id, user.username, "LOGIN", "");
        return json(res, 200, { token, user: { username: user.username, role: user.role, full_name: user.full_name } });
      }

      /* Public: verify a printed receipt by scanning its QR code.
         Returns only the invoice number, amount, date and status. */
      if (p === "/api/verify" && req.method === "GET") {
        const invoiceNo = String(q.get("inv") || "").trim();
        const token = String(q.get("t") || "").trim();
        if (!invoiceNo || !token) return json(res, 400, { error: "Missing receipt code" });
        const inv = DB().prepare("SELECT invoice_no, created_at, total, status FROM invoices WHERE invoice_no=?").get(invoiceNo);
        if (!inv) return json(res, 404, { error: "Receipt not found" });
        const expected = await receiptToken(inv);
        if (!safeEqual(token, expected)) return json(res, 404, { error: "Receipt not found" });
        return json(res, 200, {
          ok: true,
          invoice_no: inv.invoice_no,
          date: String(inv.created_at || "").slice(0, 16),
          total: Number(inv.total || 0),
          status: inv.status,
          hospital: setting("hospital_name") || HOSPITAL,
          address: setting("hospital_address") || HOSPITAL_ADDRESS,
          phone: setting("hospital_phone") || "",
        });
      }

      const user = auth(req);
      if (!user) return json(res, 401, { error: "Unauthorized" });
      const deny = (m) => json(res, 403, { error: m || "Not allowed for your role" });

      if (p === "/api/me") return json(res, 200, { user, perms: PERMS[user.role] });

      /* Admin-only: write a full database snapshot to Cloudflare KV. */
      if (p === "/api/backup/run" && req.method === "POST") {
        if (user.role !== "Admin") return deny("Only an Admin can run a backup");
        const snap = dumpDatabase();
        const kv = globalThis.__HMS_VARS__ && globalThis.__HMS_VARS__.HMS_BACKUPS;
        const key = "daily/" + now() + ".json";
        if (kv) await kv.put(key, JSON.stringify(snap));
        const rows = Object.values(snap.tables).reduce((n, r) => n + r.length, 0);
        return json(res, 200, { ok: true, key, tables: Object.keys(snap.tables).length, rows, stored: !!kv });
      }

      /* Admin-only: where the data lives + latest backups. */
      if (p === "/api/backup/status" && req.method === "GET") {
        if (user.role !== "Admin") return deny("Only an Admin can view backups");
        const kv = globalThis.__HMS_VARS__ && globalThis.__HMS_VARS__.HMS_BACKUPS;
        let backups = [];
        if (kv) {
          const list = await kv.list({ prefix: "daily/" });
          backups = list.keys.map((k) => k.name).sort().reverse().slice(0, 20);
        }
        const tables = {};
        for (const r of DB().prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
          tables[r.name] = DB().prepare(`SELECT COUNT(*) c FROM "${r.name}"`).get().c;
        }
        const rows = Object.values(tables).reduce((a, b) => a + b, 0);
        return json(res, 200, { engine: kv ? "Cloudflare Durable Object private SQLite (not D1)" : "Local SQLite file", object: "HMSDatabase / main", tables, rows, backups });
      }

      /* Admin-only: wipe all operational data, keep logins and settings. */
      if (p === "/api/admin/reset" && req.method === "POST") {
        if (user.role !== "Admin") return deny("Only an Admin can delete all data");
        const b = await readBody(req);
        if (String(b.confirm || "") !== "DELETE") return json(res, 400, { error: 'Type DELETE to confirm' });
        const tables = ["invoice_items", "invoices", "appointments", "medical_records", "admissions",
          "patients", "doctors", "staff", "pharmacy_items", "expenses", "payroll", "ledger", "documents", "audit_log"];
        const deleted = {};
        for (const t of tables) {
          try { deleted[t] = DB().prepare(`DELETE FROM "${t}"`).run().changes; } catch (_) { deleted[t] = 0; }
        }
        try {
          DB().exec("DELETE FROM sqlite_sequence WHERE name IN ('" + tables.join("','") + "')");
        } catch (_) {}
        audit(user.id, user.username, "RESET", "Deleted all operational data");
        return json(res, 200, { ok: true, deleted, total: Object.values(deleted).reduce((a, n) => a + Number(n || 0), 0) });
      }

      if (p === "/api/dashboard" && req.method === "GET") {
        const today = now();
        const localToday = localDateTime().slice(0, 10);
        const cm = monthOf();
        const g = (s, ...a) => DB().prepare(s).get(...a);
        const t = ledgerRows(today, today);
        const cmL = ledgerRows(cm + "-01", cm + "-31");
        return json(res, 200, {
          patients: g("SELECT COUNT(*) n FROM patients").n,
          doctors: g("SELECT COUNT(*) n FROM doctors").n,
          todayAppointments: g("SELECT COUNT(*) n FROM appointments WHERE date=?", today).n,
          pendingAppointments: g("SELECT COUNT(*) n FROM appointments WHERE status='Pending'").n,
          admittedNow: g("SELECT COUNT(*) n FROM admissions WHERE status='Admitted'").n,
          admittedToday: g("SELECT COUNT(*) n FROM admissions WHERE substr(admission_at,1,10)=?", localToday).n,
          dischargedToday: g("SELECT COUNT(*) n FROM admissions WHERE status='Discharged' AND substr(discharge_at,1,10)=?", localToday).n,
          admitted: DB().prepare(ADMISSION_SELECT + " WHERE a.status='Admitted' ORDER BY a.admission_at ASC LIMIT 8").all().map(r => ({ ...r, ...stayInfo(r) })),
          lowStock: g("SELECT COUNT(*) n FROM pharmacy_items WHERE stock_quantity<=reorder_level").n,
          expiringSoon: g("SELECT COUNT(*) n FROM pharmacy_items WHERE expiry_date<=date('now','+90 day')").n,
          unpaidInvoices: g("SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM invoices WHERE status='Unpaid'").n,
          unpaidAmount: g("SELECT COALESCE(SUM(total),0) s FROM invoices WHERE status='Unpaid'").s,
          todayReceived: t.entries.reduce((s, e) => s + e.received, 0),
          todayPaid: t.entries.reduce((s, e) => s + e.paid, 0),
          cashBalance: t.closing,
          monthIncome: cmL.entries.reduce((s, e) => s + e.received, 0),
          monthExpense: cmL.entries.reduce((s, e) => s + e.paid, 0),
          recent: DB().prepare(`SELECT a.id,a.date,a.time,a.token,a.status,p.full_name patient_name,d.full_name doctor_name
            FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id
            ORDER BY a.date DESC, a.id DESC LIMIT 8`).all(),
          recentLedger: t.entries.slice(-6).reverse(),
        });
      }

      if (p === "/api/quick-visit" && req.method === "POST") {
        if (!can(user, "appointments", "w") || !can(user, "patients", "w")) return deny();
        const b = await readBody(req);
        if (!b.doctor_id) return json(res, 400, { error: "Doctor is required" });
        const visitDate = String(b.date || now()).slice(0, 10);
        const visitTime = b.time || localDateTime().slice(11, 16);
        const doctor = DB().prepare("SELECT * FROM doctors WHERE id=?").get(Number(b.doctor_id));
        if (!doctor) return json(res, 400, { error: "Doctor not found" });
        let patientId = Number(b.patient_id || 0);
        DB().exec("BEGIN");
        try {
          if (!patientId) {
            if (!String(b.full_name || "").trim()) throw new Error("Patient name is required");
            const cnic = b.cnic && String(b.cnic).trim() ? requireCnic(b.cnic, "Patient") : null;
            const nextMrnValue = nextMrn();
            const patient = DB().prepare(`INSERT INTO patients
              (mrn,full_name,age,gender,contact,cnic,registration_date,account_status)
              VALUES (?,?,?,?,?,?,?,?)`).run(
                nextMrnValue, String(b.full_name).trim(),
                b.age ? Number(b.age) : null, b.gender || null, b.contact || null, cnic, now(), "Active");
            patientId = Number(patient.lastInsertRowid);
          } else if (!DB().prepare("SELECT id FROM patients WHERE id=?").get(patientId)) {
            throw new Error("Patient not found");
          }
          const token = DB().prepare("SELECT COALESCE(MAX(token),0)+1 token FROM appointments WHERE date=?").get(visitDate).token;
          const appointment = DB().prepare(`INSERT INTO appointments
            (patient_id,doctor_id,date,time,token,reason,opd_fee,status,created_by)
            VALUES (?,?,?,?,?,?,?,?,?)`).run(
              patientId, doctor.id, visitDate, visitTime, token, b.reason || null,
              doctor.opd_fee || 0, "Pending", user.username);
          DB().exec("COMMIT");
          audit(user.id, user.username, "QUICK_VISIT", `Created visit for patient#${patientId}`);
          return json(res, 201, { patient_id: patientId, appointment_id: Number(appointment.lastInsertRowid), token });
        } catch (err) {
          DB().exec("ROLLBACK");
          return json(res, 400, { error: err.message });
        }
      }

      /* ---------- generic CRUD ---------- */
      const CRUD = {
        patients: {
          resource: "patients", seq: "AMC", table: "patients",
          cols: ["full_name", "age", "gender", "dob", "contact", "cnic", "emergency_contact", "blood_group", "medical_history", "account_status",
                 "relation_type", "relation_name", "address"],
          required: ["full_name"],
          beforeInsert(b) {
            return { mrn: nextMrn(), registration_date: now(), ...b, cnic: b.cnic && String(b.cnic).trim() ? requireCnic(b.cnic, "Patient") : null };
          },
          list: `SELECT * FROM patients ORDER BY id DESC`,
        },
        doctors: {
          resource: "doctors", table: "doctors",
          cols: ["full_name", "specialization", "license_no", "cnic", "employment_type", "base_monthly_salary", "commission_percentage", "opd_fee", "consultation_hours"],
          required: ["full_name", "employment_type", "cnic"],
          beforeInsert(b) {
            return { ...validateDoctor(b), cnic: requireCnic(b.cnic, "Doctor") };
          },
          list: `SELECT * FROM doctors ORDER BY id`,
        },
        staff: {
          resource: "payroll", table: "staff",
          cols: ["full_name", "designation", "cnic", "basic_salary", "joining_date"], required: ["full_name", "cnic"],
          beforeInsert(b) {
            return { ...b, cnic: requireCnic(b.cnic, "Staff member") };
          },
          list: `SELECT * FROM staff ORDER BY id`,
        },
        appointments: {
          resource: "appointments", table: "appointments",
          cols: ["patient_id", "doctor_id", "date", "time", "reason", "opd_fee", "status"],
          required: ["patient_id", "doctor_id"],
          beforeInsert(b) {
            if (!b.date) b.date = now();
            if (!b.time) b.time = localDateTime().slice(11, 16);
            const token = DB().prepare("SELECT COUNT(*) c FROM appointments WHERE date=?").get(b.date).c + 1;
            if (b.opd_fee == null) {
              const df = DB().prepare("SELECT opd_fee FROM doctors WHERE id=?").get(b.doctor_id);
              b.opd_fee = df ? df.opd_fee : 0;
            }
            return { token, created_by: user.username, ...b };
          },
          list: `SELECT a.*, p.full_name patient_name, p.mrn, d.full_name doctor_name, d.employment_type doctor_type
                 ,i.id invoice_id, i.invoice_no, i.status invoice_status
                 FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id
                 LEFT JOIN invoices i ON i.appointment_id=a.id
                 ORDER BY a.date DESC, a.id DESC`,
          afterWrite(a) {
            if (a.status === "Completed") {
              const invoice = createVisitInvoice(a.id, user.id);
              audit(user.id, user.username, "VISIT_COMPLETE", `Completed appointment#${a.id}; invoice ${invoice.invoice_no} is Unpaid`);
            }
          },
        },
        records: {
          resource: "records", table: "medical_records",
          cols: ["patient_id", "appointment_id", "doctor_id", "diagnosis", "prescription", "lab_reports", "treatment_notes"],
          required: ["patient_id", "diagnosis"],
          afterWrite(a) { audit(user.id, user.username, "EHR", `${a.method} medical record for patient#${a.patient_id}`); },
          list: `SELECT m.*, p.full_name patient_name, p.mrn, d.full_name doctor_name
                 FROM medical_records m JOIN patients p ON p.id=m.patient_id LEFT JOIN doctors d ON d.id=m.doctor_id
                 ORDER BY m.id DESC`,
        },
        pharmacy: {
          resource: "pharmacy", table: "pharmacy_items",
          cols: ["batch_number", "medicine_name", "category", "generic_name", "stock_quantity", "reorder_level", "purchase_price", "retail_sale_price", "manufacture_date", "expiry_date"],
          required: ["medicine_name"],
          list: `SELECT * FROM pharmacy_items ORDER BY medicine_name`,
        },
        expenses: {
          resource: "expenses", table: "expenses",
          cols: ["expense_date", "category", "head_id", "amount", "receipt_ref", "payment_mode", "notes"],
          required: ["expense_date", "amount"],
          beforeInsert(b) {
            const hid = b.head_id ? Number(b.head_id) : 0;
            if (hid) {
              const h = DB().prepare("SELECT name FROM expense_heads WHERE id=?").get(hid);
              if (!h) throw new Error("Expense head not found");
              b.category = h.name;
            }
            if (!String(b.category || "").trim()) throw new Error("Choose an expense head");
            return { approved_by: user.id, ...b };
          },
          afterInsert(row, b) { L(b.expense_date, String(b.category).toUpperCase() + (b.notes ? " - " + b.notes : ""), 0, Number(b.amount), "expense", row.id, b.receipt_ref); audit(user.id, user.username, "EXPENSE", `Added ${b.category} ${b.amount}`); },
          list: `SELECT e.*, u.username approved_name FROM expenses e LEFT JOIN users u ON u.id=e.approved_by ORDER BY e.id DESC`,
        },
        ledger: {
          resource: "ledger", table: "ledger",
          cols: ["entry_date", "particulars", "received", "paid", "notes"],
          required: ["entry_date", "particulars"],
          beforeInsert(b) { return { ref_type: "manual", ...b }; },
          afterInsert() { audit(user.id, user.username, "LEDGER", "Manual cash book entry"); },
          list: null,
        },
      };

      let m = p.match(/^\/api\/(patients|doctors|staff|appointments|records|pharmacy|expenses|ledger)(?:\/(\d+))?$/);
      if (m) {
        const [, key, idStr] = m;
        const cfg = CRUD[key];
        if (!can(user, cfg.resource, "r")) return deny();
        if (req.method === "GET" && !idStr) {
          if (key === "ledger") {
            const from = q.get("from") || (monthOf() + "-01");
            const to = q.get("to") || now();
            return json(res, 200, ledgerRows(from, to));
          }
          return json(res, 200, DB().prepare(cfg.list).all());
        }
        if (req.method === "GET") return json(res, 200, DB().prepare(`SELECT * FROM ${cfg.table} WHERE id=?`).get(Number(idStr)));
        if (req.method === "POST") {
          if (!can(user, cfg.resource, "w")) return deny();
          let b = await readBody(req);
          for (const r of cfg.required || []) if (b[r] === undefined || b[r] === "") return json(res, 400, { error: "Missing field: " + r });
          try {
            if (cfg.beforeInsert) b = cfg.beforeInsert(b);
          } catch (e) { return json(res, 400, { error: e.message }); }
          const allowed = TABLE_COLS[cfg.table] || cfg.cols;
          const cols = Object.keys(b).filter((c) => allowed.includes(c));
          if (!cols.length) return json(res, 400, { error: "No valid fields" });
          const info = DB().prepare(`INSERT INTO ${cfg.table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`).run(...cols.map((c) => b[c]));
          const row = { id: Number(info.lastInsertRowid), ...b };
          if (cfg.afterInsert) cfg.afterInsert(row, b);
          return json(res, 201, row);
        }
        if (req.method === "PUT" && idStr) {
          if (!can(user, cfg.resource, "w")) return deny();
          let b = await readBody(req);
          try {
            if (key === "doctors") {
              const existing = DB().prepare("SELECT * FROM doctors WHERE id=?").get(Number(idStr));
              if (!existing) return json(res, 404, { error: "Doctor not found" });
              b = validateDoctor({ ...existing, ...b });
              if (b.cnic !== undefined) b.cnic = requireCnic(b.cnic, "Doctor");
            }
            if (key === "patients" && b.cnic !== undefined) {
              b.cnic = b.cnic && String(b.cnic).trim() ? requireCnic(b.cnic, "Patient") : null;
            }
            if (key === "staff" && b.cnic !== undefined) {
              b.cnic = requireCnic(b.cnic, "Staff member");
            }
          } catch (e) { return json(res, 400, { error: e.message }); }
          const cols = cfg.cols.filter((c) => b[c] !== undefined);
          if (!cols.length) return json(res, 400, { error: "Nothing to update" });
          DB().prepare(`UPDATE ${cfg.table} SET ${cols.map((c) => c + "=?").join(",")} WHERE id=?`).run(...cols.map((c) => b[c]), Number(idStr));
          if (cfg.afterWrite) cfg.afterWrite({ ...b, id: Number(idStr), method: "UPDATE" });
          const result = { ok: true };
          if (key === "appointments" && b.status === "Completed") {
            result.invoice = createVisitInvoice(Number(idStr), user.id);
          }
          return json(res, 200, result);
        }
        if (req.method === "DELETE" && idStr) {
          if (!can(user, cfg.resource, "w")) return deny();
          const id = Number(idStr);
          if (key === "patients") {
            // cascade: invoices + their ledger entries, appointments, records, admissions
            const invs = DB().prepare("SELECT id FROM invoices WHERE patient_id=?").all(id).map(r => r.id);
            for (const iv of invs) {
              DB().prepare("DELETE FROM invoice_items WHERE invoice_id=?").run(iv);
              DB().prepare("DELETE FROM ledger WHERE ref_type IN ('invoice','void') AND ref_id=?").run(iv);
            }
            DB().prepare("DELETE FROM invoices WHERE patient_id=?").run(id);
            DB().prepare("DELETE FROM appointments WHERE patient_id=?").run(id);
            DB().prepare("DELETE FROM medical_records WHERE patient_id=?").run(id);
            DB().prepare("DELETE FROM admissions WHERE patient_id=?").run(id);
          } else if (key === "doctors") {
            const ap = DB().prepare("SELECT COUNT(*) c FROM appointments WHERE doctor_id=?").get(id).c;
            const mr = DB().prepare("SELECT COUNT(*) c FROM medical_records WHERE doctor_id=?").get(id).c;
            if (ap || mr) return json(res, 400, { error: `Cannot delete: this doctor still has ${ap} appointment(s) and ${mr} medical record(s). Delete those first.` });
            DB().prepare("UPDATE invoice_items SET doctor_id=NULL WHERE doctor_id=?").run(id);
            DB().prepare("UPDATE admissions SET doctor_id=NULL WHERE doctor_id=?").run(id);
            DB().prepare("DELETE FROM payroll WHERE employee_type='Doctor' AND employee_id=?").run(id);
            DB().prepare("DELETE FROM ledger WHERE ref_type='payroll' AND notes LIKE ?").run(`Doctor#${id} %`);
          } else if (key === "staff") {
            DB().prepare("UPDATE invoice_items SET staff_id=NULL WHERE staff_id=?").run(id);
            DB().prepare("DELETE FROM payroll WHERE employee_type='Staff' AND employee_id=?").run(id);
            DB().prepare("DELETE FROM ledger WHERE ref_type='payroll' AND notes LIKE ?").run(`Staff#${id} %`);
          } else if (key === "appointments") {
            DB().prepare("UPDATE invoices SET appointment_id=NULL WHERE appointment_id=?").run(id);
            DB().prepare("UPDATE medical_records SET appointment_id=NULL WHERE appointment_id=?").run(id);
            DB().prepare("UPDATE admissions SET appointment_id=NULL WHERE appointment_id=?").run(id);
          } else if (key === "pharmacy") {
            DB().prepare("UPDATE invoice_items SET stock_item_id=NULL WHERE stock_item_id=?").run(id);
          } else if (key === "expenses") {
            DB().prepare("DELETE FROM ledger WHERE ref_type='expense' AND ref_id=?").run(id);
          } else if (key === "records") {
            audit(user.id, user.username, "EHR-DELETE", `Deleted medical record for patient#${DB().prepare("SELECT patient_id FROM medical_records WHERE id=?").get(id)?.patient_id}`);
          }
          DB().prepare(`DELETE FROM ${cfg.table} WHERE id=?`).run(id);
          audit(user.id, user.username, "DELETE", `${key}#${id}`);
          return json(res, 200, { ok: true });
        }
      }

      /* ---------- services & prices (configurable quick-service catalogue) ---------- */
      if (p === "/api/services" && req.method === "GET") {
        if (!can(user, "billing", "r")) return deny();
        return json(res, 200, DB().prepare("SELECT * FROM services WHERE active=1 ORDER BY name").all());
      }
      if (p === "/api/services" && req.method === "POST") {
        if (user.role !== "Admin") return deny("Only an Admin can change services");
        const b = await readBody(req);
        const name = String(b.name || "").trim();
        const price = Number(b.price);
        if (!name) return json(res, 400, { error: "Service name is required" });
        if (!Number.isFinite(price) || price < 0) return json(res, 400, { error: "Enter a valid price" });
        try {
          const r = DB().prepare("INSERT INTO services (name,price,category) VALUES (?,?,?)")
            .run(name, price, String(b.category || "").trim());
          audit(user.id, user.username, "SERVICE", `Added ${name} Rs ${price}`);
          return json(res, 201, { id: Number(r.lastInsertRowid), name, price, category: b.category || "" });
        } catch (e) {
          const msg = String((e && e.message) || "");
          return json(res, 400, { error: /unique/i.test(msg) ? "This service already exists" : "Could not add the service" });
        }
      }
      m = p.match(/^\/api\/services\/(\d+)$/);
      if (m && (req.method === "PUT" || req.method === "DELETE")) {
        if (user.role !== "Admin") return deny("Only an Admin can change services");
        const id = Number(m[1]);
        const svc = DB().prepare("SELECT * FROM services WHERE id=?").get(id);
        if (!svc) return json(res, 404, { error: "Service not found" });
        if (req.method === "DELETE") {
          DB().prepare("DELETE FROM services WHERE id=?").run(id);
          audit(user.id, user.username, "SERVICE", `Deleted ${svc.name}`);
          return json(res, 200, { ok: true });
        }
        const b = await readBody(req);
        const name = b.name === undefined ? svc.name : String(b.name || "").trim();
        const price = b.price === undefined ? svc.price : Number(b.price);
        if (!name) return json(res, 400, { error: "Service name is required" });
        if (!Number.isFinite(price) || price < 0) return json(res, 400, { error: "Enter a valid price" });
        try {
          DB().prepare("UPDATE services SET name=?, price=? WHERE id=?").run(name, price, id);
        } catch (_) {
          return json(res, 400, { error: "Another service already uses this name" });
        }
        audit(user.id, user.username, "SERVICE", `Updated ${name} Rs ${price}`);
        return json(res, 200, { ok: true });
      }

      /* ---------- expense heads (rent, utility, maintenance ...) ---------- */
      if (p === "/api/expense-heads" && req.method === "GET") {
        if (!can(user, "expenses", "r")) return deny();
        const rows = DB().prepare(`SELECT h.*,
            (SELECT COUNT(*) FROM expenses e
              WHERE e.head_id=h.id OR (e.head_id IS NULL AND e.category=h.name)) used
          FROM expense_heads h ORDER BY h.name`).all();
        return json(res, 200, rows);
      }
      if (p === "/api/expense-heads" && req.method === "POST") {
        if (user.role !== "Admin") return deny("Only an Admin can change expense heads");
        const b = await readBody(req);
        const name = String(b.name || "").trim();
        if (!name) return json(res, 400, { error: "Head name is required" });
        try {
          const r = DB().prepare("INSERT INTO expense_heads (name,note) VALUES (?,?)")
            .run(name, String(b.note || "").trim());
          audit(user.id, user.username, "EXPENSE-HEAD", `Added ${name}`);
          return json(res, 201, { id: Number(r.lastInsertRowid), name, note: b.note || "", used: 0 });
        } catch (e) {
          const msg = String((e && e.message) || "");
          return json(res, 400, { error: /unique/i.test(msg) ? "This expense head already exists" : "Could not add the head" });
        }
      }
      m = p.match(/^\/api\/expense-heads\/(\d+)$/);
      if (m && (req.method === "PUT" || req.method === "DELETE")) {
        if (user.role !== "Admin") return deny("Only an Admin can change expense heads");
        const id = Number(m[1]);
        const head = DB().prepare("SELECT * FROM expense_heads WHERE id=?").get(id);
        if (!head) return json(res, 404, { error: "Expense head not found" });
        if (req.method === "DELETE") {
          const used = DB().prepare("SELECT COUNT(*) c FROM expenses WHERE head_id=? OR (head_id IS NULL AND category=?)").get(id, head.name).c;
          if (used) return json(res, 400, { error: `${used} expense(s) use this head. Rename it instead, or delete those expenses first.` });
          DB().prepare("DELETE FROM expense_heads WHERE id=?").run(id);
          audit(user.id, user.username, "EXPENSE-HEAD", `Deleted ${head.name}`);
          return json(res, 200, { ok: true });
        }
        const b = await readBody(req);
        const name = b.name === undefined ? head.name : String(b.name || "").trim();
        if (!name) return json(res, 400, { error: "Head name is required" });
        try {
          DB().prepare("UPDATE expense_heads SET name=?, note=? WHERE id=?")
            .run(name, b.note === undefined ? head.note : String(b.note || ""), id);
          DB().prepare("UPDATE expenses SET category=? WHERE head_id=? OR (head_id IS NULL AND category=?)")
            .run(name, id, head.name);
        } catch (_) {
          return json(res, 400, { error: "Another expense head already uses this name" });
        }
        audit(user.id, user.username, "EXPENSE-HEAD", `Renamed ${head.name} to ${name}`);
        return json(res, 200, { ok: true });
      }

      /* ---------- admissions (patient entry / exit, in-patient stays) ---------- */
      if (p === "/api/admissions" && req.method === "GET") {
        if (!can(user, "admissions", "r")) return deny();
        const status = q.get("status") || "";
        const pid = Number(q.get("patient_id") || 0);
        const search = String(q.get("q") || "").trim().toLowerCase();
        let sql = ADMISSION_SELECT + " WHERE 1=1";
        const args = [];
        if (status === "Admitted" || status === "Discharged") { sql += " AND a.status=?"; args.push(status); }
        if (pid) { sql += " AND a.patient_id=?"; args.push(pid); }
        sql += " ORDER BY CASE WHEN a.status='Admitted' THEN 0 ELSE 1 END, a.admission_at DESC, a.id DESC";
        let rows = DB().prepare(sql).all(...args).map((r) => ({ ...r, ...stayInfo(r) }));
        if (search) {
          rows = rows.filter((r) => [r.patient_name, r.mrn, r.patient_contact, r.ward, r.bed, r.reason]
            .join(" ").toLowerCase().includes(search));
        }
        return json(res, 200, rows);
      }
      m = p.match(/^\/api\/admissions\/(\d+)$/);
      if (m && req.method === "GET") {
        if (!can(user, "admissions", "r")) return deny();
        const row = getAdmission(m[1]);
        if (!row) return json(res, 404, { error: "Admission not found" });
        return json(res, 200, row);
      }
      if (p === "/api/admissions" && req.method === "POST") {
        if (!can(user, "admissions", "w")) return deny();
        const b = await readBody(req);
        const pid = Number(b.patient_id || 0);
        if (!pid) return json(res, 400, { error: "Choose a patient" });
        const patient = DB().prepare("SELECT * FROM patients WHERE id=?").get(pid);
        if (!patient) return json(res, 400, { error: "Patient not found" });
        const active = DB().prepare("SELECT * FROM admissions WHERE patient_id=? AND status='Admitted' ORDER BY id DESC").get(pid);
        if (active) return json(res, 400, { error: `${patient.full_name} is already admitted since ${active.admission_at}. Discharge that stay first.` });
        const admissionAt = String(b.admission_at || localDateTime()).replace("T", " ").slice(0, 16);
        if (!parseLocalDateTime(admissionAt)) return json(res, 400, { error: "Entry date and time are required" });
        const apptId = b.appointment_id ? Number(b.appointment_id) : null;
        let appt = null;
        if (apptId) {
          appt = DB().prepare("SELECT * FROM appointments WHERE id=?").get(apptId);
          if (!appt || Number(appt.patient_id) !== pid) return json(res, 400, { error: "Visit does not belong to this patient" });
        }
        const expRaw = b.expected_days === "" || b.expected_days == null ? null : Number(b.expected_days);
        const expected = expRaw == null || !Number.isFinite(expRaw) ? null : Math.max(0, Math.round(expRaw));
        const rateRaw = b.daily_rate === "" || b.daily_rate == null ? 0 : Number(b.daily_rate);
        const dailyRate = Number.isFinite(rateRaw) && rateRaw > 0 ? rateRaw : 0;
        const info = DB().prepare(`INSERT INTO admissions
          (patient_id,appointment_id,doctor_id,ward,bed,reason,admission_at,expected_days,daily_rate,status,created_by)
          VALUES (?,?,?,?,?,?,?,?,?,'Admitted',?)`).run(
          pid, apptId,
          b.doctor_id ? Number(b.doctor_id) : (appt ? appt.doctor_id : null),
          String(b.ward || "").trim(),
          String(b.bed || "").trim(), String(b.reason || "").trim(), admissionAt, expected, dailyRate, user.id);
        audit(user.id, user.username, "ADMIT", `${patient.full_name} (${patient.mrn}) entry ${admissionAt}`);
        return json(res, 201, getAdmission(info.lastInsertRowid));
      }
      m = p.match(/^\/api\/admissions\/(\d+)\/discharge$/);
      if (m && req.method === "POST") {
        if (!can(user, "admissions", "w")) return deny();
        const a = DB().prepare("SELECT * FROM admissions WHERE id=?").get(Number(m[1]));
        if (!a) return json(res, 404, { error: "Admission not found" });
        if (a.status !== "Admitted") return json(res, 400, { error: "This patient is already discharged" });
        const b = await readBody(req);
        const dischargeAt = String(b.discharge_at || localDateTime()).replace("T", " ").slice(0, 16);
        if (!parseLocalDateTime(dischargeAt)) return json(res, 400, { error: "Exit date and time are required" });
        if (parseLocalDateTime(dischargeAt) < parseLocalDateTime(a.admission_at)) {
          return json(res, 400, { error: "Exit time cannot be before entry time" });
        }
        DB().prepare("UPDATE admissions SET discharge_at=?, discharge_notes=?, daily_rate=?, status='Discharged' WHERE id=?")
          .run(dischargeAt, String(b.discharge_notes || "").trim(),
            b.daily_rate === undefined ? a.daily_rate : (Number(b.daily_rate) > 0 ? Number(b.daily_rate) : 0), a.id);
        const pt = DB().prepare("SELECT full_name, mrn FROM patients WHERE id=?").get(a.patient_id);
        audit(user.id, user.username, "DISCHARGE", `${pt?.full_name || "patient"} (${pt?.mrn || ""}) exit ${dischargeAt}`);
        const rent = applyAdmissionRent(DB().prepare("SELECT * FROM admissions WHERE id=?").get(a.id));
        return json(res, 200, { ...getAdmission(a.id), rent });
      }
      m = p.match(/^\/api\/admissions\/(\d+)$/);
      if (m && req.method === "PUT") {
        if (!can(user, "admissions", "w")) return deny();
        const a = DB().prepare("SELECT * FROM admissions WHERE id=?").get(Number(m[1]));
        if (!a) return json(res, 404, { error: "Admission not found" });
        const b = await readBody(req);
        const admissionAt = b.admission_at != null
          ? String(b.admission_at).replace("T", " ").slice(0, 16) : a.admission_at;
        if (!parseLocalDateTime(admissionAt)) return json(res, 400, { error: "Entry date and time are required" });
        const dischargeAt = a.status === "Discharged" && b.discharge_at !== undefined
          ? (b.discharge_at ? String(b.discharge_at).replace("T", " ").slice(0, 16) : null)
          : a.discharge_at;
        if (dischargeAt && parseLocalDateTime(dischargeAt) < parseLocalDateTime(admissionAt)) {
          return json(res, 400, { error: "Exit time cannot be before entry time" });
        }
        const expRaw = b.expected_days === undefined ? a.expected_days
          : (b.expected_days === "" || b.expected_days == null ? null : Number(b.expected_days));
        const expected = expRaw == null || !Number.isFinite(Number(expRaw)) ? null : Math.max(0, Math.round(Number(expRaw)));
        const rateRaw = b.daily_rate === undefined ? a.daily_rate
          : (b.daily_rate === "" || b.daily_rate == null ? 0 : Number(b.daily_rate));
        const dailyRate = Number.isFinite(Number(rateRaw)) && Number(rateRaw) > 0 ? Number(rateRaw) : 0;
        let apptId = a.appointment_id;
        if (b.appointment_id !== undefined) {
          apptId = b.appointment_id ? Number(b.appointment_id) : null;
          if (apptId) {
            const ap = DB().prepare("SELECT id,patient_id FROM appointments WHERE id=?").get(apptId);
            if (!ap || Number(ap.patient_id) !== Number(a.patient_id)) return json(res, 400, { error: "Visit does not belong to this patient" });
          }
        }
        DB().prepare(`UPDATE admissions SET appointment_id=?, doctor_id=?, ward=?, bed=?, reason=?, admission_at=?,
          expected_days=?, daily_rate=?, discharge_at=?, discharge_notes=? WHERE id=?`).run(
          apptId,
          b.doctor_id === undefined ? a.doctor_id : (b.doctor_id ? Number(b.doctor_id) : null),
          b.ward === undefined ? a.ward : String(b.ward || "").trim(),
          b.bed === undefined ? a.bed : String(b.bed || "").trim(),
          b.reason === undefined ? a.reason : String(b.reason || "").trim(),
          admissionAt, expected, dailyRate, dischargeAt,
          b.discharge_notes === undefined ? a.discharge_notes : String(b.discharge_notes || "").trim(),
          a.id);
        audit(user.id, user.username, "ADMISSION-EDIT", `admission#${a.id}`);
        const rent = applyAdmissionRent(DB().prepare("SELECT * FROM admissions WHERE id=?").get(a.id));
        return json(res, 200, { ...getAdmission(a.id), rent });
      }
      m = p.match(/^\/api\/admissions\/(\d+)$/);
      if (m && req.method === "DELETE") {
        if (user.role !== "Admin") return deny("Only Admin can delete an admission record");
        const a = DB().prepare("SELECT * FROM admissions WHERE id=?").get(Number(m[1]));
        if (!a) return json(res, 404, { error: "Admission not found" });
        DB().prepare("DELETE FROM admissions WHERE id=?").run(a.id);
        audit(user.id, user.username, "ADMISSION-DELETE", `admission#${a.id} patient#${a.patient_id}`);
        return json(res, 200, { ok: true });
      }

      /* ---------- patient history ---------- */
      m = p.match(/^\/api\/patients\/(\d+)\/history$/);
      if (m && req.method === "GET") {
        const pid = Number(m[1]);
        return json(res, 200, {
          patient: DB().prepare("SELECT * FROM patients WHERE id=?").get(pid),
          records: DB().prepare(`SELECT m.*, d.full_name doctor_name FROM medical_records m LEFT JOIN doctors d ON d.id=m.doctor_id WHERE m.patient_id=? ORDER BY m.id DESC`).all(pid),
          appointments: DB().prepare(`SELECT a.*, d.full_name doctor_name FROM appointments a JOIN doctors d ON d.id=a.doctor_id WHERE a.patient_id=? ORDER BY a.date DESC, a.id DESC`).all(pid),
          invoices: DB().prepare("SELECT * FROM invoices WHERE patient_id=? ORDER BY id DESC").all(pid),
          admissions: DB().prepare(ADMISSION_SELECT + " WHERE a.patient_id=? ORDER BY a.admission_at DESC, a.id DESC").all(pid)
            .map((r) => ({ ...r, ...stayInfo(r) })),
        });
      }

      /* ---------- billing ---------- */
      if (p === "/api/billing/invoices" && req.method === "GET") {
        if (!can(user, "billing", "r")) return deny();
        const rows = DB().prepare(`SELECT i.*, pt.full_name patient_name, pt.mrn, u.username cashier
          FROM invoices i JOIN patients pt ON pt.id=i.patient_id LEFT JOIN users u ON u.id=i.cashier_id
          ORDER BY i.id DESC`).all();
        return json(res, 200, rows);
      }
      m = p.match(/^\/api\/billing\/invoice\/(\d+)$/);
      if (m && req.method === "GET") {
        if (!can(user, "billing", "r")) return deny();
        const inv = DB().prepare("SELECT i.*, pt.full_name patient_name, pt.mrn, pt.age, pt.gender, pt.contact, u.username cashier FROM invoices i JOIN patients pt ON pt.id=i.patient_id LEFT JOIN users u ON u.id=i.cashier_id WHERE i.id=?").get(Number(m[1]));
        if (!inv) return json(res, 404, { error: "Invoice not found" });
        const items = DB().prepare(`SELECT ii.*, d.full_name doctor_name, d.employment_type doctor_type, d.commission_percentage,
            s.full_name staff_name, s.designation staff_designation,
            ph.retail_sale_price, ph.purchase_price, ph.medicine_name
          FROM invoice_items ii LEFT JOIN doctors d ON d.id=ii.doctor_id
          LEFT JOIN staff s ON s.id=ii.staff_id
          LEFT JOIN pharmacy_items ph ON ph.id=ii.stock_item_id
          WHERE ii.invoice_id=?`).all(inv.id);
        inv.verify_token = await receiptToken(inv);
        inv.hospital = setting("hospital_name") || HOSPITAL;
        inv.hospital_address = setting("hospital_address") || HOSPITAL_ADDRESS;
        inv.hospital_phone = setting("hospital_phone") || "";
        return json(res, 200, { invoice: inv, items });
      }
      m = p.match(/^\/api\/billing\/invoice\/(\d+)$/);
      if (m && req.method === "DELETE") {
        if (user.role !== "Admin") return deny("Only Admin can delete invoices");
        const id = Number(m[1]);
        const inv = DB().prepare("SELECT * FROM invoices WHERE id=?").get(id);
        if (!inv) return json(res, 404, { error: "Invoice not found" });
        DB().prepare("DELETE FROM invoice_items WHERE invoice_id=?").run(id);
        DB().prepare("DELETE FROM ledger WHERE ref_type IN ('invoice','void') AND ref_id=?").run(id);
        DB().prepare("DELETE FROM invoices WHERE id=?").run(id);
        audit(user.id, user.username, "DELETE", `invoice ${inv.invoice_no} (${inv.status})`);
        return json(res, 200, { ok: true });
      }
      if (p === "/api/billing/invoices" && req.method === "POST") {
        if (!can(user, "billing", "w")) return deny();
        const b = await readBody(req);
        if (!b.patient_id) return json(res, 400, { error: "Patient is required" });
        if (!Array.isArray(b.items) || !b.items.length) return json(res, 400, { error: "At least one item required" });
        const subtotal = b.items.reduce((s, i) => s + Number(i.qty || 1) * Number(i.unit_price || 0), 0);
        const discount = Number(b.discount || 0), tax = Number(b.tax || 0);
        const total = subtotal - discount + tax;
        const no = nextNo("invoices", "INV-", "invoice_no");
        const info = DB().prepare("INSERT INTO invoices (invoice_no,patient_id,appointment_id,subtotal,discount,tax,total,payment_method,status,cashier_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
          .run(no, Number(b.patient_id), b.appointment_id ? Number(b.appointment_id) : null, subtotal, discount, tax, total, b.payment_method || "Cash", "Unpaid", user.id, localDateTime());
        const iid = Number(info.lastInsertRowid);
        const ins = DB().prepare("INSERT INTO invoice_items (invoice_id,item_type,description,qty,unit_price,cost_price,doctor_id,staff_id,stock_item_id) VALUES (?,?,?,?,?,?,?,?,?)");
        let saleProfit = 0;
        for (const i of b.items) {
          let cost = null;
          if (i.stock_item_id) {
            const ph = DB().prepare("SELECT purchase_price FROM pharmacy_items WHERE id=?").get(Number(i.stock_item_id));
            cost = ph ? Number(ph.purchase_price || 0) : null;
            if (cost !== null) saleProfit += Number(i.qty || 1) * (Number(i.unit_price || 0) - cost);
          }
          ins.run(iid, i.item_type || "Other", i.description || "", Number(i.qty || 1), Number(i.unit_price || 0), cost, i.doctor_id ? Number(i.doctor_id) : null, i.staff_id ? Number(i.staff_id) : null, i.stock_item_id ? Number(i.stock_item_id) : null);
        }
        audit(user.id, user.username, "INVOICE", `Created ${no} total ${total}`);
        return json(res, 201, { id: iid, invoice_no: no, total, profit: saleProfit });
      }
      m = p.match(/^\/api\/billing\/invoice\/(\d+)\/pay$/);
      if (m && req.method === "POST") {
        if (!can(user, "billing", "w")) return deny();
        const inv = DB().prepare("SELECT * FROM invoices WHERE id=?").get(Number(m[1]));
        if (!inv) return json(res, 404, { error: "Invoice not found" });
        if (inv.status !== "Unpaid") return json(res, 400, { error: "Invoice is not unpaid" });
        const b = await readBody(req);
        DB().prepare("UPDATE invoices SET status='Paid', paid_at=datetime('now'), payment_method=? WHERE id=?").run(b.payment_method || inv.payment_method, inv.id);
        // stock deduction for pharmacy items
        const items = DB().prepare("SELECT * FROM invoice_items WHERE invoice_id=?").all(inv.id);
        const parts = new Set();
        for (const i of items) {
          if (i.stock_item_id) DB().prepare("UPDATE pharmacy_items SET stock_quantity=MAX(0, stock_quantity-?) WHERE id=?").run(i.qty, i.stock_item_id);
          if (i.item_type === "Consultation") {
            const dn = DB().prepare("SELECT full_name FROM doctors WHERE id=?").get(i.doctor_id);
            parts.add("OPD (" + (dn ? dn.full_name : "Doctor") + ")");
          } else parts.add(i.item_type === "Pharmacy" ? "MEDICINES" : i.item_type.toUpperCase());
        }
        const t = now();
        L(t, `${inv.invoice_no} - ${[...parts].join(" / ")}`, inv.total, 0, "invoice", inv.id, "Paid by " + (b.payment_method || inv.payment_method));
        audit(user.id, user.username, "PAYMENT", `Paid ${inv.invoice_no} ${inv.total}`);
        return json(res, 200, { ok: true });
      }
      m = p.match(/^\/api\/billing\/invoice\/(\d+)\/void$/);
      if (m && req.method === "POST") {
        if (user.role !== "Admin") return deny("Only Admin can void invoices");
        const inv = DB().prepare("SELECT * FROM invoices WHERE id=?").get(Number(m[1]));
        if (!inv) return json(res, 404, { error: "Invoice not found" });
        const b = await readBody(req);
        DB().prepare("UPDATE invoices SET status='Void', void_reason=? WHERE id=?").run(b.reason || "", inv.id);
        if (inv.status === "Paid") L(now(), `VOID ${inv.invoice_no}`, -inv.total, 0, "void", inv.id, b.reason || "");
        audit(user.id, user.username, "VOID", `Voided ${inv.invoice_no} reason: ${b.reason || "-"}`);
        return json(res, 200, { ok: true });
      }

      /* ---------- staff directory (names only, no salary) ---------- */
      if (p === "/api/staff-list" && req.method === "GET") {
        if (!can(user, "billing", "r") && !can(user, "documents", "r")) return deny();
        return json(res, 200, DB().prepare("SELECT id, full_name, designation FROM staff ORDER BY full_name").all());
      }
      /* quick-add a nurse/staff member while billing (no salary — Admin sets that on the Staff page) */
      if (p === "/api/staff-quick" && req.method === "POST") {
        if (!can(user, "billing", "w")) return deny();
        const b = await readBody(req);
        const name = String(b.full_name || "").trim();
        if (!name) return json(res, 400, { error: "Staff name is required" });
        const cnic = requireCnic(b.cnic, "Staff member");
        const info = DB().prepare("INSERT INTO staff (full_name,designation,cnic,basic_salary,joining_date) VALUES (?,?,?,?,?)")
          .run(name, String(b.designation || "").trim(), cnic, 0, b.joining_date || now());
        audit(user.id, user.username, "CREATE", `staff#${info.lastInsertRowid} ${name} (quick add)`);
        return json(res, 201, DB().prepare("SELECT id, full_name, designation, cnic FROM staff WHERE id=?").get(Number(info.lastInsertRowid)));
      }

      /* ---------- pharmacy profit ---------- */
      if (p === "/api/pharmacy/profit" && req.method === "GET") {
        if (!can(user, "pharmacy", "r")) return deny();
        const month = q.get("month") || monthOf();
        const stock = DB().prepare(`SELECT COALESCE(SUM(stock_quantity*purchase_price),0) cost,
            COALESCE(SUM(stock_quantity*retail_sale_price),0) retail FROM pharmacy_items`).get();
        const sold = DB().prepare(`SELECT COALESCE(SUM(ii.qty*ii.unit_price),0) revenue,
            COALESCE(SUM(ii.qty*COALESCE(ii.cost_price, ph.purchase_price, 0)),0) cost
          FROM invoice_items ii
          JOIN invoices i ON i.id=ii.invoice_id
          LEFT JOIN pharmacy_items ph ON ph.id=ii.stock_item_id
          WHERE i.status='Paid' AND ii.item_type='Pharmacy' AND substr(COALESCE(i.paid_at,i.created_at),1,7)=?`).get(month);
        return json(res, 200, {
          month,
          stockCost: stock.cost, stockRetail: stock.retail, stockProfit: stock.retail - stock.cost,
          soldRevenue: sold.revenue, soldCost: sold.cost, soldProfit: sold.revenue - sold.cost,
        });
      }

      /* ---------- pharmacy sales: profit on every single sale ---------- */
      if (p === "/api/pharmacy/sales" && req.method === "GET") {
        if (!can(user, "pharmacy", "r")) return deny();
        const month = q.get("month") || monthOf();
        const todayStr = now();
        const rows = DB().prepare(`SELECT ii.id, i.invoice_no, COALESCE(i.paid_at,i.created_at) sold_at,
            i.status, pt.full_name patient_name, pt.mrn,
            COALESCE(NULLIF(ii.description,''), ii.item_type) medicine,
            ii.qty, ii.unit_price,
            COALESCE(ii.cost_price, ph.purchase_price, 0) cost_price,
            ii.qty*ii.unit_price revenue,
            ii.qty*(ii.unit_price - COALESCE(ii.cost_price, ph.purchase_price, 0)) profit
          FROM invoice_items ii
          JOIN invoices i ON i.id=ii.invoice_id
          JOIN patients pt ON pt.id=i.patient_id
          LEFT JOIN pharmacy_items ph ON ph.id=ii.stock_item_id
          WHERE i.status='Paid' AND ii.item_type='Pharmacy'
            AND substr(COALESCE(i.paid_at,i.created_at),1,7)=?
          ORDER BY sold_at DESC LIMIT 300`).all(month);
        const sum = (list) => list.reduce((a, r) => ({ revenue: a.revenue + r.revenue, profit: a.profit + r.profit }), { revenue: 0, profit: 0 });
        const today = sum(rows.filter((r) => String(r.sold_at).slice(0, 10) === todayStr));
        const all = sum(rows);
        return json(res, 200, {
          month, count: rows.length, rows,
          todayRevenue: today.revenue, todayProfit: today.profit,
          monthRevenue: all.revenue, monthProfit: all.profit,
        });
      }

      /* ---------- pharmacy stock ---------- */
      m = p.match(/^\/api\/pharmacy\/(\d+)\/stock$/);
      if (m && req.method === "POST") {
        if (!can(user, "pharmacy", "w")) return deny();
        const b = await readBody(req);
        const qty = Number(b.qty || 0);
        if (!qty) return json(res, 400, { error: "Qty required" });
        const it = DB().prepare("SELECT * FROM pharmacy_items WHERE id=?").get(Number(m[1]));
        if (!it) return json(res, 404, { error: "Item not found" });
        DB().prepare("UPDATE pharmacy_items SET stock_quantity=stock_quantity+? WHERE id=?").run(qty, it.id);
        const cost = Math.abs(qty) * Number(it.purchase_price || 0);
        if (qty > 0) {
          L(now(), "PHARMACY PROCUREMENT - " + it.medicine_name, 0, cost, "pharmacy", it.id, "Stock +" + qty);
          audit(user.id, user.username, "STOCK", `Added ${qty} of ${it.medicine_name}`);
        }
        return json(res, 200, { ok: true });
      }

      /* ---------- payroll ---------- */
      if (p === "/api/payroll" && req.method === "GET") {
        if (!can(user, "payroll", "r")) return deny();
        const month = q.get("month") || monthOf();
        const doctors = DB().prepare(`SELECT d.*, pr.paid_amount, pr.overtime, pr.deductions, pr.status, pr.payment_date
          FROM doctors d LEFT JOIN payroll pr ON pr.employee_type='Doctor' AND pr.employee_id=d.id AND pr.month=?`)
          .all(month).map((r) => {
            const c = doctorCompensation(r, month, r);
            return {
              ...r, etype: "Doctor", name: r.full_name, designation: r.specialization,
              employment_type: c.type, salary: c.salary, commission_due: c.commission,
              basic: c.due, due: c.due, formula: c.formula, opd_rev: c.rev.opd_rev, proc_rev: c.rev.proc_rev,
            };
          });
        const staff = DB().prepare(`SELECT s.*, pr.paid_amount, pr.overtime, pr.deductions, pr.status, pr.payment_date
          FROM staff s LEFT JOIN payroll pr ON pr.employee_type='Staff' AND pr.employee_id=s.id AND pr.month=?`)
          .all(month).map((r) => ({
            ...r, etype: "Staff", name: r.full_name, basic: r.basic_salary, due: Number(r.basic_salary || 0),
            salary: r.basic_salary, commission_due: 0, formula: "Monthly salary",
          }));
        const fixExp = DB().prepare("SELECT COALESCE(SUM(amount),0) s FROM expenses WHERE category='Utility' AND substr(expense_date,1,7)=?").get(month).s;
        return json(res, 200, { month, rows: [...doctors, ...staff], fixedExpenses: fixExp });
      }
      if (p === "/api/payroll/pay" && req.method === "POST") {
        if (!can(user, "payroll", "w")) return deny();
        const b = await readBody(req);
        const month = b.month || monthOf();
        const type = b.employee_type, id = Number(b.employee_id);
        const ot = Number(b.overtime || 0), ded = Number(b.deductions || 0), amt = Number(b.amount || 0);
        const date = b.payment_date || now();
        if (!["Doctor", "Staff"].includes(type) || !Number.isInteger(id) || id < 1) return json(res, 400, { error: "Valid employee is required" });
        if (!Number.isFinite(ot) || ot < 0 || !Number.isFinite(ded) || ded < 0 || !Number.isFinite(amt) || amt < 0) {
          return json(res, 400, { error: "Payment, overtime and deductions must be zero or more" });
        }
        let due = Number(b.basic || 0);
        if (type === "Doctor") {
          const emp = DB().prepare("SELECT * FROM doctors WHERE id=?").get(id);
          if (!emp) return json(res, 404, { error: "Doctor not found" });
          due = doctorCompensation(emp, month, { overtime: ot, deductions: ded }).due;
        } else {
          const emp = DB().prepare("SELECT * FROM staff WHERE id=?").get(id);
          if (!emp) return json(res, 404, { error: "Staff not found" });
          due = Number(emp.basic_salary || 0) + ot - ded;
        }
        const prev = DB().prepare("SELECT paid_amount FROM payroll WHERE employee_type=? AND employee_id=? AND month=?").get(type, id, month);
        const newPaid = Number(prev?.paid_amount || 0) + amt;
        if (amt > Math.max(0, due - Number(prev?.paid_amount || 0))) {
          return json(res, 400, { error: "Payment cannot be more than the remaining amount" });
        }
        const status = due > 0 && newPaid >= due ? "Paid" : amt > 0 || newPaid > 0 ? "Partial" : "Pending";
        DB().prepare(`INSERT INTO payroll (employee_type,employee_id,month,basic,overtime,deductions,paid_amount,payment_date,status)
          VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(employee_type,employee_id,month)
          DO UPDATE SET basic=excluded.basic, overtime=excluded.overtime, deductions=excluded.deductions,
            paid_amount=payroll.paid_amount+excluded.paid_amount, payment_date=excluded.payment_date, status=excluded.status`)
          .run(type, id, month, due, ot, ded, amt, date, status);
        if (amt > 0) {
          const nm = type === "Doctor" ? DB().prepare("SELECT full_name FROM doctors WHERE id=?").get(id)?.full_name : DB().prepare("SELECT full_name FROM staff WHERE id=?").get(id)?.full_name;
          L(date, "SALARY - " + nm, 0, amt, "payroll", null, type + "#" + id + " " + month);
        }
        audit(user.id, user.username, "PAYROLL", `Paid ${type}#${id} ${amt} (${month})`);
        return json(res, 200, { ok: true, status });
      }
      if (p === "/api/payroll/delete" && req.method === "POST") {
        if (!can(user, "payroll", "w")) return deny();
        const b = await readBody(req);
        const type = b.employee_type, id = Number(b.employee_id), month = b.month;
        const row = DB().prepare("SELECT * FROM payroll WHERE employee_type=? AND employee_id=? AND month=?").get(type, id, month);
        if (!row) return json(res, 404, { error: "No payroll record for this employee/month" });
        DB().prepare("DELETE FROM payroll WHERE id=?").run(row.id);
        DB().prepare("DELETE FROM ledger WHERE ref_type='payroll' AND notes=?").run(`${type}#${id} ${month}`);
        audit(user.id, user.username, "DELETE", `payroll ${type}#${id} ${month}`);
        return json(res, 200, { ok: true });
      }
      if (p === "/api/payroll/slip" && req.method === "GET") {
        if (!can(user, "payroll", "r")) return deny();
        const type = q.get("type"), id = Number(q.get("id")), month = q.get("month") || monthOf();
        const emp = type === "Doctor" ? DB().prepare("SELECT * FROM doctors WHERE id=?").get(id) : DB().prepare("SELECT * FROM staff WHERE id=?").get(id);
        if (!emp) return json(res, 404, { error: "Employee not found" });
        const pr = DB().prepare("SELECT * FROM payroll WHERE employee_type=? AND employee_id=? AND month=?").get(type, id, month) || {};
        const ot = pr.overtime || 0, ded = pr.deductions || 0, paid = pr.paid_amount || 0;
        let basic = emp.basic_salary || 0, commission = 0, payType = "STAFF", formula = "Monthly salary";
        if (type === "Doctor") {
          const c = doctorCompensation(emp, month, pr);
          basic = c.salary; commission = c.commission; payType = c.type; formula = c.formula;
        }
        return json(res, 200, {
          hospital: HOSPITAL, name: emp.full_name,
          designation: type === "Doctor" ? "Doctor - " + (emp.specialization || "") : emp.designation,
          employment_type: payType, formula,
          month, basic, commission, overtime: ot, deductions: ded, paid,
          net: basic + commission + ot - ded, joining_date: emp.joining_date || "-",
        });
      }
      /* Full payment history for one doctor or staff member: every monthly row
         plus every individual payment transaction recorded in the ledger. */
      if (p === "/api/payroll/history" && req.method === "GET") {
        if (!can(user, "payroll", "r")) return deny();
        const type = q.get("type"), id = Number(q.get("id"));
        if (!["Doctor", "Staff"].includes(type) || !Number.isInteger(id) || id < 1) {
          return json(res, 400, { error: "Valid employee is required" });
        }
        const isDoc = type === "Doctor";
        const emp = isDoc
          ? DB().prepare("SELECT * FROM doctors WHERE id=?").get(id)
          : DB().prepare("SELECT * FROM staff WHERE id=?").get(id);
        if (!emp) return json(res, 404, { error: "Employee not found" });

        const monthRows = DB().prepare(
          `SELECT month, basic, overtime, deductions, paid_amount, payment_date, status
             FROM payroll WHERE employee_type=? AND employee_id=? ORDER BY month DESC`
        ).all(type, id);
        const currentRow = monthRows.find((m) => m.month === monthOf()) || null;
        const comp = isDoc ? doctorCompensation(emp, monthOf(), currentRow) : null;

        const employee = {
          type, id, name: emp.full_name,
          designation: isDoc ? (emp.specialization || "Doctor") : (emp.designation || "Staff"),
          cnic: emp.cnic || "", joining_date: emp.joining_date || "",
          license_no: emp.license_no || "", opd_fee: emp.opd_fee ?? null,
          consultation_hours: emp.consultation_hours || "",
          employment_type: isDoc ? comp.type : "STAFF",
          salary: isDoc ? Number(emp.base_monthly_salary || 0) : Number(emp.basic_salary || 0),
          commission_percentage: isDoc ? Number(emp.commission_percentage || 0) : 0,
        };

        const prefix = `${type}#${id} `;
        const payments = DB().prepare(
          `SELECT id, entry_date, particulars, paid, notes
             FROM ledger WHERE ref_type='payroll' AND notes LIKE ?
             ORDER BY entry_date DESC, id DESC`
        ).all(prefix + "%").map((t) => ({
          id: t.id, date: t.entry_date, amount: Number(t.paid || 0),
          month: String(t.notes || "").slice(prefix.length),
          particulars: t.particulars || "",
        }));

        const byMonth = new Map();
        for (const m of monthRows) byMonth.set(m.month, { ...m });
        for (const t of payments) {
          if (!byMonth.has(t.month)) {
            byMonth.set(t.month, {
              month: t.month, basic: 0, overtime: 0, deductions: 0,
              paid_amount: 0, payment_date: null, status: "Pending",
            });
          }
          const rec = byMonth.get(t.month);
          (rec.payments = rec.payments || []).push(t);
        }
        const months = [...byMonth.values()].map((m) => {
          const due = Number(m.basic || 0), paid = Number(m.paid_amount || 0);
          const pays = (m.payments || []).slice()
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
          return {
            month: m.month, due, overtime: Number(m.overtime || 0),
            deductions: Number(m.deductions || 0), paid,
            remaining: Math.max(0, due - paid),
            status: m.status || (paid > 0 ? "Partial" : "Pending"),
            payment_date: m.payment_date || (pays[0] && pays[0].date) || null,
            payments: pays,
          };
        }).sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));

        const totalDue = months.reduce((s, m) => s + m.due, 0);
        const totalPaid = months.reduce((s, m) => s + m.paid, 0);
        const totalRemaining = months.reduce((s, m) => s + m.remaining, 0);
        const lastPayment = payments.length
          ? payments[0].date
          : (months.find((m) => m.payment_date)?.payment_date || null);

        return json(res, 200, {
          employee, months, payments,
          summary: {
            total_due: totalDue, total_paid: totalPaid, total_remaining: totalRemaining,
            payment_count: payments.length, last_payment: lastPayment, months_count: months.length,
            current_month: monthOf(),
            current_due: isDoc ? comp.due : Number(emp.basic_salary || 0) + Number(currentRow?.overtime || 0) - Number(currentRow?.deductions || 0),
            current_paid: Number(currentRow?.paid_amount || 0),
          },
        });
      }

      /* ---------- detailed money report (any date range, including one day) ---------- */
      if (p === "/api/reports/money" && req.method === "GET") {
        if (!can(user, "reports", "r")) return deny();
        const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
        const today = now();
        const from = String(q.get("from") || today).slice(0, 10);
        const to = String(q.get("to") || from).slice(0, 10);
        if (!isDate(from) || !isDate(to)) return json(res, 400, { error: "Use dates in YYYY-MM-DD format" });
        if (to < from) return json(res, 400, { error: "The end date cannot be before the start date" });

        const paid = DB().prepare(`SELECT i.id, i.invoice_no, i.total, i.discount, i.tax, i.payment_method,
              COALESCE(i.paid_at, i.created_at) paid_on, p.full_name patient_name, p.mrn
            FROM invoices i JOIN patients p ON p.id=i.patient_id
            WHERE i.status='Paid' AND substr(COALESCE(i.paid_at,i.created_at),1,10) BETWEEN ? AND ?
            ORDER BY COALESCE(i.paid_at,i.created_at) DESC, i.id DESC`).all(from, to);
        const billIncome = paid.reduce((s, i) => s + Number(i.total || 0), 0);
        const discounts = paid.reduce((s, i) => s + Number(i.discount || 0), 0);
        const taxes = paid.reduce((s, i) => s + Number(i.tax || 0), 0);

        const expenseRows = DB().prepare(`SELECT e.*, u.username approved_name
            FROM expenses e LEFT JOIN users u ON u.id=e.approved_by
            WHERE e.expense_date BETWEEN ? AND ? ORDER BY e.expense_date DESC, e.id DESC`).all(from, to);
        const expenseTotal = expenseRows.reduce((s, e) => s + Number(e.amount || 0), 0);

        const lr = ledgerRows(from, to);
        const cashIn = lr.entries.reduce((s, e) => s + Number(e.received || 0), 0);
        const cashOut = lr.entries.reduce((s, e) => s + Number(e.paid || 0), 0);
        const refTypes = {};
        for (const e of lr.entries) {
          const k = e.ref_type || "manual";
          if (!refTypes[k]) refTypes[k] = { name: k, received: 0, paid: 0, count: 0 };
          refTypes[k].received += Number(e.received || 0);
          refTypes[k].paid += Number(e.paid || 0);
          refTypes[k].count++;
        }

        const heads = DB().prepare(`SELECT COALESCE(category,'Other') name, COUNT(*) n, COALESCE(SUM(amount),0) amount
            FROM expenses WHERE expense_date BETWEEN ? AND ?
            GROUP BY COALESCE(category,'Other') ORDER BY amount DESC`).all(from, to);
        const types = DB().prepare(`SELECT ii.item_type name, COUNT(*) n, COALESCE(SUM(ii.qty),0) qty,
              COALESCE(SUM(ii.qty*ii.unit_price),0) amount
            FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id
            WHERE i.status='Paid' AND substr(COALESCE(i.paid_at,i.created_at),1,10) BETWEEN ? AND ?
            GROUP BY ii.item_type ORDER BY amount DESC`).all(from, to);
        const modes = DB().prepare(`SELECT COALESCE(payment_method,'Cash') name, COUNT(*) n, COALESCE(SUM(total),0) amount
            FROM invoices WHERE status='Paid' AND substr(COALESCE(paid_at,created_at),1,10) BETWEEN ? AND ?
            GROUP BY COALESCE(payment_method,'Cash') ORDER BY amount DESC`).all(from, to);
        const doctors = DB().prepare(`SELECT COALESCE(d.full_name,'Unassigned') name, COUNT(*) n,
              COALESCE(SUM(ii.qty*ii.unit_price),0) amount
            FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id LEFT JOIN doctors d ON d.id=ii.doctor_id
            WHERE i.status='Paid' AND ii.doctor_id IS NOT NULL
              AND substr(COALESCE(i.paid_at,i.created_at),1,10) BETWEEN ? AND ?
            GROUP BY ii.doctor_id ORDER BY amount DESC`).all(from, to);
        const margin = DB().prepare(`SELECT COALESCE(SUM(ii.qty*(ii.unit_price-COALESCE(ii.cost_price,0))),0) m
            FROM invoice_items ii JOIN invoices i ON i.id=ii.invoice_id
            WHERE i.status='Paid' AND ii.item_type='Pharmacy'
              AND substr(COALESCE(i.paid_at,i.created_at),1,10) BETWEEN ? AND ?`).get(from, to).m;
        const unpaid = DB().prepare("SELECT COUNT(*) n, COALESCE(SUM(total),0) total FROM invoices WHERE status='Unpaid'").get();
        const unpaidList = DB().prepare(`SELECT i.id,i.invoice_no,i.total,i.created_at,p.full_name patient_name,p.mrn
            FROM invoices i JOIN patients p ON p.id=i.patient_id
            WHERE i.status='Unpaid' ORDER BY i.id DESC LIMIT 200`).all();

        const dayMap = {};
        const day = (k) => {
          if (!dayMap[k]) dayMap[k] = { date: k, cash_in: 0, cash_out: 0, bill_income: 0, bills: 0, expenses: 0, net: 0 };
          return dayMap[k];
        };
        for (const e of lr.entries) {
          const d = day(String(e.entry_date || "").slice(0, 10));
          d.cash_in += Number(e.received || 0);
          d.cash_out += Number(e.paid || 0);
        }
        for (const i of paid) {
          const d = day(String(i.paid_on || "").slice(0, 10));
          d.bill_income += Number(i.total || 0);
          d.bills++;
        }
        for (const e of expenseRows) {
          const d = day(String(e.expense_date || "").slice(0, 10));
          d.expenses += Number(e.amount || 0);
        }
        const days = Object.values(dayMap).filter((d) => d.date).sort((a, b) => (a.date < b.date ? 1 : -1));
        for (const d of days) d.net = d.cash_in - d.cash_out;

        return json(res, 200, {
          from, to,
          summary: {
            bill_income: billIncome, cash_in: cashIn, cash_out: cashOut, net_cash: cashIn - cashOut,
            expenses: expenseTotal, discounts, taxes,
            pharmacy_margin: Number(margin || 0),
            cash_in_hand: lr.closing,
            paid_count: paid.length, expense_count: expenseRows.length,
            unpaid_total: Number(unpaid.total || 0), unpaid_count: Number(unpaid.n || 0),
          },
          days, heads, types, modes, doctors,
          refTypes: Object.values(refTypes).sort((a, b) => (b.received + b.paid) - (a.received + a.paid)),
          invoices: paid.slice(0, 300),
          expensesList: expenseRows.slice(0, 300),
          unpaidList,
        });
      }

      /* ---------- reports ---------- */
      if (p === "/api/reports/commissions" && req.method === "GET") {
        if (!can(user, "reports", "r")) return deny();
        const month = q.get("month") || monthOf();
        const doctors = DB().prepare("SELECT * FROM doctors").all();
        const out = doctors.map((d) => {
          const pr = DB().prepare("SELECT * FROM payroll WHERE employee_type='Doctor' AND employee_id=? AND month=?").get(d.id, month) || {};
          const c = doctorCompensation(d, month, pr);
          const appts = DB().prepare("SELECT COUNT(*) n FROM appointments WHERE doctor_id=? AND substr(date,1,7)=? AND status='Completed'").get(d.id, month).n;
          return {
            id: d.id, name: d.full_name, type: c.type, commission: c.pct, base: c.salary,
            opd_rev: c.rev.opd_rev, proc_rev: c.rev.proc_rev, bills: c.rev.bills, appts,
            payout: c.due, formula: c.formula, paid: pr.paid_amount || 0,
            pending: c.due - Number(pr.paid_amount || 0),
            salary: c.salary, commission_due: c.commission,
          };
        });
        const cmL = ledgerRows(month + "-01", month + "-31");
        const income = cmL.entries.reduce((s, e) => s + e.received, 0);
        const expense = cmL.entries.reduce((s, e) => s + e.paid, 0);
        return json(res, 200, { month, doctors: out, income, expense, net: income - expense });
      }

      /* ---------- audit & users ---------- */
      if (p === "/api/audit" && req.method === "GET") {
        if (!can(user, "audit", "r")) return deny();
        return json(res, 200, DB().prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT 200").all());
      }
      if (p === "/api/users" && req.method === "GET") {
        if (!can(user, "users", "r")) return deny();
        return json(res, 200, DB().prepare("SELECT id,username,role,full_name,cnic FROM users ORDER BY id").all());
      }
      if (p === "/api/users" && req.method === "POST") {
        if (user.role !== "Admin") return deny();
        const b = await readBody(req);
        if (!b.username || !b.password || !b.role) return json(res, 400, { error: "username, password, role required" });
        let cnic;
        try { cnic = requireCnic(b.cnic, "User"); } catch (e) { return json(res, 400, { error: e.message }); }
        try {
          DB().prepare("INSERT INTO users (username,password,role,full_name,cnic) VALUES (?,?,?,?,?)").run(b.username, await makePasswordHash(b.password), b.role, b.full_name || "", cnic);
        } catch (e) {
          const msg = String((e && e.message) || "");
          return json(res, 400, { error: /unique/i.test(msg) ? "Username already exists" : (msg || "Could not create user") });
        }
        audit(user.id, user.username, "USER", "Created user " + b.username);
        return json(res, 201, { ok: true });
      }
      m = p.match(/^\/api\/users\/(\d+)$/);
      if (m && req.method === "PUT") {
        if (user.role !== "Admin") return deny();
        const id = Number(m[1]);
        const target = DB().prepare("SELECT * FROM users WHERE id=?").get(id);
        if (!target) return json(res, 404, { error: "User not found" });
        const b = await readBody(req);
        let cnic;
        try { cnic = requireCnic(b.cnic === undefined ? target.cnic : b.cnic, "User"); }
        catch (e) { return json(res, 400, { error: e.message }); }
        const role = b.role === undefined ? target.role : String(b.role);
        if (!PERMS[role]) return json(res, 400, { error: "Invalid role" });
        if (target.role === "Admin" && role !== "Admin") {
          const admins = DB().prepare("SELECT COUNT(*) c FROM users WHERE role='Admin'").get().c;
          if (admins <= 1) return json(res, 400, { error: "Cannot remove the last Admin account" });
        }
        const fullName = b.full_name === undefined ? target.full_name : String(b.full_name || "");
        const password = b.password ? String(b.password) : null;
        const passwordHash = password ? await makePasswordHash(password) : null;
        if (passwordHash) DB().prepare("UPDATE users SET full_name=?, role=?, cnic=?, password=? WHERE id=?").run(fullName, role, cnic, passwordHash, id);
        else DB().prepare("UPDATE users SET full_name=?, role=?, cnic=? WHERE id=?").run(fullName, role, cnic, id);
        DB().prepare("UPDATE app_sessions SET role=?, full_name=? WHERE user_id=?").run(role, fullName, id);
        if (password && id !== user.id) DB().prepare("DELETE FROM app_sessions WHERE user_id=?").run(id);
        sessions.clear();
        audit(user.id, user.username, "USER", `Updated user ${target.username}${password ? " (password reset)" : ""}`);
        return json(res, 200, { ok: true });
      }
      if (m && req.method === "DELETE") {
        if (user.role !== "Admin") return deny();
        const id = Number(m[1]);
        if (id === user.id) return json(res, 400, { error: "You cannot delete your own account" });
        const target = DB().prepare("SELECT * FROM users WHERE id=?").get(id);
        if (!target) return json(res, 404, { error: "User not found" });
        if (target.role === "Admin") {
          const admins = DB().prepare("SELECT COUNT(*) c FROM users WHERE role='Admin'").get().c;
          if (admins <= 1) return json(res, 400, { error: "Cannot delete the last Admin account" });
        }
        DB().prepare("DELETE FROM users WHERE id=?").run(id);
        audit(user.id, user.username, "DELETE", `user ${target.username}`);
        return json(res, 200, { ok: true });
      }
      if (p === "/api/settings" && req.method === "PUT") {
        if (user.role !== "Admin") return deny();
        const b = await readBody(req);
        if (b.opening_balance !== undefined) setSetting("opening_balance", Number(b.opening_balance));
        if (b.hospital_name !== undefined) setSetting("hospital_name", String(b.hospital_name || HOSPITAL));
        if (b.hospital_address !== undefined) setSetting("hospital_address", String(b.hospital_address || ""));
        if (b.hospital_phone !== undefined) setSetting("hospital_phone", String(b.hospital_phone || ""));
        if (b.hospital_email !== undefined) setSetting("hospital_email", String(b.hospital_email || ""));
        audit(user.id, user.username, "SETTINGS", "Updated settings");
        return json(res, 200, { ok: true });
      }
      if (p === "/api/settings" && req.method === "GET") {
        return json(res, 200, {
          opening_balance: Number(setting("opening_balance") || 0),
          hospital: setting("hospital_name") || HOSPITAL,
          hospital_address: setting("hospital_address") || HOSPITAL_ADDRESS,
          hospital_phone: setting("hospital_phone") || "",
          hospital_email: setting("hospital_email") || "",
        });
      }

      /* ---- document register ---- */
      if (p === "/api/documents") {
        if (!can(user, "documents", "r")) return deny();
        if (req.method === "GET") {
          const type = q.get("type") || "";
          const search = (q.get("q") || "").trim();
          const from = q.get("from") || "";
          const to = q.get("to") || "";
          const limit = Math.min(Math.max(Number(q.get("limit")) || 300, 1), 500);
          let sql = `SELECT id, doc_type, doc_title, patient_id, patient_name, doctor_name,
                            ref_no, created_by_name, created_at, print_count, last_printed_at
                     FROM documents WHERE 1=1`;
          const args = [];
          if (from) { sql += " AND date(created_at) >= ?"; args.push(from); }
          if (to) { sql += " AND date(created_at) <= ?"; args.push(to); }
          if (type) { sql += " AND doc_type = ?"; args.push(type); }
          if (search) {
            sql += " AND (patient_name LIKE ? OR doc_title LIKE ? OR ref_no LIKE ? OR created_by_name LIKE ?)";
            const s = `%${search}%`;
            args.push(s, s, s, s);
          }
          sql += " ORDER BY id DESC LIMIT ?";
          args.push(limit);
          return json(res, 200, DB().prepare(sql).all(...args));
        }
        if (req.method === "POST") {
          if (!can(user, "documents", "w")) return deny();
          const b = await readBody(req);
          if (!b.doc_type || !b.doc_title || !b.content) {
            return json(res, 400, { error: "Document type, title and content are required" });
          }
          if (String(b.content).length > 1.5e6) return json(res, 400, { error: "Document is too large to save" });
          const info = DB().prepare(`INSERT INTO documents
            (doc_type, doc_title, patient_id, patient_name, doctor_name, ref_no, content,
             created_by, created_by_name, print_count, last_printed_at)
            VALUES (?,?,?,?,?,?,?,?,?,1,datetime('now','localtime'))`).run(
            String(b.doc_type), String(b.doc_title),
            b.patient_id ? Number(b.patient_id) : null,
            b.patient_name || null, b.doctor_name || null, b.ref_no || null,
            String(b.content), user.id, user.username);
          audit(user.id, user.username, "DOCUMENT",
            `Printed ${b.doc_title}${b.patient_name ? " for " + b.patient_name : ""}`);
          return json(res, 201, { id: Number(info.lastInsertRowid) });
        }
        return json(res, 405, { error: "Method not allowed" });
      }
      let dm = p.match(/^\/api\/documents\/(\d+)$/);
      if (dm) {
        if (!can(user, "documents", "r")) return deny();
        const id = Number(dm[1]);
        if (req.method === "GET") {
          const row = DB().prepare("SELECT * FROM documents WHERE id=?").get(id);
          if (!row) return json(res, 404, { error: "Document not found" });
          return json(res, 200, row);
        }
        if (req.method === "DELETE") {
          if (user.role !== "Admin") return deny("Only an Admin can delete register entries");
          const row = DB().prepare("SELECT id, doc_title FROM documents WHERE id=?").get(id);
          if (!row) return json(res, 404, { error: "Document not found" });
          DB().prepare("DELETE FROM documents WHERE id=?").run(id);
          audit(user.id, user.username, "DELETE", `document #${id} ${row.doc_title}`);
          return json(res, 200, { ok: true });
        }
        return json(res, 405, { error: "Method not allowed" });
      }
      dm = p.match(/^\/api\/documents\/(\d+)\/reprinted$/);
      if (dm && req.method === "POST") {
        if (!can(user, "documents", "w")) return deny();
        DB().prepare("UPDATE documents SET print_count=print_count+1, last_printed_at=datetime('now','localtime') WHERE id=?").run(Number(dm[1]));
        return json(res, 200, { ok: true });
      }

      return json(res, 404, { error: "Not found" });
    } catch (err) {
      console.error("HMS error:", err && err.stack ? err.stack : err);
      return json(res, 500, { error: "Something went wrong. Please try again." });
    }
  }

  // static files
  let file = p === "/" ? "/index.html" : p;
  file = path.normalize(file).replace(/^(\.\.[\/\\])+/, "");
  const full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end("Forbidden"); }
  const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8" };
  const ext = path.extname(full).toLowerCase();
  const noCache = [".html", ".js", ".css"].includes(ext) ? { "Cache-Control": "no-cache, no-store, must-revalidate" } : {};
  fs.readFile(full, (err, data) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, d2) => {
        if (e2) { res.writeHead(404); return res.end("Not found"); }
        res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache, no-store, must-revalidate" }); res.end(d2);
      });
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", ...noCache });
    res.end(data);
  });
}

if (!IS_WORKER) {
  const server = http.createServer(handle);

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`\n  ERROR: Port ${PORT} is already in use.`);
      console.error("  The HMS server is probably already running.");
      console.error(`  Open http://localhost:${PORT} in your browser.`);
      console.error("  To start a fresh copy, close the other HMS window first.\n");
    } else {
      console.error("\n  Server failed to start:", err.message, "\n");
    }
    process.exit(1);
  });

  /* Passenger / cPanel hands the app a unix socket path instead of a port. */
  const LISTEN_TARGET = String(PORT);
  const IS_SOCKET = LISTEN_TARGET.startsWith("/") || LISTEN_TARGET.endsWith(".sock");
  if (IS_SOCKET) {
    server.listen(LISTEN_TARGET, () => console.log(`\n  ${HOSPITAL} HMS started on managed socket (cPanel/Passenger)\n`));
  } else {
    server.listen(PORT, HOST, () => console.log(`\n  ${HOSPITAL} HMS\n  This PC : http://localhost:${PORT}\n  LAN     : http://<this-computer-ip>:${PORT}  (mode: ${HOST})\n`));
  }
}

module.exports = { handle, bootDatabase, DB, dumpDatabase };
