# Hosted portfolio demo

This is a single, shared fictional workspace. Keep real contacts, company data, personal email addresses, SMTP credentials and local secrets out of it. Local development still uses npm run dev. Never start local demo authentication on a public interface.

## Approval and isolation

Review changes, tests and destination before publishing. Use only [Render Free](https://render.com/docs/free) and [Neon Free](https://neon.com/pricing). Stop at any request for a payment method or paid resource. Do not import the development database. Do not set up a persistent disk, paid worker, cron service or uptime pinger.

1. In the dedicated Singapore Neon project, create a fresh database named **valkarei_demo** with a dedicated owner. Choose its direct connection, with pooling off. Verify the branch and endpoint independently in the Neon console. Never paste the connection string into chat, Git, a build command, screenshots or a frontend variable.
2. After approval, use a single [Render Node web service](https://render.com/docs/web-services) in Singapore from the reviewed Valkarei revision. Disable automatic deployments. Use the assigned HTTPS onrender.com origin. Confirm the actual hostname before enabling bootstrap. No separate static site, cross-origin API or Vite server is needed.
3. Configure the following in the service environment. Leave PORT to Render. Use Node 24 and retain dev dependencies at runtime for tsx and the Prisma CLI. No VITE_ variables are needed.

| Name | Required setting |
| --- | --- |
| NODE_VERSION | Supported Node 24 release |
| NODE_ENV | production |
| APP_ORIGIN | Exact HTTPS Render origin without a trailing slash or path |
| DATABASE_URL | Secret direct PostgreSQL URI for valkarei_demo on the Singapore endpoint, using the postgresql scheme and URL-encoded credentials. Both initialization and startup require `sslmode=require` and `sslaccept=strict` exactly once each for TLS and certificate verification. If verification fails, check the endpoint and certificate chain before retrying. Use connection_limit=3, connect_timeout=20 and pool_timeout=20 for a small pool and cold starts. |
| NEON_HOST | Independently checked direct Neon hostname only |
| ADMIN_EMAIL | Lowercase fictional administrator email |
| RECRUITER_EMAIL | Different lowercase fictional viewer email |
| ADMIN_INITIAL_PASSWORD | First initialization only. Random unique password from a password manager, 16 to 72 UTF-8 bytes using ASCII |
| RECRUITER_INITIAL_PASSWORD | First initialization only. Independent random password with the same length constraints |
| CONFIRM_DEMO_BOOTSTRAP | Initialization only. Re-enter the verified direct hostname to authorize this target |

## Start and verify

- Build command — `npm ci --include=dev && npx prisma generate && npm run build`. Never prune dev dependencies. Do not load a local .env file.
- First approved start only — `npm run hosted:init && npm start`. The initializer checks configuration before loading Prisma, claims an empty public schema with an endpoint marker and refuses an unmarked populated schema. It runs migrate deploy, provisions the two accounts and seeds 70 synthetic CRM records using stable keys. Repeat runs preserve passwords and can restore missing fixtures. Never use migrate reset or db push. The marker is in a separate schema outside Prisma. Do not run schema drift repair against it.
- After success, change the start command to **npm start** and remove both initial passwords and CONFIRM_DEMO_BOOTSTRAP together, then restart. Normal startup checks the marker without running migrations or seeds. Review future migrations separately. Changing initial password variables does not rotate existing passwords.
- Use the default port check. Verify /api/health once for database connectivity. Avoid continuous database checks. Check forwarded HTTPS, Host and client IP on the actual Render proxy before sharing. The server trusts one proxy hop and expects the original Host. Never expose the process directly. Confirm assets and a refreshed /home load, Viewer sign-in persists on refresh, writes fail, logout revokes access, and Admin uses a distinct password. Repeat after a cold start.
- Give recruiters only the viewer credentials privately. Viewer access is shared, including recent activity and report history. There is no individual attribution. Viewer writes to CRM data are blocked. Session, audit, view history and report usage writes are expected. Hosted Editor access and passwordless signup are disabled. To revoke access, disable the viewer in the hosted database and invalidate its sessions under owner supervision. Do not use this demo for sensitive data.
- Free services sleep and have quotas. The worker polls every minute while awake. Scheduled jobs can be delayed during sleep and polling can keep Neon active while Render runs. Monitor usage and suspend the service if needed. Rate limits are in memory and reset on restart. Filesystem changes do not persist. SMTP is disabled. No availability guarantee.

## Isolated regression checks

On Windows with the project dependencies, generated Prisma client, Git, Edge and the bundled npm CLI installed, run `node tests/isolated.mjs`. Alternatively set npm_execpath to the installed npm-cli.js. Use `node tests/isolated.mjs build hosted` for just the build and hosted checks. The harness copies sources without .env, links dependencies, creates temporary password-protected loopback PostgreSQL clusters and verifies the main data directory and port before creating databases. Run one suite at a time with the test ports free. The existing test runner uses the name valkarei_test inside that disposable cluster. The hosted suite uses portfolio_qa and a simulated reverse proxy. No Neon credentials are needed. Passing these tests does not verify cloud TLS, resource limits, proxy behavior or real deployment.
