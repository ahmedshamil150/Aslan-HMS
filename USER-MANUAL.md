# Asalan Medical Center — User manual

This guide is for reception, pharmacy, doctors and the administrator. You use the system in a web browser (Chrome, Edge, etc.).

Open: **http://localhost:3000** on the main computer, or **http://MAIN-PC-IP:3000** on other office devices.

---

## 1. Sign in

1. Type your username and password.
2. Click **Sign In**.
3. The menu is on the **left**. You only see the pages allowed for your job.

Use the username and password given to you by the administrator. The menu is on the **left**, and you only see the pages allowed for your job. Ask the administrator to reset your password from **Users → Edit** if you forget it.

Click **Logout** (top right) when you finish.

---

## 2. Home (start here)

The Home page gives you the easiest way to start. Click one of the large
action buttons:

- **Register patient** - create a new patient file (only the name is required).
- **New visit** — choose a patient and doctor; the token is automatic.
- **Admit patient** — record the date and time a patient enters the hospital (for a stay of one or more days).
- **Make a bill** — prepare a bill and print a receipt after payment.
- **Print a document** — consent forms, discharge slip, certificates and letters.
- **Visits & notes** — one page for visits, the doctor's medical note and hospital stays.
- **Open pharmacy** — check stock and sell medicine.
- **Staff** — manage nurses, dispensers and other employees (admin).
- **Pay staff** — record salaries and doctor commission (admin).

Simple flow: **Register patient → New visit → Write note → Make a bill**. If the patient stays in the hospital, click **Admit** on their visit, then **Discharge** when they leave.

You only see buttons allowed for your job. The small boxes below show the most
important current numbers.

---

## 3. Patient files (front desk / admin)

**New patient**
1. Click **+ Register Patient**.
2. Enter the **full name** (only this is required). Age, gender, phone, CNIC and history are optional but useful.
3. **Relation** — choose how the patient is related to the person named next to it: **Son of, Daughter of, Wife of, Husband of, Father of, Mother of, Guardian of**. Type their name in the **Relation name** box (for example *Wife of — Muhammad Aslam*).
4. **Address** — optional home / postal address.
5. Click **Save**. The system gives an MRN (file number), for example `AMC-0007`.

**Find a patient** — type name, MRN, **CNIC** or phone in the search box.

The patient’s **CNIC**, **relation** and **address** are shown in the patient list and the history window, and are filled automatically into documents where they belong. Only the name is compulsory; leave any other field blank if you do not have it.

**Buttons**
- **History** — past visits, records, hospital stays and bills.
- **Admit** — record a hospital stay (entry). If the patient is already admitted, this shows **Stay** and their current day instead.
- **Forms** — opens Documents with this patient already filled in.
- **Edit** — change details.
- **Bill** — start a bill for this patient.
- **Delete** — removes the patient and their related records. Use only if it was a mistake.

A patient who is staying in the hospital shows a yellow **Admitted · Day N** tag under their name.

---

## 4. Doctors (everyone can view; only admin can add/edit)

Each doctor has:
- Name, specialization, license, **CNIC**, hours
- **OPD fee** charged to the patient
- **How they are paid** (admin sets this)

### The three pay types (very important)

| Choice | What the doctor receives | What the hospital keeps |
|--------|--------------------------|-------------------------|
| **Salary only** | Fixed monthly salary | All of that doctor’s OPD and procedure income |
| **Commission only** | A % of their **paid** OPD + procedure bills | The remaining % |
| **Salary + Commission** | Monthly salary **plus** that % | The remaining % of OPD/procedures |

When you **Add** or **Edit** a doctor:
1. Choose how they are paid.
2. For salary types, fill **Monthly salary**.
3. For commission types, fill **Doctor's share %** (for example 67).
4. For salary + commission, fill **both**.
5. Save.

The blue box on the Doctors page explains the same thing. “Still to pay” is what Salaries should pay them this month (minus anything already paid).

---

## 5. Visits & medical notes (front desk / doctor / admin)

This is now **one page** for the whole patient flow: visit, doctor's note and hospital stay. There is no separate Visits, Medical notes or Admissions page.

**Start a visit**

1. Open **Visits** and click **+ New visit**.
2. Leave **Patient** as **+ New patient** and enter the name (required). CNIC, age, gender and phone are optional. The system creates the patient file and appointment together.
3. Or select an existing patient from the same dropdown.
4. Choose the doctor. The **date and time are already filled with the current time** — you only change them if the visit is being recorded for a different time. Click **Save visit**. A token is given automatically.

On the visit row:
- **+ Note / Notes** — the doctor writes diagnosis and prescription. The note is saved **with that visit**, so it appears in the patient's history and in the notes list below.
- **Bill OPD** — opens a bill with that doctor’s OPD fee already filled.
- **Done** — after the doctor has seen the patient.
- **Cancel** — if they did not come.
- **Admit** — if the patient must stay in the hospital. The admission is linked to this visit.

**Medical notes list**

Below the visits, doctors and admin can see every saved note with its visit token, diagnosis, prescription and labs. Click **+ New note** to write a note without opening a visit, or click **+ Note** on a visit to link it automatically.

Reception and pharmacy cannot see medical notes.

### Hospital stays — entry and exit

Use this when a patient stays in the hospital (admitted), even for a few days.

**Record entry (admit)**

1. Click **Admit** on the patient's visit (best), or **Admit patient** on Home, or **Admit** next to the patient on Patient files.
2. Type part of the name, MRN or phone in **Find patient** to narrow the list, then choose the patient.
3. Check **Entry date & time** — it is already set to the visit time. Change it if the patient came earlier.
4. Optionally enter expected days, ward, room/bed, doctor and the reason.
5. Click **Save entry / Admit**.

The patient now shows **Admitted · Day 1** on Patients, Home and the visit row.

**Record exit (discharge)**

1. Open **Visits**. Everyone currently admitted is in the **Hospital stays** section with the entry time and current day.
2. Click **Discharge** on the patient’s row.
3. Check **Exit date & time** — it is already set to now. Change it if the patient left earlier.
4. Add exit notes if you wish, then click **Discharge (save exit)**.
5. The system calculates the total days and hours stayed. Open the **Discharged** tab to see past stays.

To correct a wrong time, click **Edit**. Delete is available only to Admin. The hospital **Admission Record** and **Discharge Slip** buttons fill the patient details and entry/exit dates automatically. Only Admin and Front desk can admit or discharge; doctors can view.

---

## 6. Medical notes (inside Visits)

There is no separate Medical notes page. Open **Visits** and use either:
- **+ Note** next to a visit — links the note to that visit and fills the patient and doctor.
- **+ New note** in the notes section — for a note not tied to a visit.

Write diagnosis, prescription, labs and treatment notes, then save. Reception cannot add or see medical notes.

---

## 7. Pharmacy

- **+ Add medicine** — name, stock, buy price, sale price, expiry.
- **+ Stock** — when a new purchase arrives (this can also record a purchase in the cash book).
- **Sell** — starts a patient bill with that medicine.

A red stock number means it is at or below the reorder level.

**Profit summary** (at the top of the Pharmacy page):
- **Stock value (cost)** — what the medicine currently in stock cost the hospital.
- **Expected profit on stock** — sale value minus cost if all current stock is sold.
- **Medicine profit this month** — profit from medicines actually sold on **Paid** bills this month.
- **Medicine sales this month** — medicine income on those bills.

The monthly figures use the medicine’s current purchase price, so they are a close estimate.

---

## 8. Billing

Typical OPD visit:
1. Patient is registered.
2. Appointment is booked.
3. Click **Bill** (or **+ Make bill** and add lines yourself).
4. Add medicines or extra items if needed.
5. Save the bill (it starts as **Unpaid**).
6. Click **Pay** when you collect money.
7. Click **Receipts** → **Print both copies**.
   - First copy: for the **patient** — hospital letterhead, itemised charges, total in words and a **QR code**.
   - Second copy: **hospital** — shows if the doctor gets a commission share on that bill, plus pharmacy margin.
   - Scanning the QR code opens a verification page showing only the invoice number, date, amount and status. Patient details are never shown.

**Salary-only** doctors: the internal copy shows doctor share as zero (hospital keeps the OPD).
**Commission** and **salary + commission** doctors: doctor share = bill amount × their %.

Only **Paid** bills count toward commission for the month.

### Services without a doctor (injection, dressing, BP check)

Some patients come only for a small service, such as a **tetanus injection**, and a **nurse** gives it — no doctor visit is needed.

1. Click **Service / injection** on the Home page, or **+ Make bill** on Billing.
2. Choose the patient.
3. Under **Quick service**, pick the service (for example *Tetanus Injection*). The description and price are filled in; you can change the price.
4. Under **Performed by**, choose the **doctor or the nurse/staff member** who did it. Staff and nurses are listed in the **Staff / Nurse** group.
5. If the nurse is not in the list yet, open **+ Add nurse / staff member** inside the same bill, type their name and job title, and click **Add & select**. They are saved to Staff and chosen as the performer.
6. Save, then **Pay** when you collect the money.

Staff records are managed on the **Staff** page (Admin). You can also add staff from **Salaries → + Add staff**. Set the monthly salary there; names added during billing start with salary 0 and can be completed later. The performer’s name is printed on the receipt as “By …”.

**Managing services and prices (Admin)**

The **Quick service** list is yours to control. On **Billing**, click **Manage services** (Admin only):
- **+ Add service** — type the name and the price, then save. It appears in the Quick service list straight away.
- **Edit** — change a service name or its price at any time. New bills use the new price; old bills keep their original amounts.
- **Delete** — remove a service you no longer offer.
- The default list (Tetanus Injection, Dressing, BP check, etc.) can be edited or replaced as you like. You can still type a one-off price on a bill without saving a service.

---

## 9. Documents (print forms and letters)

This page prints the hospital’s common forms. Choose a document on the left,
fill the fields, then click **Print / Save PDF**. Every form is printed on the
official **Asalan Medical Complex letterhead** with the hospital monogram,
address and a light security watermark.

**Consent forms**
- General treatment consent
- Surgery / procedure consent
- Anaesthesia consent
- Blood transfusion consent

**Patient documents**
- Discharge slip
- Medical certificate (sickness, fitness, fit to resume duty)
- Referral letter
- Admission record

**Other documents**
- Billing / estimate format (add or remove charges, total is calculated)
- Staff appointment letter
- Experience certificate
- Waste handover record
- Waste segregation checklist
- Waste officer notification
- Waste committee meeting minutes

Tips:
- Select a **patient** at the top to fill their name, MRN, age, gender, contact and blood group automatically.
- Select a **doctor** to fill the doctor name on clinical forms.
- Use **Reset fields** to start the selected form again.
- Use your browser’s print dialog to print on paper or choose **Save as PDF**.
- Admin can click **Letterhead** to set the address, phone and email printed at the bottom of every document. The official logo and hospital name are built in.

### Document register (reprint an old copy)

Every time you click **Print / Save PDF**, the exact document is saved in the
**Register**. Click **Register** at the top of the Documents page to see it.

- Filter by **From / To** date, **Document type**, or search by patient name, reference or user.
- Click **Reprint** to print another copy or save it as a PDF again. The **Copies** count increases each time.
- Admin can **Delete** a register entry. Deleting an entry does not change the patient’s file, bills or medical notes.
- The register keeps the document exactly as it was printed, even if the patient’s details or the letterhead are changed later.
- Staff with Documents access (Admin, Front desk, Doctor) can use the register.

---

## 10. Cash book (admin)

This is the money diary. Filter by date. Closing balance is cash in hand.

Use **+ Manual entry** only for things that are not a bill, expense or salary.

---

## 11. Expenses (admin)

Rent, electricity, supplies, etc. Saving an expense also writes a “Paid” line in the cash book.

**Expense heads (categories)**

An **expense head** is the category an expense is filed under (for example *Utility*, *Maintenance*, *Supplies*, *Pharmacy Procurement*, *Doctor Commission Payouts*, *Salaries*, *Other*). The system starts with sensible defaults.

- Click **Manage heads** on the Expenses page (Admin) to **+ Add head**, **Edit** (rename) or **Delete** a head.
- When you save an expense, choose its **head** from the dropdown; the amount and date are required.
- You can still type notes for the specific bill (for example “K-Electric November”).
- A head that is already used by an expense cannot be deleted until those expenses are changed or removed, so history stays accurate.

**Filtering expenses**

Use the **From / To** date boxes and the **head** filter at the top to see only the expenses you need. The page shows the total for the filtered list and a total for each head.

---

## 12. Salaries (admin)

Pick the month at the top.

Each row is a doctor or a staff member.

- **Due** for staff = monthly salary.
- **Due** for doctors = salary and/or commission, according to their type (see section 4). Commission uses **this month’s paid OPD + procedures**.

To pay:
1. Click **Pay**.
2. Amount is already filled with what is still remaining. You may pay less (part payment).
3. Extra / overtime and deductions are optional.
4. **Record payment**.

**Payslip** prints salary, commission, extra and deductions.

**Payment history (every detail)**

Click **History** on a salary row — or **Payment history** next to a doctor on the **Doctors** page, or next to a staff member on the **Staff** page — to open that person's full pay record:

- their pay type, salary / commission %, CNIC, joining date, OPD fee and this month's due and paid;
- a **month-by-month** table showing due, extra, deductions, paid, remaining, status and the last date paid;
- **every individual payment** ever recorded, with the date, the month it was for, the amount and the description.

This is the place to check exactly how much someone was paid, when, and for which month. Click **Print** to keep a copy.

**+ Add staff** is for nurses, assistants, sweepers and similar (not doctors). Doctors are added on the Doctors page.

### Staff page (admin)

The **Staff** page lists every nurse, dispenser, lab technician, admin worker and support employee with their job title, monthly salary and joining date.

- **+ New staff** adds a person.
- **Edit** changes the name, job title, salary or joining date.
- **Delete** removes the person; their salary payment records are removed too, and old bills keep their amounts but no longer show that performer.
- The search box filters by name or job title.

Only Admin can open the Staff page. Reception and other billing users can still add a missing nurse quickly from inside a bill with **+ Add nurse / staff member**; the salary is filled in later by Admin.

---

## 13. Reports (admin)

The **Reports** page is the money report. Pick any date range with **From / To**, or use a one-click preset:

- **Today**, **Yesterday**, **This week**, **This month**, **Last month**
- For a single day (the **one-day money report**), set **From** and **To** to the same date — the report then covers just that day.

The report shows:

- **Summary cards** — money in (cash received), money out (expenses paid), net cash for the range, bill income, pharmacy profit, discounts and taxes, plus the current **cash in hand** and any **unpaid** bills.
- **Day-by-day table** — cash in, cash out, bill income, number of bills, expenses and net for each day in the range.
- **Breakdowns** — by expense **head**, by bill/income **type**, by **payment method**, by **source**, and by **doctor**.
- **Paid bills and expenses lists** for the selected range, so you can check every entry.
- **Doctor pay panel** for the month — pay type, formula, OPD/procedures, due, paid and remaining, to confirm commission doctors are paid correctly.

Use the range filters to answer questions like “how much did we collect in cash on Tuesday?” or “what did we spend on utilities this month?”

---

## 14. Users & log (admin)

- **+ Add user** — new login (Admin, Receptionist, Pharmacist, or Doctor). CNIC is required for every login account.
- **Edit** — change the name, role or CNIC, or type a new password to reset it. A reset signs that user out of other devices.
- Delete a user if they leave (you cannot delete yourself; there must be at least one Admin).
- The activity log shows logins, payments and deletions.
- **Database & automatic backups** — shows where the live data is stored and how many rows/tables exist. A full backup runs automatically every night at 01:30; **Run backup now** makes an extra copy immediately.
- **Delete all data** — wipes patients, visits, notes, admissions, bills, medicines, staff, salaries and expenses to start fresh. Login accounts are kept. Type `DELETE` to confirm; run a backup first if the data may be needed.

---

## 15. If something goes wrong

| Problem | What to try |
|---------|-------------|
| Page will not open | The black window (`start.bat`) must stay open. |
| Every page says **"failed to fetch"** or a red banner says **"Cannot reach the HMS server"** | The server has stopped. Close the browser tab, run `start.bat` again, and keep the black window open. If `start.bat` says *Port 3000 is already in use*, the system is already running — just open `http://localhost:3000`. |
| `start.bat` closes immediately | Read the message in the window. *Port 3000 is already in use* means another copy is running; close the other window first. |
| Other PC cannot connect | Same Wi‑Fi; use the IPv4 address shown in `start.bat`; run `allow-firewall.bat` as Administrator once. |
| Wrong salary amount | Check the doctor’s pay type and % on Doctors, then check that bills are **Paid** and linked to that doctor. |
| Lost data | Restore a copy of `hospital.db` (see the setup guide). Do **not** delete `hospital.db` unless you want to wipe everything. |

Keep this window **open** while the hospital is using the system. Closing it stops the program for everyone.
