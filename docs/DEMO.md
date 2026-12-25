# Valkarei CRM portfolio demonstration

Use a local, fictional workspace. This guide creates real data. Use a separate demo database to keep an existing workspace unchanged. Prepare the setup in the [README](../README.md). Set ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD privately before the first seed. Reusing the seed does not rotate an existing password. Use the current password after a change.

Run `npm run db:seed-demo` once on the new demo database. Expect 25 leads, 10 accounts, 20 contacts, 12 opportunities and three Demo Engagements. The seed uses stable keys and skips existing rows. It leaves an existing engagement definition alone. Reuse this demo's object on subsequent presentations or choose fresh names.

## Walkthrough

1. **Admin login.** Open [the local workspace](http://localhost:5173), choose Admin and sign in. Show the workspace tabs, launcher and search. Keep the password and local environment file off screen.
2. **Home.** Point out the counts, pipeline and lead status breakdown. Open Leads from the navigation. Explain that list filters and metrics read the database.
3. **Create a lead.** Use Harbor as the last name and Northwind Studio as the company. Save, edit the status to Qualified and save again.
4. **Convert the lead.** Select Convert and create an opportunity for 24,500 at 60% probability. Open the resulting account. Show the contact, opportunity and expected revenue of 14,700. A converted lead is read-only.
5. **Create a custom object.** In Object Manager create Delivery, plural Deliveries, key delivery. Use a text name, enable navigation and allow reports.
6. **Add fields and a relationship.** Add Units as Number, Note as Text and Client as a lookup to Accounts. Choose restricted deletion. Create South dock with six units linked to Northwind Studio. Reopen the account to show the related record.
7. **Customize the layout.** In Page Layouts create a two-column Dispatch section for Deliveries. Include the name, Client, Units and Note. Set Units required and Note read-only. Save, activate and assign as default. Reopen the record and inspect the edit form.
8. **Publish an app page.** In Lightning App Builder create an App page called Delivery desk. Add a KPI Card for Deliveries and a Record List for the same object. Preview the count and publish for the demo audience. Open the page from navigation. Use a separate App page to preserve Home.
9. **Run automation.** Create a record flow on Delivery updates. Use a Decision on Units greater than 6. On Yes update Units to 10 and create a task called Confirm shipment. Connect No directly to End. Validate and activate. Change South dock from 6 to 8 units. Refresh after the worker tick and show 10 units, one completed execution in History and the task in Tasks. The internal update does not start a second flow.
10. **Report the result.** Create a Summary report on Deliveries. Select Name, Client / Name and Units. Filter Units greater than 0, group by Client / Name and sum Units. Select Bar, preview and save. Run the report and export CSV. Expect Northwind Studio to contribute 10 when using only this sample.
11. **Build a dashboard.** Save a second Summary report on Opportunities grouped by Stage with Sum of Amount. Create a Sales dashboard assigned to ADMIN. Add a KPI using the delivery report, a Pipeline Summary and a two-column Bar widget using the opportunity report. Preview, activate and save. Reopen and refresh. A dashboard default is scoped to Dashboards.

## Closing checks

Show Audit Logs for configuration and record changes. Deactivate the sample flow after the presentation to avoid changing future deliveries. Use an assigned, shared report for a Viewer demonstration. A private report is unavailable to other demo profiles. Use separate fictional email addresses for each demo role.

If a screenshot is preferable, the [dashboard](screenshots/dashboard.png) was captured from a real local run. For a scripted rehearsal use `node --import tsx tests/release.mjs` on the documented Windows setup. It exercises multiple modules via authenticated HTTP, validates the browser output and disposes of its temporary cluster. The existing Playwright suites cover the individual editor interactions.
