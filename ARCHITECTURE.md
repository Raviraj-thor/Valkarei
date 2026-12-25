# Valkarei CRM architecture
React 19, React Router, Tailwind and Lucide retain the Part 1 shell. Vite proxies /api to Express on 127.0.0.1:3001. The client restores its profile from GET /api/auth/me and displays separate unauthorized and access-denied states. UI visibility is advisory.

## Request flow
Express validates mutations against APP_ORIGIN plus the X-Valkarei header. Only same-origin browser clients are supported. Requests use JSON and Zod strict schemas. Login normalizes email before validation. Admin uses bcrypt cost 12, demo registration maps only the two allowed roles. Existing roles and names come from PostgreSQL. Sign-in attempts are limited per IP in process, with separate limits for password and demo traffic. The API returns safe profile fields, never password hashes or raw session identifiers in JSON.

A 32-byte random token travels only in an HttpOnly SameSite=Strict cookie. The database stores its SHA-256 digest with an absolute eight-hour expiry. Production sets Secure and uses a __Host- cookie. Logout deletes the session. Password changes and user access changes revoke all affected sessions. Expired sessions fail immediately and are pruned on successful login.

## Authorization
server/security.ts checks current session, active user and current role with each authenticated request. Effective permissions are seeded role grants intersected with the code allowlist. Apply requireAuth before requireRole and requirePermission. Admin receives all configured grants. Editor receives read, create and update. Viewer receives read. CRM routes reuse these grants.

| Method | Path | Access |
| --- | --- | --- |
| GET | /api/health | Public database connectivity |
| POST | /api/auth/login | Public, rate limited |
| GET | /api/auth/me | Authenticated |
| POST | /api/auth/logout | Authenticated |
| POST | /api/auth/change-password | Password Admin |
| GET | /api/admin/users and /api/admin/users/:id | Admin with users.manage |
| PATCH | /api/admin/users/:id/status and /api/admin/users/:id/role | Admin with users.manage |
| GET | /api/admin/audit-logs | Admin with audit.read |

## Database
Prisma maps User, Role, Permission, Session and AuditLog plus the preserved custom metadata and record models. The seed creates missing roles and a password administrator without overwriting an existing account. Login, logout, password and access changes commit together with audit events. Failed sign-ins can have null actors. The append-only application service records snapshots, request IDs and selected changes. Future callers must pass only non-secret change fields. There is no audit update or delete endpoint.

## Deployment boundaries
Local preview only. Before public deployment replace demos with verified identity, use HTTPS with NODE_ENV=production, an exact APP_ORIGIN, a least-privilege database account, managed secrets, backups and a shared limiter with trusted proxy settings. The Vite development proxy can group clients under one loopback IP. Database administrators retain direct write access. Audit retention and tamper-resistant archival are outside Part 2. The frontend build is separate from the Express process.


## Part 3 storage and endpoints
Migration 202612240002_core adds Lead, Account, Contact and Opportunity, all owned by User. Existing generic record and custom metadata tables remain untouched. An Account has Contacts and Opportunities. An Opportunity may have a primary Contact. Lead stores the three conversion target IDs. Optional account numbers are unique. Money uses Decimal(16,2) and close dates use PostgreSQL DATE. Deletions use restrictive foreign keys.

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| /api/leads | GET, POST | List and create leads |
| /api/accounts | GET, POST | List and create accounts |
| /api/contacts | GET, POST | List and create contacts |
| /api/opportunities | GET, POST | List and create opportunities |
| /api/{module}/:id | GET, PUT, DELETE | Detail, field updates and deletion for each collection above |
| /api/leads/:id/convert | POST | Convert qualified lead with optional accountId, contactId and opportunity containing name, amount and probability |
| /api/dashboard | GET | Counts, revenue and grouped totals |
| /api/owners | GET | Owner IDs, names and active flags |
| /api/demo | POST | Admin-only sample loader |

GET collections accept q, page, pageSize (1–100), sort, order (asc or desc), ownerId and matching picklist or relation fields. Leads support status, leadSource and rating. Opportunities support stage, type, leadSource, accountId and primaryContactId. Responses contain items, page, pageSize and total. Details and writes return a single record. POST creation returns 201 and deletion returns 204. Invalid inputs return 400, missing records 404 and conflicting links or concurrent writes 409. Browser mutations follow the origin and header rules above.

The shared field catalog in src/crmFields.ts drives form fields and server-side Zod allowlists. server/crm.ts applies permission middleware and constructs Prisma queries. server/records.ts validates ownership and relationship changes and calculates revenue. Serializable transactions pair writes with audit summaries and prevent partial or repeated conversion. On a concurrent write conflict refresh before retrying. The sample loader uses a separate transaction and one aggregate audit event. Audit entries contain the actor snapshot, action, request ID and record identity. Authentication secrets are excluded.

The existing authentication suite also runs server/crmChecks.ts against an isolated PostgreSQL database. tests/records.spec.ts exercises browser workflows. Existing role definitions, login, sessions and administration are shared across modules.

## Part 4 · Dynamic objects
Migration 202612240003_objects extends the existing empty metadata tables with configuration, timestamps, an object-scoped sequence, a record listing index and a JSONB GIN index. The four core Prisma models keep their typed handlers. The standard definitions in Object Manager are read-only projections. Each custom definition owns one protected name field and additional configurable fields. There is no data definition language executed during object creation.

server/objects.ts restricts configuration to ADMIN plus configuration.manage and checks field changes against existing JSONB. Object writes lock their definition row. Catalog plural changes serialize to prevent duplicate sidebar labels. server/definitions.ts validates configuration and record values with Zod. server/custom.ts uses current metadata for every write, locks the object during uniqueness and sequence allocation, and logs mutation summaries without raw custom values. The lock protocol applies to application writes. Direct database writes bypass application validation.

Read responses project only visible enabled fields. Lists use parameterized PostgreSQL JSONB expressions for sorting, filtering and substring search. Dynamic keys are bound as data. No user-supplied SQL fragments are used. CustomInput maps field kinds to native controls shared between default configuration and record entry. ObjectManager, ObjectEditor and CustomRecords reuse the existing router, dialog, tables and role-aware shell. The API contract and limits are in README.md.

## Part 5 · Relationships
Standard associations stay on their original typed foreign keys. src/relations.ts projects those protected definitions in Object Manager. Custom sources use Relationship (metadata and policy) and RecordLink (one child per definition and record pair). The target is one of four standard foreign keys or a custom CrmRecord foreign key. A check constraint requires exactly one target. Foreign keys prevent dangling references. A child deletion cascades only to link rows.

server/relationships.ts handles configuration, parent eligibility, collision checks and incoming lists. The custom object row lock serializes child writes with relationship definition changes. server/links.ts checks target membership, optionality and multiplicity, applies deletion policies and records audit snapshots. The service validates object membership and rules beyond the physical foreign keys. All writes must go through the application. Existing scalar values remain JSONB. Search uses parameterized expressions, fixed table names and indexed link columns.

src/Related.tsx shares pickers, relationship filters and paginated reverse lists. It uses the original collection APIs to retrieve each page. The detail routes retain their existing IDs. Selection and related actions link to existing forms. Roles determine visible actions and server permissions remain authoritative. Object metadata controls custom-source relationships. Native association changes remain under the core CRM handlers. See README.md for supported behavior and Master-Detail limitations.

## Workspace integration

Migration 202612240005_workspace extends the existing schema without a reset. RecentView associates the session user with a module and record ID. The workspace API resolves these references and audit events against current records before returning display summaries. Raw audit payloads remain separate from activity. Search uses live record data and custom metadata. Editor settings persist in PostgreSQL within fixed role limits. The API checks access on each request. Demo Engagements uses the same custom record and lookup storage as user objects.

## Part 6 — Page layout contract

PageLayout.objectKey is a standard module slug or CustomObject ID. PostgreSQL checks the assignment and the optional custom object foreign key. A unique nullable defaultFor must equal the active layout’s objectKey. LayoutSection positions and LayoutFieldPlacement keys are scoped to the parent. Composite foreign keys and cascades remove definition children only. The API derives order from arrays and uses one-based columns. link: prefixes dynamic relationship keys.

GET /api/layouts/effective/:key is available to record readers and returns sections or null for the built-in renderer. GET /api/layouts and GET /api/layouts/fields/:key require Admin configuration access. POST /api/layouts takes objectKey, name, active, isDefault and sections. Sections contain title, columns and fields. Fields contain key, label, column, visible, readOnly and required. PUT /api/layouts/:id replaces configuration with the current version instead of objectKey. POST /api/layouts/:id/clone takes name and version. DELETE /api/layouts/:id?version=N requires an inactive unassigned layout. Versions provide optimistic concurrency, not historical snapshots.

Serializable writes validate live metadata, replace ordered sections and audit changes atomically. Ordinary record writes check the effective required values inside their write transaction. Omitted values are preserved on edits. Label and display overrides do not mutate Object Manager. Preview stays local. Tests use valkarei_test.

## Part 7 — App Builder

BuilderPage keeps the mutable JSONB draft, version, target, actor references and optional unique assignment slot. BuilderRelease stores each activation snapshot with its publisher and timestamp. The migration adds a deferred composite foreign key from page ID and live version to the corresponding snapshot. Slots use HOME plus audience, RECORD or LIST plus object key, and APP plus page ID. Standard targets are checked module keys and custom targets reference CustomObject. State is derived from the active pointer and release history. Versions increment on mutations, including draft saves, assignment changes and restoration.

The builder router is mounted at /api/builder. All routes require an active session and records.read. GET /sources returns enabled object metadata and visible fields. GET /live returns validated live snapshots projected to the current user's audience and component visibility, including ancestor restrictions. GET /activity/:object/:id returns only event IDs, actions and timestamps for a verified record. Invalidated sources suppress the affected live page until repaired. The built-in pages remain available.

Management additionally requires ADMIN and configuration.manage. GET / and GET /:id load administration metadata. POST /preview validates a page without writing. POST / accepts page and optional activate. PUT /:id also takes version. POST /:id/activate assigns the saved draft. POST /:id/deactivate clears the assignment. POST /:id/clone takes version and name. POST /:id/restore takes version and release, restoring to draft only. DELETE /:id?version=N requires an unassigned page. Lifecycle writes and audit events share serializable transactions.

Components use stable UUIDs and parent UUIDs. Sibling order comes from array order. Strict Zod schemas and metadata checks constrain types, nesting, configuration and sources. The React renderer resolves only registered components and uses ordinary escaped text. Existing API authorization remains authoritative. The dashboard adds weighted open revenue. Opportunity lists accept aggregate=amount or aggregate=expectedRevenue over the same filtered results before pagination. No additional packages are required.
