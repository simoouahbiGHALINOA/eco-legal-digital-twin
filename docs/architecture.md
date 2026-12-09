# Matter digital twin architecture

## Purpose and boundary

This service maintains an operational projection of a legal matter: its parties, jurisdiction, docket identifier, status, deadlines, filings, active holds, version, and append-only change history. It records facts supplied by an operator; it does not interpret law, recommend legal strategy, calculate legal deadlines, or submit documents to a court.

## Components

- `src/domain.mjs` validates matter creation and applies typed, deterministic events.
- `src/server.mjs` exposes a small HTTP API and delegates all state changes to the domain module.
- A JSON file store writes a complete snapshot through a temporary sibling file and atomic rename. Set `ECO_DATA_DIR` to choose the persistence directory.
- `test/server.test.mjs` exercises domain invariants and the HTTP surface with an isolated in-memory store.

## State and invariants

New matters begin in `intake`. Permitted transitions are `intake -> active | on_hold | closed`, `active -> on_hold | closed`, and `on_hold -> active | closed`; `closed` is terminal. A hold moves an open matter to `on_hold`. Filing records can be added only to an active matter with no holds. Every accepted event increments `version`, updates `updatedAt`, and appends an audit entry. Deadlines are stored as supplied ISO timestamps; no date is calculated or treated as legal advice.

## HTTP interface

- `GET /health`
- `GET /matters` and `POST /matters`
- `GET /matters/{id}`
- `POST /matters/{id}/events` with `status.changed`, `hold.placed`, `hold.released`, `deadline.added`, or `filing.recorded`

The service is intentionally a bounded local prototype. Authentication, authorization, encryption at rest, multi-user concurrency control, backup, and court integrations must be provided before handling real confidential or regulated records.
