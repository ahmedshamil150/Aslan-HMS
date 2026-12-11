# Asalan Medical Center — What this project is

This is a **local hospital management system** for Asalan Medical Center. It runs on one office computer and can be used from other computers on the same Wi‑Fi. It does **not** need the internet and does **not** use cloud servers.

The software is a small Node.js program (`server.js`) plus a website in the `public` folder. All hospital data is saved in one file: **`hospital.db`**.

---

## Who uses it

| Role | What they can do |
|------|------------------|
| **Admin** | Everything: money, salaries, users, reports |
| **Receptionist (front desk)** | Patients, appointments, bills, print patient documents |
| **Pharmacist** | Medicine stock and bills |
| **Doctor** | View patients/appointments, write medical records, print consent/discharge documents |

---

## Daily work the system covers

1. **Patients** — register a person with only a **name required**; age, gender, phone and CNIC are optional. Each patient can also record a **relation** (son of / daughter of / wife of / husband of / father of / mother of / guardian of) with the relative's name, and a **home address**. They get an automatic file number (MRN) like `AMC-0007`. CNIC, when entered, is validated, searchable and auto-filled into documents.
2. **Doctors** — list doctors, their CNIC, OPD fee, hours, and **how they are paid**.
3. **Staff** — a directory of nurses, dispensers, lab technicians and support employees, with job title, salary and joining date. Staff can be added from the Staff page, from Salaries, or quickly from inside a bill when a nurse is missing.
4. **Visits, notes and stays (one page)** — book a visit with an automatic token; the visit **date and time are pre-filled with the real current time** (change only for back-dated entries), write the doctor's note on that visit (diagnosis, prescription, labs), and record a hospital stay from the same visit. There is no separate appointments, medical-notes or admissions page. The note is linked to its visit, and the admission is linked to the visit that caused it.
5. **Admissions (in-patient stays)** — from a visit, record the exact **entry** date/time and later the **exit** date/time on discharge. The system shows the current day for admitted patients and calculates total days/hours stayed. Ward, bed, doctor, expected days and notes are optional. Home shows who is admitted now; Patients shows an **Admitted · Day N** tag.
6. **Medical records** — diagnosis, prescription, labs and notes, saved with the visit (Admin and Doctor only).
7. **Pharmacy** — medicines, stock, buy/sale price, expiry, low-stock warning, and **profit on each sale** (revenue, cost and profit per bill, plus today and this-month totals) as well as stock value and expected profit on stock.
8. **Bills** - OPD, medicines, lab, procedures, and **normal services** such as injections or dressings; choose the doctor **or nurse/staff** who performed each service; collect payment; print two receipts. The **service list and prices are user-managed** (Admin can add, edit or delete services and their prices). Patient receipts use the official letterhead, show the amount in words, and carry a **QR code** that verifies the invoice (number, date, amount, status only) on a public verification page.
9. **Cash book** — every rupee in and out, with a running balance.
10. **Expenses** — rent, electricity, purchases, etc. (also appear in the cash book). Expenses are filed under **user-managed expense heads** (categories such as Utility, Maintenance, Supplies); Admin can add, rename and delete heads, and filter expenses by date and head.
11. **Salaries** — staff monthly pay, and doctor pay (see below). Each doctor or staff member has a **Payment history** view (from the Doctors, Staff or Salaries pages) showing every month and every individual payment — date, amount, month it was for, outstanding balance — with a print option.
12. **Reports** — a detailed **money report** for any date range or a single day: summary cards (cash in/out, net, bill income, pharmacy profit, discounts, taxes, cash in hand, unpaid), a day-by-day table, and breakdowns by expense head, income type, payment method, source and doctor, plus paid bills, expenses and a doctor-pay panel.
13. **Users & log** — login accounts and a short history of important actions.
14. **Documents** - print consent forms, discharge slips, medical certificates, referral and admission forms, billing estimates, HR letters and waste-management records. Every form uses the official Asalan Medical Complex letterhead with the monogram, address and a security watermark. A patient can be picked to fill the form automatically; admission and discharge dates are filled from the patient's stay. Every print is saved in a searchable **Document register** for later reprinting, with date/type/patient filters and a copy count.

---

## How doctors are paid (three types)

Set this on the **Doctors** page. The **Salaries** and **Reports** pages then calculate the due amount automatically from **paid** bills in that month.

### 1. Salary only (`SALARIED`)
- Doctor is paid a **fixed monthly salary**.
- Money from that doctor’s OPD and procedures **stays with the hospital**.
- Example: Dr Tehniyat — Rs 130,000 per month.

### 2. Commission only (`COMMISSION`)
- **No** monthly salary.
- Doctor is owed **a percentage** of their **paid** OPD + procedure bills that month.
- Example: Dr Adeela — 67% of her OPD and procedures.

### 3. Salary + Commission (`BOTH`)
- Doctor gets the **monthly salary plus** the **percentage** of paid OPD + procedures.
- Example: Rs 40,000 salary **and** 30% of their billed OPD/procedures.

**Staff** (nurses, sweepers, assistants) are always **salary only**.

Paying someone on the Salaries page:
- reduces “still to pay”
- writes a **SALARY** line in the cash book
- can be done in parts (partial pay)
- can print a **payslip** (salary, commission, extra, deductions)

Commission is counted only from **paid** invoices, and only from line items linked to that doctor (usually OPD and procedures). Pharmacy and lab on the same bill do not go to the doctor.

Staff are managed on the **Staff** page (Admin): add, edit or remove a nurse, dispenser or support employee, and set their monthly salary. Billing users can also quick-add a missing nurse from inside a bill; Admin fills in the salary afterwards.

---

## How money is recorded

- Patient pays a bill → cash book **Received**.
- Salary paid, expense entered, or stock purchased → cash book **Paid**.
- Opening cash is a setting (Admin). Closing balance = opening + all received − all paid.

There is no separate bank module. Cash / Card / Bank on a bill is only a label on the receipt.

---

## Technical shape (for the person who maintains it)

| Piece | Role |
|-------|------|
| `server.js` | HTTP server, login, permissions, SQLite database |
| `public/index.html` | Page layout and look |
| `public/app.js` | Screens and forms in the browser |
| `hospital.db` | All data (created on first run) |
| `start.bat` | Starts the server and opens the browser |
| `start-local.bat` | Same, but only this PC can open it (not the LAN) |
| `allow-firewall.bat` | Lets other office PCs reach port 3000 |

- No `npm install`. It uses Node’s built-in SQLite.
- First-time database is filled with sample doctors, staff, patients and bills so you can practise.
- The live system runs on Cloudflare over HTTPS; passwords are stored as PBKDF2 hashes, failed logins are rate-limited, and a full database backup is taken automatically every night (last 14 days kept).
- Changing the schema version inside `server.js` **rebuilds** the database and **erases** live data. Never do that on the production database.

---

## Related files

- **How staff should click through the screens:** `USER-MANUAL.md`
- **How to install on the hospital’s computer:** `SETUP-ON-CLIENT-PC.md`
