# Valkarei CRM • Portfolio release review

This is an independent Salesforce-inspired portfolio project for educational and demonstration purposes. It is not affiliated with or endorsed by Salesforce.

Scope is one local workspace using fictional data. This review covers the existing application and does not establish production readiness, regulatory compliance, Salesforce parity or security certification.

[Rehearsal](DEMO.md) · [Implementation index](INVENTORY.md) · [Setup and screenshots](../README.md)

## Module assessment

Complete means the bounded core workflow passed. Partial means material scope remains intentionally limited. API names below are relative to /api. See the implementation index for every path, registry entry and test case.

| Part | Status | Verified workflow | API and storage | Evidence and boundaries |
|---|---|---|---|---|
| 1 Foundation | Partial | Landing page, sign-in, Home, launcher, search, recent activity, tabs and protected navigation | workspace, dashboard, RecentView | workspace and integration specs. Calendar, Cases, Campaigns and Form Builder are labeled Planned. Tasks shows flow-generated work. |
| 2 Authentication and permissions | Complete for demo | Admin password, role checks, session restoration, expiry, revocation, editor permissions, audit events | auth, admin, admin/permissions, User, Role, Permission, Session, AuditLog | auth.test, workspaceChecks and module denial tests. Demo identity is unverified. |
| 3 Core CRM | Complete | Four-object CRUD, filters, related lists, conversion, summary metrics | leads, accounts, contacts, opportunities, owners, dashboard, demo and matching Prisma models | crmChecks and records.spec. No tenant or owner-based row isolation. |
| 4 Object Manager | Complete for supported types | Metadata creation, visible fields, validation, record writes and reload | objects, custom, CustomObject, CustomField, CrmRecord | objectChecks and objects.spec. Sixteen field kinds. Standard schemas are fixed. |
| 5 Relationships | Complete for supported links | Lookup, master-detail, related actions and deletion policies | relationships, Relationship, RecordLink, native foreign keys | linkChecks, relationships.spec and release rehearsal. Custom sources use configured targets. |
| 6 Page Layouts | Complete for supported layouts | Sections, field order, required/read-only settings, default assignment, form and detail rendering | layouts, PageLayout, LayoutSection, LayoutFieldPlacement | layoutChecks, layouts.spec and restart rehearsal. Layout visibility is presentation, not a field security policy. |
| 7 Lightning App Builder | Complete for registered components | Tree, drag, preview, publishing, assignments, record and list rendering, draft restoration | builder, BuilderPage, BuilderRelease | builderChecks, builder.spec and builder-restart. 36 registered blocks and constrained audiences. |
| 8 Flow Builder | Partial | Triggered writes, decisions, task and notification persistence, screens, scheduling, history and rollback | flows, Flow, FlowVersion, FlowSchedule, FlowExecution, FlowItem | flowChecks, flows.spec, flow-restart and rehearsal. No loops, deletes or subflows. External delivery unverified. |
| 9 Analytics | Partial | Grouped reports, matrix, bounded lookups, charting, CSV, dashboard assignment and refresh | analytics, Report, ReportView, Dashboard, DashboardWidget | analyticsChecks, analytics.spec, analytics-restart and rehearsal. One-level joins and manual refresh. No XLSX or favorites. |

## Integration and data integrity

- Two consecutive demo seeds in a new, temporary PostgreSQL cluster yielded 25 leads, 10 accounts, 20 contacts, 12 opportunities, three custom records, one custom object, two fields, one relationship and three links on each pass. The script checks counts. The implementation uses stable demo keys, duplicate skipping and a guard against replacing custom metadata.
- The rehearsal created a lead, qualified and converted it, checked the new account, contact and opportunity links and verified a repeat conversion returned 409 without changing counts. A custom Delivery record pointed to that account. The published layout retained its required and read-only flags after API and database restart.
- A queued decision processed an eight-unit delivery, changed it to ten and created exactly one task. Its history had one completed job. The grouped lookup report returned Northwind Studio with ten units. A five-widget dashboard agreed with an independent Prisma sum for open pipeline.
- The three existing restart scripts separately exercised draft versus published pages, queue recovery, history, persisted report definitions, dashboard defaults and a live metric change. Each used its own disposable database. The development cluster was never reset or seeded.
- All nine applied migration checksums matched the local SQL files. Both the development and rehearsal checks found 57 validated foreign keys, no missing references in 53 explicit Prisma relations, no malformed custom links and no converted lead missing an account or contact. These are targeted consistency checks. They do not prove every possible business invariant.
- Pre/post fingerprints of ordered development rows matched across the CRM and tracked metadata. No original record deletion or mutation was detected. Development layouts and App Builder pages were empty at baseline, so populated versions were tested in isolation.

## Authorization and API review

The implementation index enumerates 101 distinct registered method and path pairs across Express routers. The inventory asserts exact pair uniqueness. No exhaustive route-overlap or all-input status proof was performed.

- Public operations are health and login. Other application routers use authentication middleware. Standard and custom reads require records.read. Creation and updates check their grants. Record deletion and administrative functions have additional restrictions. The editor grant ceiling allows only read, create and update. Admin may disable editor writes.
- Admin-only configuration protects object management, layout writes, page management and flow metadata. Effective layouts and published pages have reader endpoints. Viewer cannot execute flows. Editors can explicitly run enabled manual or screen flows. Flow items are scoped to the signed-in user. Admin manages dashboard assignment. Analytics checks the audience, report metadata, visible fields and object reporting eligibility before queries and CSV export.
- Passwords use bcrypt. Sessions use random tokens with SHA-256 digests stored in PostgreSQL, eight-hour expiry and an active-user check. The cookie is HttpOnly and SameSite Strict, with Secure and the host prefix in production mode. Login and password changes have in-process rate limits. Origin equality and the X-Valkarei header are required for mutations. Responses use no-store and a request ID.
- Zod validates structured payloads. The API uses Prisma operations, parameterized locking queries and explicit element and component registries. The frontend uses React text rendering. No direct HTML injection helper, dynamic evaluation call or admin environment reference was found in the frontend source scan. There is no general file upload feature. CSV checks covered formula neutralization. These observations are bounded code and functional checks.
- Existing tests exercise 400, 401, 403, 404 and 409 outcomes, role changes, account status, session invalidation and audit changes. Generic request failure logging uses a request ID and error identifier. Audits can contain names, email snapshots and business metadata. Failed flow inputs are retained for retry. Treat these tables as sensitive.
- CRM lists use server-side search, sorting and pagination. Reports cap source size before in-memory filtering and aggregation. Dashboard widgets share source queries during one refresh. Analytics refresh is manual. Flow workers poll every two seconds with 20-row batches and sequential job execution. Inbox polling runs while mounted. No multi-user stress test was performed.

## Local performance

Windows, Edge, development Vite proxy, Express and temporary PostgreSQL on the same machine. Five sequential authenticated samples per operation, including response decoding. 2,500 synthetic leads were added only to the temporary cluster, giving 2,526 leads total. The report and export selected 2,500. Results varied between runs. This is a local observation, without a production latency target.

| Operation | Median ms | Range ms |
|---|---:|---:|
| 100-lead API page | 42 | 39–46 |
| Home metrics | 31 | 31–37 |
| Five-widget refresh | 390 | 342–419 |
| Filtered report | 342 | 302–345 |
| CSV export, 2,500 data rows | 345 | 308–423 |

A browser navigation to the lead list through visibility of the 100th row took 865 ms in the final rehearsal. The CSV contained 2,501 lines including the heading. A preceding rehearsal was faster. These checks do not quantify maximum throughput.

## Release fixes and test boundaries

- Reproduced a 19-pixel chart height caused by an inherited global SVG icon rule. The chart selector now uses automatic height. The regression check requires both dashboard plots to exceed 100 pixels in the desktop capture.
- Reproduced truncated lead filters on a 375-pixel screen. A 145-pixel flex basis now wraps the controls. The rehearsal checks at least four filters, each at least 140 pixels wide, and checks document width on eight routes.
- Session restoration previously repeated the sign-in toast on every reload. The app now enables it only after explicit login. The rehearsal checks that it is absent after reload.
- Git previously ignored the main environment file but missed .env.local and other variants. Expanded the ignore rules, retained the example file, and checked representative paths. This checkout contained zero tracked files and zero commits at inspection. No publication, commit, tag or external deployment was performed.
- No existing tests were weakened. The new rehearsal initially used a custom lookup key in a report instead of the relationship ID supplied in the reporting catalog. The API rejected the invalid field. The corrected fixture uses the returned ID and verifies the resulting group and sum.

## Final verification ledger

| Suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Vitest, server | 76 | 0 | 0 |
| Playwright, Edge | 20 | 0 | 0 |
| Existing regression cases | 96 | 0 | 0 |
| Separate scripts with real API and PostgreSQL restarts | 4 | 0 | 0 |

The server count includes three pure checks (custom field normalization, condition evaluation and UTC date boundaries) and 73 integration cases. Playwright is the frontend test layer. No standalone frontend unit runner exists. There are 93 integration or end-to-end cases within the 96 when counting the 73 server integrations and 20 browser workflows together. The four executable scripts are counted separately because each contains many assertions. The read-only integrity script and source inventory generator also completed independently.

- Prisma validation and migration status passed. Nine migrations were current and deployed from scratch in the disposable cluster. No new migration was needed.
- TypeScript passed with noUnusedLocals and noUnusedParameters. ESLint and the production build returned zero. Playwright started the Express API process, Vite and browser against the dedicated test database. The release rehearsal independently verified database health, login and UI rendering.
- The first 20-case run passed. After UI corrections, a concurrent run timed out at the Flow editor, with 19 passing. The unchanged full suite rerun without a concurrent build passed all 20 including that case. The reason for the timeout is unconfirmed. No retries were added to the test configuration.
- Standalone checks were builder-restart.mjs, flow-restart.mjs, analytics-restart.mjs and release.mjs. The final release rehearsal checks mobile width on Home, Leads, Dashboards, Reports, Flow Builder, Page Layouts, App Builder and Object Manager. It also verifies the launcher opens on Enter, keeps Tab focus in the dialog and closes on Escape. It asserts there were no uncaught browser page errors during the measured workflows.

- During the deliberate API stop Vite logged a socket hang-up on one in-flight /api/workspace/recent request. The post-restart checks passed. This is a disruptive restart test, without a zero-downtime guarantee.

**Decision.** Accept for a supervised local portfolio demo on the tested configuration with the limitations below. No public release, hardening sign-off or general reliability guarantee is implied.

## Remaining issues and release conditions

| Severity | Finding | Handling |
|---|---|---|
| Critical | No blocker identified for a supervised local fictional-data presentation. | This does not establish absence of defects. |
| High outside demo | Passwordless Editor and Viewer roles have unverified identities. Editor can write when granted, all users share data, and there is no tenant isolation or general field-level access policy. | Keep local and fictional. Require verified identities and enforce data isolation before considering real use. |
| High for sharing | The review took place before the first commit. Local database files, logs and environment files are private. | Review the intended tracked file set before distributing. Do not share a raw workspace archive. |
| Medium | Concurrent browser run timed out once at the saved Flow canvas. The underlying cause was not established. | Keep the original timeout, disclose the rerun and avoid competing heavy builds during demonstrations. |
| Medium | Login limits are process-local. Metadata lists can grow without pagination and most authenticated operations have no per-user throttling. Authentication and generic errors use different messages, some rate-limit and unknown-route responses may differ from JSON. | Bound usage. No claim of comprehensive API contract or concurrency verification. |
| Medium | Report queries process up to 5,000 source records on the server. Widget and catalog reads can still be expensive. CSV is capped at 8 MB. | Use the documented limits. Larger installations would need query pushdown, paging and operational monitoring. |
| Medium | No tested SMTP provider. Database rollback cannot recall a sent email. Failure payloads, audit identity snapshots and demo session data need retention controls before broader use. | Leave SMTP unset. Do not store confidential data. |
| Medium | Incomplete accessibility and device coverage. Screen reader behavior, exhaustive keyboard traversal, every button and all mobile authoring interactions have not been certified. | Present builders on desktop. Use horizontal scrolling for narrow tables. |
| Low | Calendar, Campaigns, Cases and Form Builder remain planned. Tasks is an automation inbox. Joined reports use parent lookups only. Dashboard defaults open in Dashboards. | Use the implemented demo path. |
| Low | Some chart labels are shortened, dashboard refresh is manual, and the optional restart checks are Windows/Edge specific. | Use the report table for full labels. Follow the Windows verification instructions. |

The review included dependency and import inspection, strict unused-symbol checks and lint, without a dependency advisory scan. Shared record write validation, API calls and the common modal were retained. Separate builder controls, per-module error adapters and repeated restart fixtures remain maintainability costs. No speculative removal of features or dependencies was performed. The project was not deployed, penetration tested or production certified.
