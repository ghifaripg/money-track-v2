# Implementation status

Version 0.2.0 adds the recurring plan system and a calendar based on the supplied five-second video. The reference was reviewed at half-second intervals and then more closely around the page turn. The video and service artwork are not distributed with the app.

| Phase | Evidence and remaining work |
| --- | --- |
| 0 · Planning | Repository inspection, conventions, architecture, roadmap and test plan written. Video review completed in Phase 2. |
| 1 · Foundation | Implemented onboarding, local journal, PIN or unencrypted setup, wallets, categories, transactions, transfers, adjustments, refunds, history, filtering, duplicate, undo, dashboard, period selection, privacy and navigation. Main flows exercised in both browser engines. English only. Archive, duplicate, all filter combinations, PIN changes and some preference controls still need dedicated regression cases. |
| 2 · Calendar and recurring | Implemented the reversible sheet turn, monthly totals, sortable agenda, day view, service badges, payday, trial and ledger indicators. Recurring income and expenses support daily, weekly, biweekly, monthly, quarterly, yearly, custom day and multi-month schedules with end dates, automatic catch-up, manual posting, skip, pause/resume, cancellation, trial conversion, sharing, reimbursements, price history, estimates and reminders. Device checks remain open. |
| 3 · Planning | Payday periods, salary countdown, expected amount and basic category insights implemented. Pending budgets, savings, installments, Recharts trends, expanded reports and recap. |
| 4 · Protection and portability | Encrypted local vault, retry delay, lock controls, optional encrypted JSON and validated replacement implemented. Added in-app backup reminders and next-event calendar export. Pending CSV workflows and device-qualified passkey integration. |
| 5 · PWA | Manifest, icons, app shell, safe areas, themes, reduced motion, persistence request and update prompt implemented. Pending installed iPhone checks, update simulation and broader accessibility checks. |
| 6 · QA | Foundation checks pass. Full release gate remains open. |

## Verified locally

- npm run check passed TypeScript and ESLint.
- npm test passed 17 tests across two files.
- npm run build passed and generated a service worker with 13 precache entries. Rollup discarded two unrecognized purity annotations inside Zod.
- npm run e2e passed all 12 runs, six per engine. Inspected light, dark and mid-turn calendar screenshots with test records. Browser download events and generated .ics text were checked. Offline reload and offline posting passed in both engines.
- npm audit reported zero known findings with the locked dependency tree. Workbox uses an explicit glob override. Retest service worker generation when updating dependencies.

## Limits

The app has no production deployment or physical iPhone verification. Keep an independent encrypted backup. The app cannot recover a lost secret. Browser timers can be suspended. Recurring processing needs an unlocked, open journal. Paused rules skip elapsed dates on resume. Editing the price changes unposted occurrences including overdue ones. Deleting a posted charge does not reset its schedule.

A narrow calendar can have cells below 44 px wide. Locking or a newer write from another tab can discard unsaved form edits. The full snapshot and in-memory scans limit practical history size. Version 1 journal migration is tested. Independent security review remains outstanding. See TESTING.md.

The recurring installment type currently schedules an expense. Phase 3 will add the distinct principal, fee, down payment and payoff model. A shared trial requires the same first and renewal total. Once a plan has advanced, change its cadence by cancelling and replacing it. Price history is dated on edit. Reminder export is a snapshot of the next eligible event per plan with optional trial and personal events. Alarms and Apple Calendar import need device verification.

## Next phase

Implement planning models, starting with the savings allocation acceptance case and budget thresholds. Preserve the financial distinction between debt settlement, a new expense and earmarking existing cash. Add a schema 2 upgrade fixture and expand the clean-instance restore test.

