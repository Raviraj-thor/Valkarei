# Valkarei implementation index

Generate with `node --import tsx tests/inventory.mjs` from the project root. See [release review](RELEASE.md) for authorization and scope.

## Browser paths (23)

- `/` Sign in
- `/home` Home · Signed in
- `/leads` Leads · Signed in
- `/accounts` Accounts · Signed in
- `/contacts` Contacts · Signed in
- `/opportunities` Opportunities · Signed in
- `/tasks` Tasks · Signed in
- `/calendar` Calendar · Signed in · Planned
- `/campaigns` Campaigns · Signed in · Planned
- `/cases` Cases · Signed in · Planned
- `/reports` Reports · Signed in
- `/dashboards` Dashboards · Signed in
- `/custom-objects` Custom Objects · Signed in
- `/object-manager` Object Manager · Admin
- `/app-builder` Lightning App Builder · Admin
- `/form-builder` Form Builder · Admin · Planned
- `/flow-builder` Flow Builder · Admin and Editor
- `/setup` Setup · Admin
- `/users` User Management · Admin
- `/audit-logs` Audit Logs · Admin
- `/page-layouts` Page Layouts · Admin
- `/custom/:objectId` Enabled object · Signed in
- `/apps/:pageId` Published app · Assigned audience

## Registered HTTP operations (101)

- `DELETE /api/accounts/:id`
- `DELETE /api/analytics/boards/:id`
- `DELETE /api/analytics/reports/:id`
- `DELETE /api/builder/:id`
- `DELETE /api/contacts/:id`
- `DELETE /api/custom/:id/records/:record`
- `DELETE /api/flows/:id`
- `DELETE /api/layouts/:id`
- `DELETE /api/leads/:id`
- `DELETE /api/opportunities/:id`
- `GET /api/accounts`
- `GET /api/accounts/:id`
- `GET /api/admin/audit-logs`
- `GET /api/admin/permissions`
- `GET /api/admin/users`
- `GET /api/admin/users/:id`
- `GET /api/analytics`
- `GET /api/auth/me`
- `GET /api/builder`
- `GET /api/builder/:id`
- `GET /api/builder/activity/:object/:id`
- `GET /api/builder/live`
- `GET /api/builder/sources`
- `GET /api/contacts`
- `GET /api/contacts/:id`
- `GET /api/custom`
- `GET /api/custom/:id`
- `GET /api/custom/:id/records`
- `GET /api/custom/:id/records/:record`
- `GET /api/dashboard`
- `GET /api/flows`
- `GET /api/flows/:id/history`
- `GET /api/flows/available`
- `GET /api/flows/items`
- `GET /api/health`
- `GET /api/layouts`
- `GET /api/layouts/effective/:key`
- `GET /api/layouts/fields/:key`
- `GET /api/leads`
- `GET /api/leads/:id`
- `GET /api/objects`
- `GET /api/objects/:id`
- `GET /api/objects/:id/fields`
- `GET /api/opportunities`
- `GET /api/opportunities/:id`
- `GET /api/owners`
- `GET /api/relationships/:source`
- `GET /api/relationships/:target/:record/incoming`
- `GET /api/workspace/recent`
- `GET /api/workspace/search`
- `PATCH /api/admin/permissions/EDITOR`
- `PATCH /api/admin/users/:id/role`
- `PATCH /api/admin/users/:id/status`
- `PATCH /api/flows/items/:id`
- `PATCH /api/objects/:id`
- `PATCH /api/objects/:id/fields/:field`
- `PATCH /api/relationships/:source/:relationship`
- `POST /api/accounts`
- `POST /api/analytics/boards`
- `POST /api/analytics/dashboard`
- `POST /api/analytics/preview`
- `POST /api/analytics/reports`
- `POST /api/analytics/reports/:id/csv`
- `POST /api/analytics/reports/:id/run`
- `POST /api/auth/change-password`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/builder`
- `POST /api/builder/:id/activate`
- `POST /api/builder/:id/clone`
- `POST /api/builder/:id/deactivate`
- `POST /api/builder/:id/restore`
- `POST /api/builder/preview`
- `POST /api/contacts`
- `POST /api/custom/:id/records`
- `POST /api/demo`
- `POST /api/flows`
- `POST /api/flows/:id/activate`
- `POST /api/flows/:id/clone`
- `POST /api/flows/:id/deactivate`
- `POST /api/flows/:id/run`
- `POST /api/flows/:id/step`
- `POST /api/flows/runs/:id/retry`
- `POST /api/flows/validate`
- `POST /api/layouts`
- `POST /api/layouts/:id/clone`
- `POST /api/leads`
- `POST /api/leads/:id/convert`
- `POST /api/objects`
- `POST /api/objects/:id/fields`
- `POST /api/opportunities`
- `POST /api/relationships/:source`
- `POST /api/workspace/views`
- `PUT /api/accounts/:id`
- `PUT /api/builder/:id`
- `PUT /api/contacts/:id`
- `PUT /api/custom/:id/records/:record`
- `PUT /api/flows/:id`
- `PUT /api/layouts/:id`
- `PUT /api/leads/:id`
- `PUT /api/opportunities/:id`

## Prisma models (29)

- `User`
- `Role`
- `Permission`
- `CustomObject`
- `CustomField`
- `CrmRecord`
- `Session`
- `AuditLog`
- `Lead`
- `Account`
- `Contact`
- `Opportunity`
- `Relationship`
- `RecordLink`
- `RecentView`
- `PageLayout`
- `LayoutSection`
- `LayoutFieldPlacement`
- `BuilderPage`
- `BuilderRelease`
- `Flow`
- `FlowVersion`
- `FlowSchedule`
- `FlowExecution`
- `FlowItem`
- `Report`
- `ReportView`
- `Dashboard`
- `DashboardWidget`

## PostgreSQL migrations (9)

- [202612240001_auth](../prisma/migrations/202612240001_auth/migration.sql)
- [202612240002_core](../prisma/migrations/202612240002_core/migration.sql)
- [202612240003_objects](../prisma/migrations/202612240003_objects/migration.sql)
- [202612240004_links](../prisma/migrations/202612240004_links/migration.sql)
- [202612240005_workspace](../prisma/migrations/202612240005_workspace/migration.sql)
- [202612250006_layouts](../prisma/migrations/202612250006_layouts/migration.sql)
- [202612260007_builder](../prisma/migrations/202612260007_builder/migration.sql)
- [202612270008_flows](../prisma/migrations/202612270008_flows/migration.sql)
- [202612280009_analytics](../prisma/migrations/202612280009_analytics/migration.sql)

## App Builder blocks (36)

- `Single Column`
- `Two Columns`
- `Three Columns`
- `Tabs`
- `Accordion`
- `Section`
- `Vertical`
- `Horizontal`
- `Card`
- `Record Header`
- `Record Details`
- `Record Summary`
- `Related Lists`
- `Activity Timeline`
- `Contacts Panel`
- `Lead Information`
- `Account Information`
- `Opportunity Information`
- `Record List`
- `Data Table`
- `Record Counter`
- `KPI Card`
- `Search Panel`
- `Filter Panel`
- `Recent Records`
- `Flow Inbox`
- `Record Selector`
- `Bar Chart`
- `Line Chart`
- `Pie Chart`
- `Donut Chart`
- `Metric Card`
- `Pipeline Summary`
- `Lead Status Summary`
- `Opportunity Forecast`
- `Text`

## Field types (16)

- `Text`
- `Text Area`
- `Long Text Area`
- `Email`
- `Phone`
- `URL`
- `Number`
- `Decimal`
- `Currency`
- `Percent`
- `Checkbox`
- `Date`
- `DateTime`
- `Picklist`
- `Multi-Select Picklist`
- `Auto Number`

## Flow nodes (13)

- `Start`
- `Decision`
- `Assignment`
- `Get Record`
- `Create Record`
- `Update Record`
- `Assign Owner`
- `Create Task`
- `Notification`
- `Email`
- `Screen`
- `Failure`
- `End`

## Flow conditions (15)

- `Equals`
- `Not Equals`
- `Contains`
- `Does Not Contain`
- `Starts With`
- `Ends With`
- `Is Empty`
- `Is Not Empty`
- `Greater Than`
- `Less Than`
- `Greater Than or Equal`
- `Less Than or Equal`
- `In`
- `Not In`
- `Changed`

## Screen inputs (5)

- `Text`
- `Number`
- `Date`
- `Dropdown`
- `Checkbox`

## Report types (4)

- `Tabular`
- `Summary`
- `Matrix`
- `Joined`

## Report charts (5)

- `Bar`
- `Line`
- `Pie`
- `Donut`
- `Area`

## Dashboard widgets (13)

- `KPI`
- `Report Table`
- `Bar`
- `Line`
- `Pie`
- `Donut`
- `Area`
- `Metric Summary`
- `Funnel`
- `Recent Records`
- `Record Count`
- `Pipeline Summary`
- `Lead Conversion Summary`

## src files (42)

- [Admin.tsx](../src/Admin.tsx)
- [analytics.css](../src/analytics.css)
- [Analytics.tsx](../src/Analytics.tsx)
- [analyticsModel.ts](../src/analyticsModel.ts)
- [api.ts](../src/api.ts)
- [builder.css](../src/builder.css)
- [Builder.tsx](../src/Builder.tsx)
- [builderModel.ts](../src/builderModel.ts)
- [crmFields.ts](../src/crmFields.ts)
- [CustomInput.tsx](../src/CustomInput.tsx)
- [CustomRecords.tsx](../src/CustomRecords.tsx)
- [customTypes.ts](../src/customTypes.ts)
- [FlowEditor.tsx](../src/FlowEditor.tsx)
- [flowModel.ts](../src/flowModel.ts)
- [flows.css](../src/flows.css)
- [Flows.tsx](../src/Flows.tsx)
- [Home.tsx](../src/Home.tsx)
- [LayoutGrid.tsx](../src/LayoutGrid.tsx)
- [layouts.css](../src/layouts.css)
- [layoutTypes.ts](../src/layoutTypes.ts)
- [Login.tsx](../src/Login.tsx)
- [main.tsx](../src/main.tsx)
- [modules.ts](../src/modules.ts)
- [ObjectEditor.tsx](../src/ObjectEditor.tsx)
- [ObjectManager.tsx](../src/ObjectManager.tsx)
- [objects.css](../src/objects.css)
- [PageLayouts.tsx](../src/PageLayouts.tsx)
- [PageRenderer.tsx](../src/PageRenderer.tsx)
- [PermissionSettings.tsx](../src/PermissionSettings.tsx)
- [recordData.ts](../src/recordData.ts)
- [RecordDetails.tsx](../src/RecordDetails.tsx)
- [RecordForm.tsx](../src/RecordForm.tsx)
- [records.css](../src/records.css)
- [Records.tsx](../src/Records.tsx)
- [related.css](../src/related.css)
- [Related.tsx](../src/Related.tsx)
- [relations.ts](../src/relations.ts)
- [Relationships.tsx](../src/Relationships.tsx)
- [ReportResults.tsx](../src/ReportResults.tsx)
- [style.css](../src/style.css)
- [UI.tsx](../src/UI.tsx)
- [WorkspaceFeed.tsx](../src/WorkspaceFeed.tsx)

## server files (36)

- [admin.ts](../server/admin.ts)
- [analytics.ts](../server/analytics.ts)
- [analyticsChecks.ts](../server/analyticsChecks.ts)
- [app.ts](../server/app.ts)
- [auth.test.ts](../server/auth.test.ts)
- [auth.ts](../server/auth.ts)
- [builder.ts](../server/builder.ts)
- [builderChecks.ts](../server/builderChecks.ts)
- [builderSchema.ts](../server/builderSchema.ts)
- [crm.ts](../server/crm.ts)
- [crmChecks.ts](../server/crmChecks.ts)
- [custom.ts](../server/custom.ts)
- [definitions.ts](../server/definitions.ts)
- [demo.ts](../server/demo.ts)
- [demoCustom.ts](../server/demoCustom.ts)
- [flowChecks.ts](../server/flowChecks.ts)
- [flowEngine.ts](../server/flowEngine.ts)
- [flowQueue.ts](../server/flowQueue.ts)
- [flows.ts](../server/flows.ts)
- [flowSchema.ts](../server/flowSchema.ts)
- [index.ts](../server/index.ts)
- [layoutChecks.ts](../server/layoutChecks.ts)
- [layouts.ts](../server/layouts.ts)
- [linkChecks.ts](../server/linkChecks.ts)
- [links.ts](../server/links.ts)
- [objectChecks.ts](../server/objectChecks.ts)
- [objects.ts](../server/objects.ts)
- [permissions.ts](../server/permissions.ts)
- [records.ts](../server/records.ts)
- [relationships.ts](../server/relationships.ts)
- [reportQuery.ts](../server/reportQuery.ts)
- [security.ts](../server/security.ts)
- [seed-demo.ts](../server/seed-demo.ts)
- [seed.ts](../server/seed.ts)
- [workspace.ts](../server/workspace.ts)
- [workspaceChecks.ts](../server/workspaceChecks.ts)

## analyticsChecks.ts cases (11)

- runs tabular sorting and pagination with a full grand total
- generates chart groups, summaries and matrix totals
- filters using typed groups, numeric and text operators
- uses UTC week, quarter, year and inclusive custom range boundaries
- reads accounts and joins contact parent fields
- limits custom reporting to opted-in objects and visible fields
- rejects invalid fields, incompatible operators, metrics and joins
- enforces viewer and editor permissions on reports, exports and dashboards
- executes a persisted report, tracks recency and audits changes
- exports filtered leads as escaped CSV with formula neutralization
- saves assigned dashboard, filters pipeline, protects references and audits assignment

## auth.test.ts cases (8)

- checks health and rejects malformed and cross-origin requests
- rejects incorrect password and reserved demo address
- restores a session and records login and logout
- protects admin, enforces status, changes role, and audits changes
- expires sessions
- changes the password and revokes existing sessions
- persists Editor and denies administration
- persists Viewer and denies administration

## builderChecks.ts cases (7)

- protects each metadata route while allowing authenticated live reads
- rejects invalid fields, sources, types, cycles, nesting, unrelated links and extra properties
- previews without storing pages or releases
- separates drafts and live versions, restores, clones, retires and audits
- projects audience and nested visibility for editor and viewer
- replaces home assignment atomically and preserves previous version
- assigns Record and List pages to standard and dynamic objects

## crmChecks.ts cases (8)

- validates fields, associations, calculated amounts and related lists
- filters, sorts and paginates matching leads
- converts once, rolls back invalid links and reuses existing records
- loads one demo set and returns accurate dashboard values
- leads CRUD, permissions and audit
- accounts CRUD, permissions and audit
- contacts CRUD, permissions and audit
- opportunities CRUD, permissions and audit

## flowChecks.ts cases (15)

- denies metadata and history to non-admin roles
- rejects invalid edges, cycles, references, unknown nodes and missing SMTP
- clones, renames, rejects stale edits and archives inactive versions
- queues and executes once for leads
- queues and executes once for accounts
- queues and executes once for contacts
- queues and executes once for opportunities
- uses a custom object and field in a real trigger
- applies required layout fields to flow-created custom records
- matches changed fields, branches and updates without re-entry
- executes manual create with editor opt-in and idempotent token
- replays conditional screens before committing
- rolls back a failed branch and bounds retry with audited failure
- claims one scheduled batch across competing workers
- compares numeric, list, empty and text values

## layoutChecks.ts cases (5)

- restricts management and allows session-scoped layout reads
- rejects missing metadata, foreign fields, duplicate placements and unsafe defaults
- saves ordered sections, clones, swaps defaults, checks versions, deletes and audits
- supports every standard object and immutable object assignment
- enforces custom fields and links without changing metadata

## linkChecks.ts cases (7)

- requires configuration permission and validates definitions
- creates metadata and protects names and targets
- validates master, target type, permissions and transaction rollback
- can link, clear, reparent and search by related names
- limits one-to-one targets and pages incoming references
- rejects disabled metadata and unavailable targets
- restricts, clears optional links and audits parent changes

## objectChecks.ts cases (11)

- protects standard objects and rejects invalid or reserved definitions
- creates a protected name and rejects duplicate API names
- rejects malformed configuration and creates fields
- validates all supported field types
- enforces required values, types, defaults, uniqueness and persistence
- searches, filters, sorts and pages in PostgreSQL
- protects existing values through field and object state changes
- rolls back incompatible required fields, fills defaults and respects hidden navigation
- audits changes and deletes as Admin
- blocks Editor configuration and deletion
- blocks Viewer configuration and deletion

## workspaceChecks.ts cases (4)

- records user registration once and keeps permission changes bounded and auditable
- scopes recent views to the session user and projects only live CRM activity
- excludes hidden values and disabled custom objects from search, views and activity
- seeds standard and custom examples idempotently and verifies their links after API process restarts

## tests files (15)

- [analytics-restart.mjs](../tests/analytics-restart.mjs)
- [analytics.spec.ts](../tests/analytics.spec.ts)
- [builder-restart.mjs](../tests/builder-restart.mjs)
- [builder.spec.ts](../tests/builder.spec.ts)
- [flow-restart.mjs](../tests/flow-restart.mjs)
- [flows.spec.ts](../tests/flows.spec.ts)
- [integration.spec.ts](../tests/integration.spec.ts)
- [integrity.mjs](../tests/integrity.mjs)
- [inventory.mjs](../tests/inventory.mjs)
- [layouts.spec.ts](../tests/layouts.spec.ts)
- [objects.spec.ts](../tests/objects.spec.ts)
- [records.spec.ts](../tests/records.spec.ts)
- [relationships.spec.ts](../tests/relationships.spec.ts)
- [release.mjs](../tests/release.mjs)
- [workspace.spec.ts](../tests/workspace.spec.ts)

## analytics.spec.ts cases (2)

- Report columns, filters, groups, chart preview, reload, export and clone
- Dashboard preview, widget resize, reordering, persistence and live refresh

## builder.spec.ts cases (4)

- Build, drag, nest, undo, preview real data, save, publish and open from navigation
- Assigned record pages use current record data on all standard objects and custom Part 6 fields
- Active list filters, sorts and paginates real custom object records
- Published dashboard renders nested tabs, real filtered totals, safe text and charts

## flows.spec.ts cases (2)

- Flow canvas, validation, activation and real task history
- Screen input validation, previous and submission

## integration.spec.ts cases (1)

- Admin searches linked demo records and reopens them through Home

## layouts.spec.ts cases (3)

- Design, drag, preview and reload a custom layout, then use it on forms and details
- Standard Account layout changes create, detail and edit, then restores built-in
- Manage copies, activation, default assignment and protected deletion

## objects.spec.ts cases (1)

- Admin configures a custom object, dynamic controls and record lifecycle

## records.spec.ts cases (4)

- Editor creates, edits and converts a lead into linked records
- mobile Admin creates, finds and deletes an account
- Viewer can search but has no record actions
- Admin loads demo records and creates a contact and opportunity with relationships

## relationships.spec.ts cases (1)

- Admin wizard, linked records, related add, filtering and protection

## workspace.spec.ts cases (2)

- desktop workspace
- mobile administrator

Includes current parameterized test cases. See the release review for executed totals and standalone checks.
