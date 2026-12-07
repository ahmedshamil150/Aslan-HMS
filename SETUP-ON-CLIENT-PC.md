# How to set this up on the client’s PC

The hospital staff do not need to install Visual Studio, Git, or npm. They need the program folder on **one main computer** that stays on during clinic hours.

---

## What to take to the client

Copy **the whole project folder**, or the ready package `dist\Asalan-HMS` if you built that zip.

Must be in the folder:

- `server.js`
- `public\` (with `index.html` and `app.js`)
- `start.bat`
- `start-local.bat`
- `allow-firewall.bat`
- `USER-MANUAL.md` (print or leave on the desktop)
- Optional but best: a **`node\`** folder with `node.exe` (portable Node.js) so they do not install anything

Suggested location on their PC:

`C:\Asalan-HMS`

Do **not** put it only on a USB stick for daily use. USB disks get unplugged and the database lives next to `server.js`.

---

## Step 1 — Copy files

1. Copy the folder to `C:\Asalan-HMS`.
2. If you are moving a **live** database from your laptop, copy `hospital.db` as well (after you stop the server).
3. If there is **no** `hospital.db`, the first start will create a **demo** database (sample patients and bills). You will replace or empty that after training.

---

## Step 2 — Node.js on that PC

**Option A (recommended):** keep the portable `node` folder inside `Asalan-HMS`. `start.bat` will use it automatically.

**Option B:** install Node.js from https://nodejs.org (LTS). Then `start.bat` uses the installed `node`.

No `npm install` is required.

The bundled `node` folder is also used by `start-local.bat` and `start-LAN.bat`.

---

## Step 3 — First start

1. Double-click **`start.bat`**.
2. A black window stays open — **do not close it** while people are using the system.
3. The browser should open at http://localhost:3000
4. Sign in as `admin` / `admin123`

If Windows SmartScreen warns about an unknown app, choose **More info → Run anyway**.

The default startup mode shares the system on the office LAN. Use
`start-local.bat` when only the main PC should be able to connect.

---

## Step 4 — Other computers in the clinic

On the same Wi‑Fi / office network:

1. Look at the black window. It prints **IPv4** addresses (example: `192.168.1.20`).
2. On a receptionist PC or phone, open: `http://192.168.1.20:3000`
3. If it does not open:
   - Right-click **`allow-firewall.bat` → Run as administrator** (once)
   - Confirm both devices are on the same network (not guest Wi‑Fi)
   - Try the other IPv4 line if several are listed (ignore 127.0.0.1)

The main PC must stay on, with `start.bat` running.

To **only** allow this one PC (no LAN): use `start-local.bat` instead.

---

## Step 5 — First-day hospital setup (admin)

Work through this list with the owner:

1. **Passwords** — add real users (Users & log → + Add user). Stop using `admin123` as soon as possible.
2. **Doctors** — add real doctors. For each one choose:
   - Salary only
   - Commission only
   - Salary + Commission  
   Fill salary and/or % to match their agreement.
3. **Staff** — Salaries page → + Add staff (monthly salary).
4. **Pharmacy** — add real medicines or edit the sample list.
5. **Opening cash** — Cash book → **Opening cash**. Enter the rupees they actually have in the drawer.
6. **Test** — register one test patient, book, bill, pay, print receipt, pay one salary, print payslip.
7. **Printer** — set the default Windows printer for receipts.

If the folder still has **demo patients and random bills**, decide with the client:
- Keep them for training, then start fresh, **or**
- Stop the server, **rename** `hospital.db` to `hospital-demo.db`, start again so a new empty-seeded database is created, then delete sample records or we can seed less on a later visit.

**Warning:** deleting `hospital.db` while the server is stopped and starting again **wipes live data** and reloads the sample set.

## Doctor payment setup

On **Doctors**, choose exactly one:

1. **Salary only** — enter a monthly salary; OPD/procedure revenue stays with the hospital.
2. **Commission only** — enter the doctor's percentage of paid OPD/procedure lines; no monthly salary is paid.
3. **Salary + Commission** — enter both values.

The system accepts commission percentages from 0 to 100 and will not allow a
salary payment greater than the remaining amount. Test one paid OPD invoice
and check **Salaries** and **Reports** before going live.

---

## Step 6 — Everyday use

1. Turn on the main PC.
2. Double-click `start.bat` (or put a shortcut on the Desktop / in Windows Startup).
3. Staff open the browser address.
4. At closing time, close the black window.

Optional: create a Desktop shortcut to `C:\Asalan-HMS\start.bat` named **Start Hospital System**.

To start with Windows:

1. Press Win+R, type `shell:startup`, Enter.
2. Put a shortcut to `start.bat` in that folder.

---

## Backup (do this every day or at least every week)

Data is **only** in `hospital.db` (and sometimes `hospital.db-wal` / `hospital.db-shm` if the server is running).

**Safe backup:**
1. Close the black window (stop the system).
2. Copy `hospital.db` to a USB drive or another PC.  
   Name it with the date, e.g. `hospital-2026-11-11.db`.

**Restore:**
1. Stop the system.
2. Replace `hospital.db` with the backup copy.
3. Start `start.bat` again.

---

## What not to do

- Do **not** put this system on the public internet or a public IP.
- Do **not** delete `hospital.db` on the live PC.
- Do **not** copy only `public\` without `server.js`.
- Do **not** run two copies of `start.bat` on two PCs each with their own database — they will **not** share data. One server, many browsers.

---

## Quick checklist for the visit

- [ ] Folder copied to `C:\Asalan-HMS`
- [ ] `start.bat` opens the login page
- [ ] Admin login works
- [ ] Second device opens `http://IP:3000`
- [ ] Firewall rule added if needed
- [ ] Real doctors saved with the correct pay type
- [ ] Real staff salaries entered
- [ ] Desktop shortcut created
- [ ] Backup copy of `hospital.db` explained to the owner
- [ ] Printed or PDF user manual left with reception
