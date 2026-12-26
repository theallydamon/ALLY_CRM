# Private Trial Reel direct-upload intake (schema 1)

This change extends the existing ERP Content Calendar. Clicking a verified future
Trial Reel slot awaiting its owner video opens a separate Instagram-only upload
dialog. Owner sign-in, private Drive authorisation, a valid original Graph media
ID, and explicit prior-trial/rights confirmation are required. A current publisher
snapshot is required to submit to the existing consumer, but not to save a
private held draft. The date and time are taken from the calendar in South African
time. A selected Posted script uses its existing permanent ID; no new script or
registry record is made. An unmatched script stays explicit.

The upload saves the unchanged file using the existing content-addressed private
Drive master infrastructure. Large Trial Reel files use resumable upload, verified
against the exact byte size and SHA-256. The existing four-platform manifest
namespace and workflow are intentionally separate. No platform credentials,
public shares, published content, or new scheduled automations are involved.

## Storage and manifest

- Owner's existing personal Google Drive, My Drive root (no folder or sharing changes).
- Master: `Ally Publishing Master {source_sha256}.mp4`.
- Manifest: `Ally Trial Reel Intake trial-{original_media_id}.json` (MIME
  `application/json`). This prefix is **not** `Ally Publishing Job `.
- Both files must be unshared and owned exclusively by the creator account.
- The manifest ID returned by Drive is transport metadata, not a field stored
  in the JSON. IDs are strings, never JavaScript numbers.

Example (illustrative IDs and hash, not production data):

```json
{
  "schema": 1,
  "kind": "instagram_trial",
  "job_id": "trial-18000000000000001",
  "original_media_id": "18000000000000001",
  "original_url": "https://www.instagram.com/reel/Example/",
  "source_sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "title": "Example skit",
  "caption": "Edited caption exactly as entered.",
  "scheduled_at": "2030-01-06T16:30:00.000Z",
  "skit_id": "existing-permanent-script-id",
  "drive_file_id": "private_drive_file_id",
  "prior_trial_confirmed": true,
  "bytes": 12345678,
  "graduation_strategy": "MANUAL",
  "automatic_follower_sharing": false,
  "status": "pending",
  "created_at": "2030-01-01T10:00:00.000Z"
}
```

`skit_id` is null when no existing script is known. `bytes` is an integer in
1..300000000. `prior_trial_confirmed: true` means the owner confirms the
original was never trialled. `scheduled_at` is the exact future UTC instant;
`created_at` is request creation time, not publishing time. The ERP creates `status: pending` only when the publisher snapshot is current. The personal consumer may update the same private
manifest's status to processing, registered, queued, posted, rejected, uncertain,
missed, failed or cancelled. Do not replace it or delete it on errors. The ERP
does not infer queue confirmation from this status alone.

## Personal account consumer handoff (not implemented in this branch)

1. Discover the exact manifest prefix in the authenticated owner's Drive.
   Only consider pending inputs. Verify the manifest filename and schema,
   owner-only permissions on both files, actual MP4 size and SHA-256,
   the original media ID against original_url and the owner's Instagram
   account, the permanent skit ID if supplied, and the future calendar slot.
2. Before writes, check existing publisher jobs and all intake manifests for
   conflicting originals, hashes, Drive files, scripts and slots. Drive names
   are not a unique constraint, so reject duplicate/conflicting manifests and
   claim/process exactly once using the existing authoritative publisher's
   canonical job identity. A browser lock and two fresh Drive checks prevent
   most duplicate submissions but cannot guarantee cross-device atomicity.
3. With existing owner-authorised Site access, PUT unchanged MP4 bytes to
   `/trials/sources/{source_sha256}`, Content-Type video/mp4 and exact byte
   count. Confirm the stored source before registration.
4. POST `/trials/api/stage` using only the registration contract:
   original_media_id, source_sha256, title, caption, scheduled_at, skit_id
   (omit if null), drive_file_id, prior_trial_confirmed. Require the matching
   canonical `trial-{original_media_id}` job, MANUAL graduation and automatic
   follower sharing disabled. Verify existing state before invoking the
   personal account's instagram_queue_trial with job_id, scheduled_at,
   caption. Do not queue late, publish test content, or replay ambiguous
   publication attempts. Keep other platforms entirely out of the flow.
5. Update the existing publisher snapshot with its verified job and metrics
   using the current mechanism. The existing ERP sync matches original media
   ID, canonical job ID and source SHA-256 and retains the Trial Reel metrics.
   The intake card stays pending until a matching live job confirms the
   schedule or posting; it does not create a Firebase trial record itself.

### Avoid entering the media ID manually

The existing Content Plan uses Instagram shortcodes, which are not Graph
media IDs. The ERP optionally reads column L if its exact header is
`Original Instagram Graph media ID`. The personal account can populate
this with verified numeric media IDs as **plain text** (not spreadsheet
numbers) in its normal scheduling workflow. The field is then prefilled
and locked. When no verified ID is supplied the form requires manual entry,
and the consumer must still verify the original identity. No live sheet
columns or values have been changed by this branch.

## On-demand publisher refresh and held drafts

The previous ERP refresh read a cached Sheets snapshot and reloaded a hidden
cross-origin publisher iframe. Reading that sheet does not regenerate the
publisher state. The frame may be unable to use the private Site authentication
session. Furthermore, the old bridge stamped every message with receipt time,
which could falsely make a stale response appear current. The private publisher
is not accessible from this work account, so its server/bridge implementation
and live authentication failure could not be inspected.

The form now requests a read-only refresh on open. **Refresh Publisher Status**
also tries the existing private publisher window when the snapshot is stale
or absent. The user can authenticate there without closing the upload dialog.
Both paths use the existing bridge and Sheets read, without changing the
60-second browser polling interval, adding scheduled tasks, or invoking AI.
The UI reports stale/unavailable/invalid responses or the actual verified
timestamp. The publisher's status payload must include its own real
`checkedAt` (ISO string or epoch milliseconds), authenticated account,
publishingGranted boolean, and jobs array; older or missing verification
timestamps do not become fresh just because a message arrived.

If no current snapshot is available, the ERP saves the MP4 and a private
schema-1 manifest with status `held` under the distinct filename:

    Ally Trial Reel Held Draft trial-{original_media_id}.json

The owner-facing intake list reads both prefixes, checks duplicates even
against stale known jobs and all private manifests, and labels held records
as not submitted. The existing consumer must continue to discover only
`Ally Trial Reel Intake ` and process only pending manifests. Held drafts
cannot enter that consumer. They retain the original caption, file and slot.

After a genuinely current status arrives, **Release draft for publisher review**
re-reads the manifest, checks the eligible future calendar slot, script,
original identity, known publisher jobs, duplicate files/hashes/slots, private
Drive permissions and MP4 checksum/size. It converts the same held manifest
in place to the existing pending prefix and status using a single Drive
multipart PATCH. No new MP4 or additional publishing request is created.
If freshness expires during an upload, the result is held. If release is
ambiguous, refresh before any retry. Existing cross-device concurrency limits
still apply; the consumer must verify live state and claim the canonical job
exactly once before any scheduling/publication.

Before deployment, the personal account must verify the private publisher
window actually returns a current authoritative checkedAt and that the
consumer ignores the held prefix. Test without publishing: select footage,
edit its caption, refresh, confirm the fields remain intact, save a held draft
using a safe fixture, then check release with a current status and no
conflicting jobs. Do not submit a real test publishing request.

## Tests and release

Run from the repository root:

```sh
node --test tests/*.test.cjs tests/relationship-crm.test.js
```

These tests use synthetic files and mocked Drive, not live accounts.
They cover the 300 MB validation boundary, chunk acknowledgement and
interruption recovery, unchanged byte checksum, privacy, pending-state
behaviour, duplicate protection, existing main intake and analytics.
The user must still verify an authenticated upload and consumer registration
without publishing live test content before deployment. Keep the branch
unmerged until that verification and consumer connection are complete.
