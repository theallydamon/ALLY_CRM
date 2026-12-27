# Targeted Trial Reel restoration, private Drive access and calendar status
27 December 2026. Review/deploy from the personal account, not the work account.

## Findings and limits

The read-only Content Plan confirms:
- South African gym girls, original shortcode DOEC02qCI8R: 22 Dec 2026 18:00 SAST, Missed – no publication; 8 Jan 2027 15:00 SAST, Footage retained – publisher restoration pending.
- If Uni Degrees Were People, original shortcode DPOyhBRiORJ: 10 Feb 2027 18:00 SAST, Footage retained – publisher restoration pending.

The private publisher's live job/attempt ledger and source are outside this repository and not accessible to the work account. The calendar is not sufficient evidence that an Instagram publication never happened. The two production jobs have NOT been restored. No calendar, Drive or platform records were modified.

## Restore contract, required before deployment of restoration

The existing authenticated bridge already passes commands and receives timestamped snapshots. The ERP now recognises restoration-specific plan slots and sends a new explicit `restore` command ONLY after the publisher advertises `changeCapabilities: {schema:1, actions:[..., "restore"]}` and returns a current job-level `restoreEvidence` object:

- schema: 1
- outcome: "never_published"
- jobId: exact canonical trial-<original Graph ID>
- sourceSha256: exact retained master hash
- status: "missed" or "cancelled"
- revision: nonempty authoritative job/attempt-ledger revision
- checkedAt: ISO date/time of live verification, no older than five minutes.

Do not merely hardcode this capability or fabricate evidence. In the private publisher, inspect existing status, publication attempts, containers/outcomes and Instagram account media using existing owner-authorised mechanisms; reconcile ambiguous/in-flight attempts; require positive evidence of nonpublication, same private MP4 ID/checksum/size/approval and absence of any competing publication. If uncertain, block restoration. Do not call publish to verify. The ERP sends job_id, scheduled_at, caption, expected_status, expected_scheduled_at, expected_revision, source_sha256 and drive_file_id on the existing bridge. Implement an atomic compare-and-set on the canonical job, rechecking the ledger and updated schedule collision checks at execution time. Preserve the previous job status/date/attempt history, reuse the same approved private master and job ID, and keep Instagram-only manual trial graduation. Reject unrelated, stale or replayed requests. Return a fresh status snapshot; only exact scheduled status, source, caption and timestamp confirm the change. No new intake manifest is created. Keep existing command behaviour and automation cadence unchanged.

The ERP side is implemented and tested against mocked capability/evidence, but this bridge extension must be implemented and tested on the personal publisher before either live restoration. Until then the action is disabled. Do not change or recreate the already scheduled Harry Potter or POV: You're From South Africa reposts.

## Drive 404

A playable browser iframe does not establish API access: the ERP uses the limited drive.file scope, including via the persistent token worker. A retained MP4 created by another workflow may be inaccessible to that OAuth app. A 404 can also mean a missing file; the actual private file response was unavailable here. The ERP now reports a specific 404 and provides Google Picker selection of the exact retained Drive file, followed by the existing ownership, nontrashed, MP4, size and SHA-256 verification. No sharing changes, video upload or request creation occur on selection. After selection, retry Save publishing request. Caption edits and chosen slot are preserved.

Before personal deployment: enable Google Picker API on the Google Cloud project associated with the existing ERP OAuth client (project number is already used by Firebase). Verify the existing browser API key is allowed to use Picker on the ERP's authorised origin; if restricted to Firebase APIs, configure a dedicated referrer/API-restricted browser key in the Picker call instead. Do not change OAuth scopes or Drive permissions. Test with the exact known owner-private non-app-created MP4 and verify that the scoped metadata GET now works; wrong file, missing file or mismatched checksum must fail without scheduling. No real Picker session was available from the work account.

## Status and regression checklist

Grey = footage not provided; orange = footage received / awaiting scheduling or verification; yellow = partially scheduled; green = verified queued or posted; red = failed, missed or cancelled. Exact existing plan verification remains honoured. A private manifest can substantiate scheduling only with four matching platform IDs and status/time evidence from a fresh authenticated refresh; cached metadata alone never creates green. Retained trial video does not require reupload. No added Sheets reads or timer changes.

Run:
    node --test tests/*.test.cjs tests/relationship-crm.test.js

83 tests pass locally, including five new focused tests (two named date regressions, rejection/duplicate checks, calendar status and mock Picker/private Drive 404). The Graph IDs, file IDs, hashes and outcomes in the test fixtures are synthetic; date, time and shortcodes are the actual Content Plan values. No live publishing or scheduling test ran.

Personal review:
1. Review this branch and implement the authenticated publisher restore contract above, without changing automation frequency.
2. Enable/configure Picker and confirm its per-file authorization on an existing private MP4. Test on a nonpublishing request/fixture, no live test posts.
3. Review exact affected private jobs and attempt history. Only if verified never published and still eligible, authorise restoration into the existing 8 January and 10 February slots, respectively. Check canonical job IDs, old history and dates.
4. Confirm Harry Potter and POV reposts unchanged; verify all calendar states against actual platforms and private footage; confirm no duplicates.
5. Merge and deploy using the existing personal-account deployment workflow only when the above checks pass. No deployment has been performed here.
