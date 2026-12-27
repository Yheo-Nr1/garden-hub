# Design

Extend the existing authenticated transport with history/list and history/events. Read pages and project conversations and logical replies in memory. Reuse the dashboard mail validation, receipt hashes and group snapshot handling. Give each send a deterministic command-and-recipient key, store only receipt metadata, and keep failed sends retryable. Keep the MCP mail store API intact. Use a stable configured state directory for enrollment rather than the code release directory.

## Test strategy
Use a fake identity and gateway or injected transport, temporary state directories, and repeated construction of the mail service to simulate restart. Assert request and reply projection, outage semantics, and absence of local body records. Exercise existing dashboard authentication tests and existing fan-out tests. Prove the acceptance gate and reject a deliberately permissive variant with gdp-wired.
