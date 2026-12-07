# Asalan Medical Center — Hospital Management System

Local hospital software (Node.js + SQLite). No internet and no `npm install`.

## Start

For the normal shared setup, double-click `start.bat`. It starts the server on
the local network and opens the browser. To keep the system on one PC only,
double-click `start-local.bat`. `start-LAN.bat` is an explicit LAN option.

Or run:

```
node server.js
```

Then open http://localhost:3000

The black server window must remain open. Other computers use
`http://MAIN-PC-IP:3000` and must be on the same network.

First-time logins (change these on the client PC): `admin` / `admin123`, `reception` / `reception123`, `pharmacy` / `pharmacy123`, `doctor` / `doctor123`

## Doctor pay types

Each doctor is **salary only**, **commission only**, or **salary + commission**. Set this on the Doctors page. Salaries and Reports calculate the due amount from that choice.

## Documents

- **[PROJECT-OVERVIEW.md](PROJECT-OVERVIEW.md)** — what the system is and how it is built
- **[USER-MANUAL.md](USER-MANUAL.md)** — how staff use every screen
- **[SETUP-ON-CLIENT-PC.md](SETUP-ON-CLIENT-PC.md)** — install on the hospital computer

Keep the database and startup files together. No `npm install` is required;
Node.js 22.5 or newer is required when using the system-installed runtime.
