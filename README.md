# Paytrail

**A local-first lifetime career & work income tracker — zero dependencies, zero cloud, 100% yours.**

Track every salary, freelance invoice, consulting retainer, bonus, and side-project payout in one clean dashboard. Built for anyone who wants full control over their income sources, work types, currencies, and exchange rates without spreadsheets or subscriptions.

---

## Quick Start (Under 1 Minute)

**Requirement:** [Node.js](https://nodejs.org/) v18 or newer (no `npm install` needed).

### Option A — Download ZIP (Easiest)
1. Click the green **`<> Code`** button above → **Download ZIP**.
2. Extract the folder anywhere on your PC.
3. Run it:
   - **Windows:** Double-click `start.bat`
   - **Mac / Linux:** Open Terminal inside the folder and run `node server.mjs` (or `./start.sh`)
4. Your browser will open at `http://127.0.0.1:3456`.

### Option B — Clone with Git
```bash
git clone https://github.com/Heisenberg06969/paytrail.git
cd paytrail
node server.mjs
```
Then open `http://127.0.0.1:3456` in your browser.

---

## Features

- **Fully Customizable Options:** Add, rename, recolor, or remove your own **Income Sources**, **Work Types**, and **Currencies** (with custom exchange rates).
- **Multi-Profile Support:** Switch between separate ledgers or click **`+ Profile`** to create a clean workspace for another person on the same PC.
- **Gross & Net Toggle:** Switch between gross earnings and net take-home (after taxes/platform fees) across the entire dashboard.
- **Interactive Analytics:** Stacked timeline charts (Yearly / Monthly, grouped by Source or Work Type), source share bars, and goal milestones.
- **Past Job Range Backfill:** Generate monthly or lump-sum historical entries for past jobs or retainers in seconds.
- **Local JSON Persistence & Backups:** Saves automatically to `data/ledger.json` (git-ignored) with one-click JSON backup, clean template export, and filtered CSV export.

---

## Privacy & Data

Paytrail runs **100% locally** on `127.0.0.1:3456`. Your financial entries are stored only on your own machine inside the `data/` directory (which is excluded from Git via `.gitignore`).
