# Valkarei CRM

**Power Your Business. Control Everything.**

Valkarei CRM is a full-stack portfolio application for managing a sales pipeline and adapting the workspace to a team's process. A lead can become an account, contact and opportunity. An administrator can then link a custom delivery record to that account, automate a follow-up task and report on the outcome.

[Demo walkthrough](docs/DEMO.md) · [Architecture](ARCHITECTURE.md) · [Module guide](docs/MODULES.md) · [API and test inventory](docs/INVENTORY.md) · [QA results](docs/RELEASE.md)

![Sales dashboard showing pipeline value, leads, deliveries and opportunity stages](docs/screenshots/dashboard.png)

> **Local demonstration only.** Use fictional data. Editor and Viewer use passwordless demo identities in a shared workspace. Keep the application and database on a trusted local machine.

## Features and modules

| Module | What you can do |
| --- | --- |
| Workspace | Search records, switch tabs, review recent activity and inspect live pipeline metrics. |
| Access and audit | Manage users and Editor permissions, change an administrator password and review audit events. |
| Sales CRM | Manage leads, accounts, contacts and opportunities. Convert qualified leads and inspect the resulting links. |
| Object Manager | Define custom objects and fields, configure lookups or master-detail relationships and browse related records. |
| Page Layouts | Arrange sections and fields, configure required and read-only settings and assign defaults. |
| Lightning App Builder | Compose pages, preview live data and publish versioned configurations. |
| Flow Builder | Configure record, manual, scheduled and screen flows. Inspect execution history, tasks and notifications. |
| Reports | Filter, group and summarize data, chart results, traverse a parent lookup and export CSV. |
| Dashboards | Arrange report widgets, assign audiences and refresh live metrics. |

## Technology and architecture

| Layer | Stack |
| --- | --- |
| Browser | React 19, TypeScript, React Router, Tailwind CSS, Lucide, React Flow and dnd kit |
| API | Node.js, Express 5, Zod, bcryptjs and cookie-based sessions |
| Storage | PostgreSQL, Prisma ORM and versioned migrations |
| Tooling | Vite, ESLint, Vitest and Playwright |

The browser calls the Express API through Vite's same-origin `/api` proxy. Express validates the session, permissions and request data. Prisma transactions persist business records, metadata and audit events. A worker in the API process claims queued flow jobs from PostgreSQL. The reporting service calculates metrics and generates CSV files on the server.

## Installation

Use Node.js 24 and npm. From a fresh checkout, install the locked dependencies.

```sh
npm ci
```

### Environment setup

Copy [the template](.env.example) to `.env` **only on a fresh installation**. Use `Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` on macOS or Linux. Keep existing environment files private and intact.

| Variable | Configuration |
| --- | --- |
| `ADMIN_EMAIL` | Choose the local administrator's email before the first seed. |
| `ADMIN_INITIAL_PASSWORD` | Generate a unique bootstrap password of 8–72 UTF-8 bytes. Supply it privately when seeding. |
| `DATABASE_URL` | Use a dedicated local PostgreSQL database. Replace the template password placeholder. |
| `APP_ORIGIN` | Use `http://localhost:5173` without a trailing slash for the default setup. |
| `TEST_DATABASE_URL` | Optional URL for a separate database named `valkarei_test`. The runner otherwise uses that database on the configured server. |

No administrator password is distributed. The offline demo needs no SMTP credentials. See the [automation guide](docs/MODULES.md) for optional mail configuration.

### Database setup

Choose one option.

- **Windows x64 with embedded PostgreSQL** — Keep the template database name, loopback address and port. Replace `CHANGE_ME` with a unique random hexadecimal password and run `npm run db:start`. The helper creates or reuses the local cluster in `.pgdata`. Keep its matching password.
- **Existing PostgreSQL server** — Provision a dedicated empty `valkarei` database and a separate `valkarei_test` database. Configure the connection URLs. Skip the embedded start and stop commands.

For a fresh database, initialize Prisma, deploy the migrations, provision roles and create the administrator. The second command adds optional fictional samples.

```sh
npm run db:init
npm run db:seed-demo
npm run dev
```

Open [the workspace](http://localhost:5173) and check [database health](http://localhost:5173/api/health). On subsequent runs, start PostgreSQL and run `npm run dev`. Stop the development servers with Ctrl+C. Use `npm run db:stop` only for the embedded cluster.

For an existing installation, back up the database and review pending SQL before running `npx prisma migrate deploy` and `npx prisma generate`. Re-running the administrator seed does not rotate an existing password.

## Try the demo

1. Sign in as Admin with the credentials configured locally. Use Setup to change the bootstrap password.
2. Review Home, create a lead, mark it Qualified and convert it with an opportunity.
3. Follow the [11-step demo](docs/DEMO.md) to add a Delivery object, configure a layout, publish an app page and automate a task.
4. Group delivery units by client, export the report and add a dashboard widget.
5. Use separate fictional names and email addresses to explore Editor and Viewer permissions. These profiles do not verify identity.

The sample seeder creates 70 fictional CRM records on a fresh installation. It uses stable keys to avoid duplicating the samples on repeated runs.

## Testing

Start PostgreSQL first. Run these commands sequentially. The backend and browser suites write fixtures to the dedicated test database.

```sh
npx prisma validate
npx prisma migrate status
npx tsc --noEmit
npm run lint
npm run build
npm test
npm run e2e
```

Playwright uses Microsoft Edge by default. For Chromium, run `npx playwright install chromium` and set `BROWSER_CHANNEL=chromium` in your shell. The browser suite uses ports 5273 and 3101.

The [release review](docs/RELEASE.md) records the tested scope and intermittent behavior. For additional checks, run `node tests/integrity.mjs` for read-only database checks or `node --import tsx tests/inventory.mjs` to regenerate the inventory.

The following standalone checks use temporary PostgreSQL clusters and require Windows x64, Edge, the optional embedded database package and free ports 56439, 3199 and 5279. Run one at a time. The last command regenerates the screenshots.

```sh
node tests/builder-restart.mjs
node --import tsx tests/flow-restart.mjs
node --import tsx tests/analytics-restart.mjs
node --import tsx tests/release.mjs
```

## Screenshots

These browser captures show fictional records in an isolated rehearsal. Home shows the original seed. The dashboard and report include the additional demonstration opportunity.

[Workspace home](docs/screenshots/home.png) · [Sales dashboard](docs/screenshots/dashboard.png) · [Grouped report](docs/screenshots/report.png) · [Mobile lead list](docs/screenshots/mobile.png)

![Workspace overview with live sales metrics](docs/screenshots/home.png)

## Known limitations

- Shared demo identities, one workspace and limited rate controls make this unsuitable for confidential records or public hosting.
- Calendar, Campaigns, Cases and Form Builder remain planned. Tasks displays flow-generated work.
- Flow loops, subflows and automated record deletion are disabled. External mail delivery has not been verified.
- Reporting supports one level of related fields and up to 5,000 source records before filtering. Export is CSV only. Dashboard refresh is manual.
- The production build is a frontend bundle. Deployment, enterprise isolation and full accessibility certification are outside the tested scope.

## Disclaimer

Valkarei CRM is an independent Salesforce-inspired portfolio project for educational and demonstration purposes. It is not affiliated with or endorsed by Salesforce. It does not claim feature parity with Salesforce.
