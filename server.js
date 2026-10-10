const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, "hospital.db");
const PUBLIC_DIR = path.join(__dirname, "public");

const db = new DatabaseSync(DB_FILE);
db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  age INTEGER NOT NULL,
  gender TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  blood_group TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS doctors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  specialty TEXT NOT NULL,
  phone TEXT,
  schedule TEXT
);
CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL,
  doctor_id INTEGER NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  reason TEXT,
  status TEXT DEFAULT 'Scheduled',
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  appointment_id INTEGER,
  patient_id INTEGER NOT NULL,
  items TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT DEFAULT 'Unpaid',
  created_at TEXT DEFAULT (datetime('now'))
);
`);

const count = db.prepare("SELECT COUNT(*) c FROM users").get().c;
if (count === 0) {
  const ins = db.prepare("INSERT INTO users (username, password, role) VALUES (?, ?, ?)");
  ins.run("admin", "admin123", "Admin");
  ins.run("reception", "reception123", "Receptionist");

  const dp = db.prepare("INSERT INTO patients (name, age, gender, phone, address, blood_group) VALUES (?,?,?,?,?,?)");
  dp.run("Ahmed Raza", 34, "Male", "03001234567", "House 12, Gulberg III, Lahore", "O+");
  dp.run("Fatima Khan", 28, "Female", "03111234567", "Street 4, G-11 Islamabad", "A+");
  dp.run("Muhammad Bilal", 52, "Male", "03211234567", "Block 5, Clifton, Karachi", "B+");
  dp.run("Ayesha Siddiqui", 41, "Female", "03331234567", "University Road, Peshawar", "AB+");

  const dd = db.prepare("INSERT INTO doctors (name, specialty, phone, schedule) VALUES (?,?,?,?)");
  dd.run("Dr. Usman Tariq", "Cardiology", "03009876545", "Mon-Fri 10:00-16:00");
  dd.run("Dr. Sana Fatima", "Pediatrics", "03119876545", "Mon-Sat 09:00-13:00");
  dd.run("Dr. Hamza Ali", "Orthopedics", "03219876545", "Tue-Thu 11:00-17:00");
  dd.run("Dr. Zainab Malik", "Dermatology", "03339876545", "Mon,Wed,Fri 12:00-18:00");

  const da = db.prepare("INSERT INTO appointments (patient_id, doctor_id, date, time, reason, status) VALUES (?,?,?,?,?,?)");
  da.run(1, 1, today(0), "10:30", "Chest pain follow-up", "Scheduled");
  da.run(2, 2, today(0), "11:00", "Child vaccination", "Scheduled");
  da.run(3, 3, today(1), "14:00", "Knee X-ray review", "Scheduled");
  da.run(4, 4, today(-1), "15:30", "Skin allergy", "Completed");

  const dbill = db.prepare("INSERT INTO bills (appointment_id, patient_id, items, amount, status) VALUES (?,?,?,?,?)");
  dbill.run(4, 4, "Consultation, Cream", 1200, "Paid");
}
function today(offset) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

const sessions = new Map();
function auth(req) {
  const h = req.headers.authorization || "";
  const token = h.replace(/^Bearer\s+/i, "");
  return sessions.get(token) || null;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 1e6) reject(new Error("too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

const tables = {
  patients: {
    cols: ["name", "age", "gender", "phone", "address", "blood_group"],
    required: ["name", "age", "gender"],
  },
  doctors: {
    cols: ["name", "specialty", "phone", "schedule"],
    required: ["name", "specialty"],
  },
  appointments: {
    cols: ["patient_id", "doctor_id", "date", "time", "reason", "status"],
    required: ["patient_id", "doctor_id", "date", "time"],
  },
  bills: {
    cols: ["appointment_id", "patient_id", "items", "amount", "status"],
    required: ["patient_id", "items", "amount"],
  },
};

function crud(table) {
  const cfg = tables[table];
  return {
    list() {
      const joins = {
        appointments: `SELECT a.*, p.name AS patient_name, d.name AS doctor_name, d.specialty
          FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id ORDER BY a.date DESC, a.time DESC`,
        bills: `SELECT b.*, p.name AS patient_name FROM bills b JOIN patients p ON p.id=b.patient_id ORDER BY b.id DESC`,
      };
      const sql = joins[table] || `SELECT * FROM ${table} ORDER BY id DESC`;
      return db.prepare(sql).all();
    },
    create(body) {
      for (const r of cfg.required) {
        if (body[r] === undefined || body[r] === "") throw new Error(`Missing field: ${r}`);
      }
      const cols = cfg.cols.filter((c) => body[c] !== undefined);
      const vals = cols.map((c) => body[c]);
      const info = db
        .prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
        .run(...vals);
      return { id: Number(info.lastInsertRowid) };
    },
    update(id, body) {
      const cols = cfg.cols.filter((c) => body[c] !== undefined);
      if (!cols.length) throw new Error("Nothing to update");
      db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c}=?`).join(",")} WHERE id=?`).run(
        ...cols.map((c) => body[c]),
        id
      );
      return { ok: true };
    },
    remove(id) {
      db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
      return { ok: true };
    },
  };
}

const crudHandlers = Object.fromEntries(Object.keys(tables).map((t) => [t, crud(t)]));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost`);
  const p = url.pathname;

  try {
    if (p.startsWith("/api/")) {
      // CORS-ish headers for local testing
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      if (req.method === "OPTIONS") return res.writeHead(204).end();

      if (p === "/api/login" && req.method === "POST") {
        const { username, password } = await readBody(req);
        const user = db
          .prepare("SELECT * FROM users WHERE username=? AND password=?")
          .get(String(username || ""), String(password || ""));
        if (!user) return json(res, 401, { error: "Invalid username or password" });
        const token = crypto.randomBytes(24).toString("hex");
        sessions.set(token, { id: user.id, username: user.username, role: user.role });
        return json(res, 200, { token, user: { username: user.username, role: user.role } });
      }

      const user = auth(req);
      if (!user) return json(res, 401, { error: "Unauthorized" });

      if (p === "/api/me" && req.method === "GET") return json(res, 200, { user });

      if (p === "/api/dashboard" && req.method === "GET") {
        const q = (s) => db.prepare(s).get().n;
        return json(res, 200, {
          patients: q("SELECT COUNT(*) n FROM patients"),
          doctors: q("SELECT COUNT(*) n FROM doctors"),
          appointments: q("SELECT COUNT(*) n FROM appointments"),
          todayAppointments: q(`SELECT COUNT(*) n FROM appointments WHERE date='${today(0)}'`),
          pending: q(`SELECT COUNT(*) n FROM appointments WHERE status='Scheduled'`),
          revenue: db.prepare("SELECT COALESCE(SUM(amount),0) n FROM bills WHERE status='Paid'").get().n,
          unpaid: db.prepare("SELECT COALESCE(SUM(amount),0) n FROM bills WHERE status='Unpaid'").get().n,
          recent: db
            .prepare(
              `SELECT a.id, a.date, a.time, a.status, p.name patient_name, d.name doctor_name
               FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id
               ORDER BY a.id DESC LIMIT 6`
            )
            .all(),
        });
      }

      const m = p.match(/^\/api\/(patients|doctors|appointments|bills)(?:\/(\d+))?$/);
      if (m) {
        const [, table, idStr] = m;
        const h = crudHandlers[table];
        if (req.method === "GET" && !idStr) return json(res, 200, h.list());
        if (req.method === "GET") return json(res, 200, db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(idStr));
        if (req.method === "POST") return json(res, 201, h.create(await readBody(req)));
        if (req.method === "PUT" && idStr) return json(res, 200, h.update(Number(idStr), await readBody(req)));
        if (req.method === "DELETE" && idStr) return json(res, 200, h.remove(Number(idStr)));
      }

      return json(res, 404, { error: "Not found" });
    }

    // static
    let file = p === "/" ? "/index.html" : p;
    file = path.normalize(file).replace(/^(\.\.[\/\\])+/, "");
    const full = path.join(PUBLIC_DIR, file);
    if (!full.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end("Forbidden");
    }
    fs.readFile(full, (err, data) => {
      if (err) {
        fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, d2) => {
          if (e2) {
            res.writeHead(404);
            return res.end("Not found");
          }
          res.writeHead(200, { "Content-Type": MIME[".html"] });
          res.end(d2);
        });
        return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream" });
      res.end(data);
    });
  } catch (err) {
    json(res, 400, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`\n  Hospital Management System running ->  http://localhost:${PORT}\n`);
});
