# eco-legal-digital-twin

A small, dependency-free JavaScript service for maintaining an auditable operational projection of legal matters. It tracks matter state, parties, jurisdiction, docket identifiers, deadlines, filing references, holds, and versioned history.

## Run and validate

Requires Node.js 20 or later.

```sh
npm ci
npm run lint
npm test
npm run build
npm start
```

The server listens on `127.0.0.1:4173`. Set `PORT` to change the port and `ECO_DATA_DIR` to select the JSON persistence directory.

## API

- `GET /health`
- `GET /matters`
- `POST /matters`
- `GET /matters/{id}`
- `POST /matters/{id}/events`

Create a matter:

```json
{
  "id": "matter-2026-001",
  "title": "Northwind v. Contoso",
  "jurisdiction": "Example County",
  "docketNumber": "CV-2026-001",
  "parties": [
    { "name": "Northwind", "role": "claimant" },
    { "name": "Contoso", "role": "respondent" }
  ]
}
```

Append an event such as `{"type":"status.changed","status":"active"}`. Supported events are `status.changed`, `hold.placed`, `hold.released`, `deadline.added`, and `filing.recorded`. Each successful change increments the matter version and adds an audit-history item. Active holds prevent filing records; a closed matter cannot be reopened.

## Design and scope

See [architecture](docs/architecture.md) and the [project page](docs/index.html). This is an administrative recordkeeping prototype, not legal advice or a court filing service. Do not store real client information without adding authentication, authorization, encryption, retention controls, backups, and appropriate security review.
