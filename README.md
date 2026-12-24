# Personal Tracker

A local finance journal built with React, TypeScript, Vite, Tailwind CSS, React Router, Motion, Lucide, Dexie, Zustand, React Hook Form, Zod, date-fns and Workbox. Personal works offline without a backend, bank connection or account. Version 2.0 adds optional Our Wallet collaboration. See the [setup and rollback guide](docs/OUR_WALLET_MIGRATION_PLAN.md) and [release limitations](docs/OUR_WALLET_IMPLEMENTATION_STATUS.md). The original 0.2 baseline covers the foundation, calendar and recurring plans, plus selected later features. See [implementation status](docs/IMPLEMENTATION_STATUS.md) before using it for real records.

## Run locally

Use Node 24 or 26 with npm. The verified environment used Node 26.15.1 on Windows. In PowerShell use npm.cmd and npx.cmd if script execution is restricted.

```sh
npm ci
npm run dev
```

Use the printed local URL. Development mode does not install the offline shell. For a production preview and tests run the following from the project root.

```sh
npm run check
npm test
npm run build
npx playwright install chromium webkit
npm run e2e
npm audit
npm run preview
```

Playwright uses port 4174. Stop unrelated servers there before running the suite. The production preview can choose another port when busy. Each origin has separate records. Use one stable origin for real use.

## Deploy and install

Import the source into a Vercel project with the Vite preset, npm ci, npm run build and dist as output. Alternatively serve only dist at the root of a stable HTTPS origin. No environment secrets or database service are required. Keep sw.js and index.html revalidating when configuring caching. Avoid third-party scripts on the same origin.

In iPhone Safari open the HTTPS site. From Share, select Add to Home Screen, enable Open as Web App where available and tap Add. See [Apple's installation guide](https://support.apple.com/en-my/guide/iphone/iphea86e5236/27/ios/27). Open the installed app online first. Verify airplane-mode relaunch with disposable records before relying on offline access. Installation on physical hardware remains unverified.

## Your first journal

Choose a name, currency, appearance, time zone and payday. English is the only language. Enter opening balances as of the earliest date you intend to track. Enter card debt as a positive amount in the opening debt field. A card repayment is a transfer to the card. For reconciliation, enter a signed balance including a minus sign for debt. Refunds start from the original expense. For an older transaction, move the wallet opening date back first.

The home balance is current. The period selector changes posted flows and activity. Currency selection keeps separate totals. The eye masks amounts visually. It does not encrypt data. Use Settings for protection, wallet and category settings, history and recovery.

## Protect and restore data

Personal records stay in this browser's IndexedDB. Only approved snapshots and joint entries are shared in Our Wallet. Clearing site data, uninstalling, storage eviction or changing domains can make them unavailable. A persistence request may be denied. Use a long PIN from initial setup. Without a PIN the journal is stored in clear text. A short PIN is vulnerable to offline guessing. There is no reset, cloud sync or recovery service for the private journal.

Use **Settings → Export a backup**, enter and repeat a separate strong password and save the JSON outside this origin. Blank passwords produce readable JSON after a warning. Confirm the file was saved. The displayed export date records a download request only. Test recovery on a separate origin before replacing any records.

Use **Restore a backup** on the welcome screen or in Settings, select the JSON, supply its password, inspect the counts and confirm replacement. Restore replaces all records in one commit. It keeps the destination device's encryption mode. On a fresh installation set up an empty PIN-protected journal first to avoid writing plaintext. A backup never contains the PIN or the device key. Current restore limit is 30 MB.

See [architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN_SYSTEM.md) and [testing](docs/TESTING.md).

## Recurring payments and the calendar

Open Recurring → Add payment. Choose the plan type, wallet, schedule, recording mode and optional lead time. Manual plans wait for Post due. Automatic plans catch up when unlocked and open. Reminder plans never post. Pausing skips elapsed dates when resumed. Edits affect unposted charges, including overdue ones. Once a date is processed, create a replacement plan to change the schedule frequency or first date.

For free trials enter the expiration and first charge dates separately. A trial becomes a paid posting only through explicit posting or authorized automatic recording. Shared plans use your actual payment as the expense. Enter custom shares separated by semicolons with your portion first. Record reimbursements from the dated outstanding balance in plan details. A shared trial currently requires its first total to match the renewal total.

Use Calendar arrows, horizontal swipes or the month picker to browse. The large figure totals remaining expenses for the displayed month. Select a day to see scheduled and posted items separately. Service icons work offline and no external logos are fetched.

Recurring → Reminders → Export calendar reminders creates a readable .ics file containing the next upcoming event per enabled plan in the selected currency, upcoming trial ends and enabled personal reminders. Open the file in Apple Calendar and review before adding. Calendar sync can expose service names. Alarm behavior depends on the importing app. Re-export or edit previously imported events after changes. The tracker does not send background push alerts. Change payday and backup timing in Settings → Preferences → More preferences.
