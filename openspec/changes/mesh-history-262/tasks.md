# Implementation plan

### Task 1: Authenticated history RPC (SC-2, SC-3)
- [x] RED: add tests in tools/ghub-mesh-history.test.mjs for paginated history and RPC failure. Run `node --test tools/ghub-mesh-history.test.mjs` and observe assertion failures.
- [x] GREEN: in tools/ghub-mesh-transport.mjs add `historyPage(after, limit)` and `historyEvents(conversationId)` using ensureSession and the existing JSON call, requiring matching response and valid page shape. Rerun tests.

### Task 2: History projection (SC-1, SC-2, SC-3)
- [x] RED: in tools/ghub-mesh-history.test.mjs assert one logical reply from duplicated history, same thread on restart, no local message files, and outage rejection. Run `node --test tools/ghub-mesh-history.test.mjs`.
- [x] GREEN: implement in tools/ghub-dashboard-mail.mjs and tools/ghub-mesh-history.mjs. Project message records from paginated history plus events, deduplicate logical IDs, use metadata-only thread links and pass projected records to current pagination. Await the async read in tools/ghub-dashboard.mjs. Rerun the regression.

### Task 3: Direct send (SC-1, SC-3, SC-4)
- [x] RED: assert direct Mesh send writes no local body, retries use one stable message key, refusal returns failure, and restart projects the accepted message. Run `node --test tools/ghub-mesh-history.test.mjs`.
- [x] GREEN: in tools/ghub-dashboard-mail.mjs send via meshTransport before receipt creation; persist a deterministic per-command/recipient key and payload hash; preserve group claims; derive thread identity from conversation metadata. In tools/ghub-dashboard.mjs pass the stable process working directory or explicit enrollment cwd. Rerun regressions.
- [x] Formal: in tools/ghub-mesh-history-rules.ts prove accepted iff Mesh returned an accepted conversation; add denied and allow-all cases to tests/fixtures/gdp and scripts/test-gdp-wired.sh. Run `bash scripts/test-gdp-wired.sh`.

### Task 4: Verify (SC-1, SC-2, SC-3, SC-4)
- [ ] Run `npm test`, `orca verify mesh-history-262`, and `orca gate-code mesh-history-262` with actual test evidence. Run publish guard before publishing draft. Preserve any non-pass gate result for review.

### Review follow-up
- [x] RED/GREEN: identical overlapping history rows deduplicate; conflicting rows fail closed.
- [x] RED/GREEN: a continuously advancing walk fails at 100 pages.
- [x] Pin the persisted positive reply sequence contract and document the history read limits.
