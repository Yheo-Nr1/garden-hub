## ADDED Requirements

### Requirement: Mesh-backed history
Dashboard chat SHALL project history from the authenticated Mesh endpoint.

#### Scenario: History after restart
- **WHEN** history contains a request, its reply event and a routed reply copy
- **THEN** the same thread contains one logical reply after reconstruction, without local message text.

#### Scenario: Unavailable history
- **WHEN** history cannot be read
- **THEN** the dashboard reports unavailability rather than an empty successful list.

### Requirement: Mesh-backed send
Dashboard chat SHALL send through its own Mesh identity with stable command identities.

#### Scenario: Send and retry
- **WHEN** an accepted command is retried after restart
- **THEN** the same receipt is returned and no local chat body is written.

#### Scenario: Failed send
- **WHEN** Mesh refuses or is unavailable
- **THEN** the dashboard does not claim acceptance.
