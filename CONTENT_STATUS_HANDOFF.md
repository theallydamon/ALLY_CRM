# Content board: Scheduled status

## What changed
Main Content stages are Ideas → To Film → To Edit → Ready to Post → Scheduled → Posted.
Brand, Music, Trial Reels and Hit Reposts retain their existing independent workflows.

- A dated card or uploaded master is not Scheduled.
- Match only the existing fresh, four-platform manifest's permanent `skitId`. Every required platform must have a confirmed scheduled/published state and post ID; scheduled times must agree with the manifest. Posted requires verified publication on all four.
- Partial initial scheduling stays Ready to Post. A previously confirmed schedule with incomplete publication stays Scheduled with a warning; an incomplete cancellation before publication drops back to Ready to Post if the manifest no longer confirms all four. All-platform confirmed cancellation returns it to Ready to Post, retaining dates and history.
- Missing, ambiguous and contradictory evidence is flagged rather than matched by title. Historical records without manifests remain intact for review. The sole added content field, `publishingJobId`, is a link to the existing manifest, not a new queue or job tracker.
- Owner-only reconciliation uses the existing authenticated Drive manifest and change-request readers. It runs on app opening, every five minutes while visible, and after successful intake refreshes; a manual refresh is available on Content. Neither cached preview data nor calendar-plan labels can advance a board stage. Drive read failures retain the last saved stages and show unverified status.
- The existing Sheets registry sync creates a Scheduled stage tab, preserving permanent IDs and existing non-Posted stage annotations, and excludes those skits from the Ready to Post tab. Existing intake rejects another fresh job for the same script while its original job is non-cancelled. Existing calendar slots/times are retained; manifest slots absent from the plan are displayed without editing the plan.
- Generic connector reads support Scheduled; generic content status writes cannot fabricate Scheduled or Posted. Other pipelines and non-status content edits are unaffected.

## Personal-account rollout / reconciliation
1. Review and merge the PR, which deploys the existing Pages frontend. Redeploy the existing personal Worker / Functions connector where in active use to activate its status-write guard; no migration, new credential or permission needed. Do not deploy changes to publishing jobs or publisher automation.
2. Sign into the ERP as the personal owner, open Content and click **Refresh publishing status** if necessary. Existing Drive authorization is reused. The owner refresh reconciles the existing workspace and the normal registry sync moves rows by permanent skit ID; it never mutates any job, date, caption, footage or platform ID.
3. Expand the publishing discrepancies section. Verify manifest schema/status spelling and post IDs for real jobs across all four platforms. Review unmatched historical Posted records, duplicate/unknown skit IDs, incomplete publishing/change requests and calendar date mismatches instead of guessing. Compare counts/stages with the existing publisher. No live data was accessible during development, therefore no production reconciliation counts are claimed.
4. If private replenishment reads the stage spreadsheet, retain its Ready to Post selection and include the new Scheduled tab in any all-stage script-ID lookups. Replenishment must keep checking existing reservations/manifests so a partial upload is not treated as a new upload. The external personal automation is not in this repository and cannot be verified here.
5. Reopening the ERP while signed in automatically reconciles publisher updates made while it was closed. There is no new background service or schedule; the existing publisher continues to run independently.

Run `node --test tests/*.test.cjs tests/relationship-crm.test.js` and `node --test functions/*.test.js` before merge.
