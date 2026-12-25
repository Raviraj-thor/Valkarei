# Valkarei CRM · Historical development notes

This file records early milestones. For current scope, see the [release review](docs/RELEASE.md).

- [x] Part 1 – branding, responsive workspace and navigation
## Part 2
- [x] Inspect existing shell, schema, configuration and login
- [x] Initialize local PostgreSQL, migrate development and test databases and seed roles and administrator
- [x] Add bcrypt, session cookies, logout, restoration and password rotation
- [x] Enforce access on the server and record authentication and account changes
- [x] Integrate Admin settings, user management, audit list and role-aware navigation
- [x] Verify API integration, desktop and mobile flows, lint and build
## Future work
- Replace demo authentication before any real customer data is used
- Extend record history and activity tracking
- Later phases – reporting, metadata and builders

## Part 3
- [x] Inspect Part 2 services and design additive CRM tables
- [x] Integrate four record modules, conversion, dashboard and demo data
- [x] Run isolated regression and workflow tests


## Part 4
- [x] Inspect existing authentication, CRM, metadata tables and migrations
- [x] Object and field administration, dynamic records, navigation and auditing
- [x] Integration tests and regression checks (27 Vitest, 7 Playwright)


## Part 5
- [x] Review schema, typed associations, dynamic records and authorization
- [x] Integrate relationships and related lists
- [x] Verify integrity and run regressions (34 Vitest, 8 Playwright)

## Integrated Parts 1–5
- [x] Review existing shell, sessions, access controls, typed records, JSONB, links, migrations and tests
- [x] Add persistent per-user recent records, safe activity summaries and searchable workspace drawer
- [x] Complete user-creation audits and constrained Editor permissions
- [x] Extend optional demo loader with linked fictional custom records
- [x] Verify regression suites, persistence across API processes, migrations and documentation
