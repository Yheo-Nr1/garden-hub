# Intent: Mesh-backed dashboard chat

Issue: rfcclub/garden-hub#262 (orca:approved).

## Problem
Dashboard chat duplicates message text in local mail and Mesh, so history and delivery can disagree.

## Desired Outcome
The dashboard obtains conversation history and delivery evidence from its own Mesh identity and sends directly to Mesh without storing chat text locally. A restart reconstructs the same threads. An unavailable Mesh is disclosed as a failure.

## Constraints
Preserve dashboard access checks, command retry semantics, and existing MCP mail tools. Local metadata may hold hashes, identifiers and group snapshots. Do not deploy as part of implementation.

## Success Criteria
- History reads and accepted sends do not create local chat body records.
- Logical replies appear once and threads survive reconstruction.
- Unavailable history and refused sends fail visibly.
- Stable command and endpoint identities survive restart.

## Intent Approval
Status: APPROVED
Approved by: issue approval label
