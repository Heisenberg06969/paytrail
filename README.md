# Earned — Lifetime Professional Earnings Ledger

A clean, local-first lifetime earnings tracker with zero external dependencies. Track salaries, freelance invoices, consulting, bonuses, and side-project payouts with multi-currency conversion, customizable income sources, work types, and multi-profile support.

## Features
- **Fully Customizable Options:** Add, rename, recolor, or remove your own **Income Sources**, **Work Types**, and **Currencies** (with custom exchange rates).
- **Multi-Profile Support:** Switch between separate ledgers or create clean profiles for different people on the same machine.
- **Timeline & Source Analytics:** Interactive stacked bar charts (Yearly / Monthly, by Source or Work Type), lifetime goal progress, and milestones.
- **Bulk Backfill:** Quickly generate past monthly salary/retainer ranges.
- **Local JSON Persistence + Backups:** Automatically saves to `data/ledger.json` (excluded from Git) with full JSON & filtered CSV export.

## Quick Setup
Requires **Node.js v18+** (no `npm install` needed).

1. Clone or download this repository:
   ```bash
   git clone <your-repo-url>
   cd lifetime-earnings-tracker
   ```
2. Start the app:
   - **Windows:** Double-click `start.bat` (starts the server and opens your browser).
   - **Mac / Linux / Terminal:**
     ```bash
     node server.mjs
     ```
3. Open `http://127.0.0.1:3456` in your browser.

On first launch, the app automatically creates a clean `data/ledger.json` with generic starter options that you can customize under **Customize Options** and **Settings & Backup**.
