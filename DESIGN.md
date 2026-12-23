# Relay architecture and engineering decisions

Relay answers a narrow workplace question. Which access can a person request, under which rules, and who can take the next step? The scenario uses fictional organizations and policies. No external account is provisioned.

## Request path

```mermaid
flowchart TD
  UI["Conversation and request UI"] --> M{"Runtime"}
  M -->|Pages| D["Synthetic identity in tab"]
  M -->|Local| A["Loopback API and session token"]
  A --> T["Resolve identity and load organization"]
  D --> P["Shared policy engine"]
  T --> P
  P --> S["Scope active documents by organization and role"]
  S --> C{"One applicable duration?"}
  C -->|Missing or conflicting| H["Explain and stop"]
  C -->|Yes| R["Cited policy answer"]
  R --> L["Optional local source selection"]
  L --> Q["Validate IDs and display exact excerpts"]
  R --> F["Separate human draft action"]
  F --> G["Submit to manager"]
  G --> V["Independent decision"]
```

The public simulator ships **all fictional policies** to the browser. Its role picker is a teaching tool. A visitor can read the fixture in the source. Use the Node runtime to inspect the server-side boundary. The local server serves the UI but denies the policy module and database as static files.

## Source selection

1. Identify the application from a small catalog. Recognize a limited set of follow-up phrases using the user's latest topic. Multiple application names trigger clarification.
2. Scope records by organization, role and active status. Collect product guidance and the organization's general approval standard. A product with no applicable terms receives no sources.
3. Compare structured maximum durations. Harbor's two active Figma records specify 30 and 14 days. The engine surfaces both, asks for resolution and withholds the draft. A conversational claim cannot resolve the conflict.
4. Construct the answer from allowed records. For an optional model-assisted answer, send only the question and allowed IDs and passages to a loopback Ollama endpoint. A valid response selects supplied IDs. The UI displays the corresponding original wording. Unknown or duplicate IDs, invalid JSON, errors and timeouts fall back to rules.
5. Require a separate user action for every change. Model output has no path to the request commands. The list of relevant sources does not establish that the underlying policy is accurate.

This is structured retrieval for a small curated catalog. It avoids embedding calls and limits the model's context. It does not perform open-ended document search, guarantee semantic relevance or measure cost savings.

## Workflow and invariants

```mermaid
stateDiagram-v2
  [*] --> Draft: Requester saves
  Draft --> Cancelled: Requester cancels
  Draft --> Pending: Requester submits
  Pending --> Approved: Independent manager approves
  Pending --> Returned: Independent manager returns
  Approved --> [*]
  Returned --> [*]
  Cancelled --> [*]
```

- The client sends a message ID, duration and justification. The engine derives the organization, product and upper limit. It rejects a stale answer, fractional days and a second open request for the same product and owner.
- The owner alone sees drafts and cancellations. Submitted requests become visible to managers in the same organization. Managers cannot approve their own requests. Only a pending request can receive a decision.
- Submitting and approving both recheck the applicable limit. Returned and cancelled requests are terminal. Start a fresh request to revise one.
- An approval records the manager's decision. There is no identity provider or provisioning connector.

## API and storage

Run `node server.mjs` locally. Use the printed origin exactly. The server binds to IPv4 loopback and accepts its own browser origin. Each startup generates new demo tokens. The terminal operator can see all five, so this remains a development setup.

| Interface | Purpose |
| --- | --- |
| GET /session | Load the authenticated profile, conversation, visible requests and recent activity |
| POST /session | Send a JSON command with an Authorization bearer token. The limit is 8 KiB. |
| ask, clear, feedback | Ask a question, clear this user's messages or rate a visible message |
| draft, submit, cancel | Start from a supported answer and control the owner's draft |
| approve, return | Record an independent manager decision |

The API uses a SQLite row per organization and a revision number. Each command reads a snapshot and writes only if the revision is unchanged. A competing write returns HTTP 409. Refresh before retrying. This is easy to inspect for a small prototype but causes unrelated commands in a busy organization to contend.

Conversation history keeps 20 messages per identity. Activity shows the last 20 successful actions by that identity. Events contain operation, actor, reference ID, UTC timestamp and engine elapsed time. That measurement includes optional model selection and excludes transport and storage. Messages and business reasons are persisted as plaintext locally. Clearing chat does not delete requests or events. The activity list is not an immutable audit log.

## Verification and deployment

[Node tests](relay.test.mjs) cover permissions, conflicting policies, fallback, stale drafts, duplicate decisions, cross-organization boundaries, SQLite restart and concurrent writes. [Browser checks](demo.py) exercise the static simulator on desktop and check narrow-screen overflow. The [workflow](.github/workflows/relay.yml) builds the site from four explicitly selected source files plus generated media. It does not publish local tokens, server state or the SQLite file.

For real enterprise use, replace the token demo with organization-managed authentication, map approval authority to reporting lines, isolate tenants at the storage layer, validate policy ownership and effective dates, and add retention, monitoring and independent model evaluation. Never put real employee data in this demo.
