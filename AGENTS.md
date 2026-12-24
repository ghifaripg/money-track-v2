# Personal Tracker
Read docs/IMPLEMENTATION_STATUS.md and docs/ARCHITECTURE.md before editing.
Preserve local records across upgrades. Never send financial data off-device or log it.
Keep all calculations in domain modules. Test ledger changes including both sides of transfers. Validate incoming records and references before atomic commit. Use civil dates in the configured zone and safe integer minor units.
Run npm run check, npm test, npm run build and npm run e2e before delivery. Verify mobile screenshots. Document gaps and distinguish simulation from hardware tests.
Our Wallet uses only explicitly approved shared fields. Keep private journals local. Verify server authorization, replay, both sides of movements and revocation with synthetic records. Do not apply production SQL automatically.
