# Verification

Run npm run check, npm test, npm run build and npm run e2e in order. The production suite uses Chromium at 402 × 874 and WebKit at 320 × 700 in dark mode with reduced motion. It also checks horizontal overflow at 768 and 1440 px. Playwright stores screenshots under test-results. Browser fixtures are created only in isolated test contexts.

## Coverage

- Vitest checks integer parsing, formatting, transfers, expenses, debt, card payments, linked refunds, adjustments, income, cycles, monthly anchors, missed charges, pauses, manual payments, reminders and duplicate processing.
- Fake IndexedDB checks creation, replacement, deletion, stale revisions, encryption, wrong secrets, backup round-trip and broken references. React Testing Library checks amount masking and accessible form errors.
- Each browser runs six scenarios covering setup, two wallets, posting, editing, deleting, undo, monthly automatic posting, calendar navigation, analytics, privacy, offline writes and reload, locking and encrypted export/restore, larger layouts, category creation, reconciliation, search, refund and wallet edits.

## Financial acceptance

Scenarios 1–5 and 7 have automated assertions. Scenario 6 awaits savings allocations. Scenario 8 has partial coverage for the current schema. Full acceptance requires budgets, savings and clean-instance testing of the expanded schema. Legacy journal fixtures verify schema 1 migration, including encrypted payloads and preserved cursor positions.

## Phase 2 coverage

Domain tests exercise short months, annual leap-day recovery, interval generation, inclusive end dates, explicit posting modes, missed charges, recurring income, free trials, estimate rounding, shared allocations, linked reimbursements, price changes and encrypted restore. Calendar export tests verify escaping, exclusions and alarm offsets. Playwright uses isolated test-only service names, prices, icons and colors. It checks calendar navigation and event details, recurring actions, shared history and trial conversion. A simulated swipe checks gesture logic. It cannot establish the feel of a physical swipe.

## Physical iPhone checklist

- [ ] Deploy over stable HTTPS, install in Safari, launch standalone and check the icon and safe areas.
- [ ] Use disposable wallets and test number keyboards, long names, IDR and fractional amounts. Rotate with a sheet open.
- [ ] Check VoiceOver order, Dynamic Type, light and dark mode, reduced motion, swipe direction and month selection.
- [ ] Post transfers and card refunds, then check calendar totals and history.
- [ ] Force quit and relaunch offline, post an expense and verify it again after restart.
- [ ] Confirm catch-up after crossing midnight in Jakarta. Reopen repeatedly and confirm one charge.
- [ ] Check trial warnings and the first charge. Import a disposable .ics file and verify alarms, date handling and re-export behavior.
- [ ] Test a wrong PIN, retry delay, manual lock, inactivity lock, background resume and PIN change.
- [ ] Export to Files, restore on a clean protected instance, compare all records and try a corrupted file.
- [ ] Test a new deployment while editing a transaction. Defer the update, save, then update.
- [ ] Exercise storage denial and quota failure with disposable records. Verify no partial saves.

No physical device, independent security audit or full accessibility conformance review was performed.
