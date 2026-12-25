# Valkarei CRM module guide

[Setup and demo](../README.md) · [Inventory](INVENTORY.md)

## CRM core
Use the sidebar to browse Leads, Accounts, Contacts and Opportunities. Select a name for details, related links and permitted actions. List search and filters run on the server. Sorting is available on column headings. Home groups leads by status and opportunities by stage. Select a group to view matching records. Figures use USD and refresh on navigation. Open value excludes both closed stages. Expected revenue rounds amount times probability divided by 100 to cents.

Admin can read and modify all records, assign owners, load samples and delete unreferenced records. Editor can read, create and edit records and convert qualified leads. Viewer has read-only access. Everyone shares a single workspace. Passwordless demo access is unsuitable for confidential records.

To convert, set a lead to Qualified, save, then select Convert. Leave the account or contact selection blank to create it from the lead, or search for existing records. An existing contact must be unassigned or belong to the selected account. An optional opportunity links to both records. Converted leads are read-only. Foreign keys prevent deletion of linked targets.

### Updating a Part 2 installation
Stop the API before regenerating Prisma Client on Windows. Start PostgreSQL, then run the following from the workspace. These commands preserve existing records.

```powershell
node local-db.mjs
npx prisma migrate deploy
npx prisma generate
npm run dev
```

For an external database skip the local helper. With system npm, use npm run dev. To test, run npm test and npm run e2e. These commands use valkarei_test and retain test fixtures there.

### Optional sample records
From Setup choose Load demo data, or use the following once in a separate terminal.

```powershell
npm run db:seed-demo
```

With system npm use npm run db:seed-demo. This requires a seeded active administrator. It inserts up to 25 leads, 10 accounts, 20 contacts and 12 opportunities. Each standard sample is marked demoData and has a stable unique demoKey. Repeat runs skip existing keys and may recreate missing samples. No existing records are overwritten or deleted. There is no automatic startup load or reset option.

See ARCHITECTURE.md for the API contract. Current limits include single-currency amounts, shared access across owners, no real-time push updates, and relationship search with pages of 25.


## Part 4 · Object Manager
Sign in as Admin and open Object Manager. The four standard CRM definitions show their fields and live counts. Their schema is read-only. Choose New Custom Object, enter singular and plural labels, review the suggested API name and select Next. Choose Text or Auto Number for the protected record name. Configure search, reports eligibility, navigation and enabled status. Save, then add fields and open View records.

API names start with a letter and contain letters, digits or underscores up to 48 characters. Names are normalized to lowercase and checked against reserved names. Keys and types are fixed after creation. The primary label can be renamed from Edit object. Plural labels are distinct for navigation. Disabled objects disappear from the catalog and reject record access. Objects with navigation turned off remain accessible in Custom Objects. Disabling or hiding a field preserves its values and excludes them from record responses and search.

### Fields
Text, Text Area, Long Text Area, Email, Phone, URL, Number (integer), Decimal, Currency (USD, two decimal places), Percent (0–100), Checkbox, Date, DateTime, Picklist, Multi-Select Picklist and Auto Number are supported. Picklist options are entered one per line. Checkbox false is a valid value. DateTime entry uses local time and stores a UTC timestamp. Auto Number is server-generated and read-only. Text uniqueness compares normalized stored values exactly. Email is lowercased. Checkbox, text areas and multi-select fields do not offer uniqueness.

Default values apply to new records. Adding a field with a default fills existing records. Enabling required or unique rules checks existing values and rejects incompatible changes. To add a required field to populated data, supply a valid default or fill an optional field before making it required. Use fictional records only, especially with passwordless demo accounts.

### Architecture and access
CustomObject, CustomField and CrmRecord retain the original Prisma relationships. PostgreSQL JSONB stores values keyed by validated API names. No dynamic tables or SQL identifiers are generated. Each metadata or record write is audited in the same transaction. The API verifies session and permissions on every operation.

| Route | Methods | Access |
| --- | --- | --- |
| /api/objects | GET, POST | Admin catalog and creation |
| /api/objects/:id | GET, PATCH | Admin detail and settings, including enabled |
| /api/objects/:id/fields | GET, POST | Admin field list and creation |
| /api/objects/:id/fields/:field | PATCH | Admin field changes, including enabled |
| /api/custom | GET | Enabled object directory |
| /api/custom/:id | GET | Enabled object and visible form fields |
| /api/custom/:id/records | GET, POST | List and create |
| /api/custom/:id/records/:record | GET, PUT, DELETE | Detail, update and delete |

Use object and record IDs in URLs. Record writes take a values object. PUT merges submitted keys and preserves protected values. GET lists support q, page, pageSize (1–100), sort, order, field and filter. Exact filters support checkbox and picklist values. Admin can configure objects and fields and perform all record operations. Editor can read, create and update. Viewer can only read. Custom records are shared across owners.

### Upgrade from Part 3 and verify
The local development migration has already been applied. On a different Part 3 installation stop the API first to release the Windows Prisma library, then run the following from the project root. The migration extends existing tables without a reset.

```powershell
node local-db.mjs
npx prisma migrate deploy
npx prisma generate
npm run build
npm run lint
npm test
npm run e2e
npm run dev
```

Skip local-db.mjs when using external PostgreSQL. The API and browser tests use valkarei_test and retain their fixtures.

### Limits
Allow reports makes enabled custom objects available to the report builder. Standard-object schema edits and destructive metadata deletion remain unavailable. Part 5 adds relationships below. Use disable to retire definitions. Each object supports 100 fields including the primary name, 100 options per picklist and a 256 KB request limit. Custom metadata changes that check or backfill existing records run synchronously. This is intended for portfolio-scale datasets. Other open windows refresh navigation when they regain focus. Built-in definitions have no editable creation or modification timestamps.


## Part 5 · Relationships

### Configure a relationship
1. Sign in as Admin and open Object Manager. Choose a custom object that will hold the reference, such as Installations.
2. Select New relationship. Choose Lookup or Master-Detail and select a standard or enabled custom target, such as Accounts.
3. Set a label and unique API name. Pick required or optional, decide whether multiple children may share a target, and choose a deletion policy. Review and save.
4. Use Edit to change the label, required flag, sharing and deletion rules. The source, target, API name and kind are fixed. Disabling hides the definition and preserves links and deletion rules. There is no destructive relationship removal endpoint.

To make a lookup required on an existing population, create it as optional, link each record, then turn on Required. A new Master-Detail requires an empty source. Required cycles and self-links are rejected. Standard definitions are protected and show counts for built-in associations.

### Link and find records
Open a custom record form. Search the picker, page through results and select a target. Select None to clear an optional reference. Open the saved record and click the target name. The parent shows incoming lists with counts, five-row pages, search where enabled and record links. Add related opens a form with the parent selected. Edit and Delete open the record-level dialogs. Delete still requires confirmation. Use Filter by relationship on lists for exact matches. Custom search also matches linked target names. Objects with search disabled can be browsed by page.

### Integrity and access
Lookup supports Restrict and, for optional links only, Set Null. Restrict blocks target deletion until references are resolved. Set Null deletes only the affected link rows, updates child modification times and logs each removal in the same transaction. Deleting a child removes its outgoing links. No setting cascades deletion to business records.

Master-Detail is a limited approximation. It requires an existing parent, permits reassignment to another valid parent and always restricts parent deletion. Disabling it pauses new child creation. There is no inherited ownership, row sharing, cascade deletion or roll-up engine. Children retain their own owners. The workspace still shares records across owners. Demo authentication remains unsuitable for confidential data.

Admin configures relationships and has record CRUD access. Editor can create, link, reparent and update records. Viewer can read, search and open related records. Only Admin may delete. Express checks sessions and permissions and validates target object membership. Disabled objects and disabled links are omitted from ordinary relationship views. Metadata and link changes share the existing append-only application audit service.

### API
Use the same cookies, origin and request headers as the other CRM routes. Source is a custom object ID for new definitions. Target is accounts, contacts, leads, opportunities or a custom object ID.

| Method and route | Purpose |
| --- | --- |
| GET /api/relationships/:source | Admin definitions and counts. Standard module keys return read-only built-ins. |
| POST /api/relationships/:source | Admin creates a definition. |
| PATCH /api/relationships/:source/:relationship | Admin changes label, required, enabled, multiple or policy. |
| GET /api/relationships/:target/:record/incoming | Accessible reverse list definitions. |
| GET /api/custom/:id | Includes enabled outgoing relationship definitions. |
| GET /api/custom/:id/records/:record | Includes links keyed by relationship API name with target ID and name. |
| POST /api/custom/:id/records and PUT /api/custom/:id/records/:record | Save values and links atomically. |
| GET /api/custom/:id/records | Filter by relation (definition ID) and related (target record ID). Supports q, sort, order, page and pageSize. |
| GET /api/contacts and GET /api/opportunities | Filter by accountId. Opportunities also support primaryContactId. |

Example definition and record payloads

```json
{"kind":"LOOKUP","target":"accounts","label":"Service account","key":"service_account","required":false,"enabled":true,"multiple":true,"policy":"SET_NULL"}
```

```json
{"values":{"name":"Installation A"},"links":{"service_account":"<existing account ID>"}}
```

Omit a link on update to leave it unchanged. Send null to clear it. For Master-Detail use MASTER_DETAIL, required true and RESTRICT. Native contact and opportunity links still use typed ID fields. Lead conversion owns the three converted target IDs. The existing standard detail API embeds at most ten children per collection. Use paged collection queries to retrieve the rest.

### Storage, migration and tests
The migration 202612240004_links adds Relationship and RecordLink alongside the existing JSONB engine. No existing records are rewritten. See ARCHITECTURE.md for transaction boundaries. On an older Part 4 installation stop the local API before regenerating the Prisma client, then run the following in PowerShell. Skip local-db.mjs if using external PostgreSQL.

```powershell
node local-db.mjs
npx prisma migrate deploy
npx prisma generate
npm run build
npm run lint
npm test
npm run e2e
npm run dev
```

Tests use valkarei_test. They include both the relationship checks and earlier regression suites.


## Integrated workspace

Migration 202612240005_workspace adds RecentView and demo metadata for custom objects and records. Use the migration and generation commands above before launching an older installation.

In Setup, an administrator can change Editor create and update access independently. GET /api/admin/permissions reads settings and PATCH /api/admin/permissions/EDITOR accepts boolean create and update settings. Role limits still apply. The server checks permissions on each request. Refocus or reload open tabs to refresh controls. User creation and permission changes are audited.

Setup → Load demo data and the demo CLI also create Demo Engagements with three fictional records linked to sample accounts through Client. POST /api/demo with {"includeCustom":true} requests this option. An empty object loads standard samples only. The custom loader skips an existing object to preserve changes, including deleted samples. Search for Warehouse rollout and follow Client to Aster Quay. Return Home to check Recent Records.

Authenticated GET /api/workspace/search?q= searches live standard records and enabled custom records using searchable fields, returning up to 20 matches. POST /api/workspace/views takes module and recordId. GET /api/workspace/recent returns up to six personal recent records and six accessible record changes. Activity covers creates, updates and conversions. Deleted records, authentication and administration events are excluded. Notifications are refreshed on demand. Tasks, Calendar and report builders remain planned.

## Part 6 — Page Layouts

After signing in as Admin open /page-layouts. Select a standard or enabled custom object and choose New layout. Required fields are added automatically. Drag fields or click a palette entry to add it to the selected section. Use the handles or arrow buttons for ordering. Select a field for its label, section, left/right column and overrides. A section must contain a visible field. Preview uses sample text and writes nothing.

Select Active and Default layout, then save. Reopen the object and use New, a record detail page and Edit. Active copies have no effect until made default. Use built-in removes the assignment. Deactivate before deleting. Cloning creates an inactive layout on the same object. Object assignment is fixed at creation to prevent invalid references. All roles use the default. Only administrators manage layouts.

Layout-required values are checked on ordinary record creates and edits. Read-only and visibility affect presentation, not API authorization or list/search access. Keep sensitive information protected separately. System ownership and timestamps, calculated revenue, related lists and the conversion wizard remain outside the canvas. Existing records are not backfilled. Newly mandatory fields appear automatically. Review the layout after changing field metadata. Reopen existing pages to pick up changes.

Migration 202612250006_layouts is additive. On upgrades install the locked dependencies, apply migrations and regenerate Prisma Client with the API stopped. Run the existing test and startup commands above. Drag-and-drop uses @dnd-kit/core. See ARCHITECTURE.md for the API.

## Part 7 — Lightning App Builder

Use the startup commands above. Sign in as Admin and open Lightning App Builder at /app-builder. On an older installation stop the local API before generating Prisma Client. Run npx prisma migrate deploy and npx prisma generate. Migration 202612260007_builder is additive.

1. Choose Create New Page, name the page and select its type. Record and List pages bind to a standard module or enabled custom object. That binding is fixed after creation.
2. Add a container, then select it to add nested components. Click a palette item or drag its grip to a target. Drop on a component to insert before it. Use Tree for selection and folding. Use the container dropdown and arrows for keyboard and touch editing.
3. Configure display labels, sources, fields, ordering, filters, page size and visibility where available. A List assignment needs a list or table for its own object. Record Details uses the existing Part 6 layout. Select a valid incoming relationship for Related Lists.
4. Use Preview to load current data without saving. Record previews select from up to 25 records. Desktop, tablet and mobile buttons change available width. Save Draft leaves the published version intact. Save As creates a new draft from unsaved work. Clone copies the saved draft.
5. Activate to publish and assign. Home supports All, Admin and Users (Editors and Viewers). Specific Home assignments take precedence over All. App pages appear in existing navigation at /apps/{id}. Record and List defaults appear on existing routes and retain the standard view toggle. Refresh other open tabs to pick up changes.
6. Restore a published version into the draft, then explicitly activate it to roll back. Deactivation removes the assignment. Confirmed deletion of an inactive page also removes its releases. Activation of a replacement retires the previous default. It is not automatically reactivated when a replacement is removed.

The canvas supports up to 70 components and six levels. Tables use the existing record APIs. Count KPIs use filtered totals, and Opportunities also support amount and expected revenue sums. Charts group by Lead status or Opportunity stage. The line connects categorical counts in legend order. Forecast shows weighted open revenue. Activity Timeline lists recent record audit actions. Notes and Tasks are unavailable. Record Selector opens a record. Filters and selectors do not broadcast across components. Text is plain text. No scripts or custom HTML are supported.

Run the normal backend and browser tests above. For the separate Windows persistence test, run node tests/builder-restart.mjs with Edge installed and ports 56439, 3199 and 5279 available. It uses a new loopback PostgreSQL cluster in a temporary directory, migrates it, publishes a Home page, saves a separate draft, restarts PostgreSQL and the API, checks the published KPI against live changes, then removes only its own test cluster.

## Part 8 · Flow Builder

Apply pending migrations with `npx prisma migrate deploy`, regenerate the client with `npx prisma generate` and run `npm run dev`. The API starts the worker. No extra service is needed for local tasks and notifications.

Open **Flow Builder** as Admin. Choose **New flow**, enter a name, and configure Start. For example, select Leads and CREATE, click Create Task, set Message to “Review incoming lead”, validate, and save and activate. Create a lead in the CRM. After the next worker tick, open Tasks as the creator and History as Admin. The App Builder Flow Inbox block is read-only.

- Click a palette item to insert after the selected node or drag it onto the canvas. Use the handles or Next and Otherwise selectors to reconnect. Every path needs an End or Failure. Decisions support two levels of grouping. In AND mode each group must satisfy all its conditions and any matching group passes. OR mode reverses the grouping.
- Enter literal values or single references such as `$record.company`, `$id`, `$user` (actor ID), `$today` (UTC), `$now` or `$var.result`. Get Record reads a single field by ID. Record references use the event snapshot for record triggers. Changed compares the old and new values on update. Actions never enqueue further flows.
- Deactivate before editing or archiving. Activation creates an immutable version. Deactivation cancels queued work. History shows the latest 100 runs. Admin can retry a failed non-email job twice while its release is active. Successful database actions and success history commit together. Failed jobs retain input for retry. Restrict database access accordingly. Never put credentials in a flow.
- Record jobs run with the initiating user's permissions. Manual and screen flows require a selected record. Admin may explicitly enable Editor execution. Each Screen asks for one input. Put screens before write actions. Viewer cannot run flows. Tasks and notifications go to the execution user.
- Scheduled flows run as the publishing Admin. Browser-local start time is stored as UTC. Zero minutes means once. Positive intervals are fixed elapsed minutes. Missed intervals coalesce. Each worker polls every two seconds, advances one due batch of up to 20 records, then claims up to 20 jobs. PostgreSQL locks and unique event keys coordinate workers. Interrupted running jobs are marked failed after a minute. A graph is limited to 50 nodes and execution uses a 10-second transaction timeout. Loops, subflows and record deletion are unavailable.
- Email is restricted to an Admin-only MANUAL flow with one Email action connected to End and no other writes. Configure FLOW_SMTP_HOST, FLOW_SMTP_USER, FLOW_SMTP_PASSWORD, FLOW_EMAIL_FROM and one fixed FLOW_EMAIL_TO in the API environment. It uses implicit TLS on port 465. SMTP acceptance does not guarantee inbox delivery. Mail cannot be rolled back. Verify delivery independently after any interruption. Email jobs cannot be retried.

### API and tests

Under `/api/flows`, Admin uses GET and POST at the root, PUT and DELETE at `/:id`, POST `/validate`, POST `/:id/clone`, `/:id/activate`, `/:id/deactivate`, GET `/:id/history` and POST `/runs/:id/retry`. Eligible users use GET `/available`, POST `/:id/step` and POST `/:id/run`. Reuse the submission UUID for repeated requests. GET `/items` and PATCH `/items/:id` are scoped to the signed-in user.

Run `npm test` and `npm run e2e` sequentially using the dedicated test database. On Windows x64 with Edge, run `node --import tsx tests/flow-restart.mjs` separately. It creates a temporary PostgreSQL cluster and restarts both database and API twice.

## Part 9 · Reports and advanced dashboards

With the local database running, run `npx prisma migrate deploy`, `npx prisma generate`, then `npm run dev`. Use Reports and Dashboards in the workspace. Existing Home and Lightning pages keep their assignments.

1. In Reports select **New report**. Choose Opportunities, select columns and pick Summary. Group by Stage and choose Sum of Amount. Choose Bar, set a name and preview the results. Admins can select an audience before saving.
2. Open Dashboards, create a Sales dashboard and add a Pipeline Summary and a Bar widget from that report. Drag a grip or use Earlier, choose widths, preview, activate and save. The default opens at /dashboards. A specific role default takes precedence over All. Select Back to manage dashboards.
3. Refresh to recalculate. Pipeline excludes Closed Won and Closed Lost. Conversion is the percentage of filtered leads having status Converted. Recent Records uses creation date. Report tables show the first eight result rows. Chart widgets use the saved report's grouping and measure.
4. Use Run for paginated results, then Export CSV. Export includes the full filtered result table, not just the current page. Text starting with spreadsheet formula markers is prefixed with an apostrophe. No XLSX provider is installed.

Admin manages reports and dashboards. Editors with record creation rights can create private reports and clone accessible definitions. Editing their private reports also requires update rights. Viewers can run and export shared reports and open active assigned dashboards. Private reports are visible to their creator and administrators. Share a report with the dashboard audience before assigning it. Remove widget references before deleting a report.

Data comes from the four standard objects or enabled custom objects with Allow reports. Only enabled visible custom fields are selectable. Joined is a flat one-hop lookup projection with one row per source record. It supports standard account, primary contact and lead conversion references plus enabled custom lookups. Independent blocks and child collections are unavailable. Summary uses up to two grouping dimensions. Matrix pivots the second dimension. Group order follows first occurrence in sorted input. Date presets use UTC, Monday weeks and inclusive custom end dates. In and Not In use comma-separated values. Widget filters further restrict the report using AND.

The API uses validated Prisma queries and bounded server-side processing. It refuses sources exceeding 5,000 records before filtering. Limits include 24 detail fields, 20 report filters, 40 matrix columns, 100 plotted points, 12 widgets and 8 MB CSV output. A dashboard refresh shares source data across widgets within one transaction. There is no background polling.

API under /api/analytics
- GET / returns the catalog, saved reports, recent views and dashboards.
- POST /preview, /reports, /reports/:id/run and /reports/:id/csv preview, save, run and export.
- POST /boards saves configuration, assignment and default status. POST /dashboard accepts a saved ID or an admin preview definition.
- DELETE /reports/:id and /boards/:id require the saved version. Updates send ID and version. Clones save as new definitions.

Run `npm test`, `npm run e2e` and, separately on Windows with Edge, `node --import tsx tests/analytics-restart.mjs`. The restart test creates a disposable PostgreSQL cluster.
