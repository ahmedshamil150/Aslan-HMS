# hospitalmanagmentsystem

Local demo Hospital Management System for **Alsalan Hospital** (Node.js 24 + built-in SQLite, zero npm dependencies).

## Run

```
node server.js
```

or double-click `start.bat` — then open http://localhost:3000

## Login

- `admin` / `admin123`
- `reception` / `reception123`

## Features

- Dashboard (stats, recent appointments, revenue in PKR)
- Patients (CRUD + search)
- Doctors (CRUD)
- Appointments (book, complete, cancel)
- Billing (create bills, mark paid)

Data is stored in `hospital.db` (SQLite, auto-created & seeded). Delete it to reset demo data.
