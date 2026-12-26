# Private Hit Repost footage references

The Content Calendar previously used the date to discover main publishing
manifests. An external Buffer/native schedule could be confirmed in the Content
Plan but have no ERP intake manifest, so its existing MP4 was invisible.

The calendar now resolves a Regular repost by exact, case-sensitive original
Instagram shortcode and permalink. It prefers the exact date's main publishing
manifest or explicit slot-specific reference, then looks for an unambiguous
checksum-and-size-identified master in historical main manifests, canonical
Trial Reel publisher jobs, their synced CRM records, or private trial intake
manifests. Cancellation does not destroy or requeue footage. An ambiguous
match is not guessed from a similar title. A fresh skit uses its existing
main publishing flow.

## Persistent association

A verified reference can be saved as an owner-private Drive JSON file:

    Ally Repost Footage YYYY-MM-DD-ORIGINAL_SHORTCODE.json

Example (illustrative file ID and checksum):

```json
{
  "schema": 1,
  "kind": "repost_footage",
  "originalPostId": "Example123",
  "date": "2030-01-06",
  "driveFileId": "private_master_file_id",
  "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "bytes": 12345678
}
```

The calendar reads the reference when the owner's existing private Drive
connection is available. For a recovered master, it attempts to persist this
metadata-only association after the main manifest and reference lookups have
completed; it never overwrites an existing different association. Existing
authoritative trial records already persist across sessions, even where the
slot-specific association cannot be written. No reference ID is written to the
shared Skit Registry or public repository.

For externally scheduled work, always retain the authoritative source record or
create this independent reference in the owner's Drive after verifying the
original shortcode, scheduled date, exact retained MP4, SHA-256 and size. Use the
existing app-authorized Drive connection or the personal account's scheduling
workflow; do not create a fake main publishing job merely to attach a preview.
The separate prefix is not processed as a publishing request. The owner can
also use **Link existing video** in the calendar, supplying the existing private
Drive link rather than uploading the MP4. Drive's existing `drive.file` scope
may not see a file created by another application. If access is unavailable,
the personal scheduler must supply a verified authoritative source record or
grant the existing app access to the specific file; do not make the video
public or request broader scopes automatically.

New references verify the authenticated personal account, owner-only Drive
permissions, nontrashed MP4, checksum and size. The Drive preview and Open /
Download Video link retain Google's normal account-based access. A planned
repost can explicitly submit an existing verified master without another MP4
upload, but an already-queued or published slot remains view-only.

## Regression and deployment

The actual Content Plan row for **All South African Men**, 10 January 2027,
18:00 SAST, original shortcode `DN5y7rOiOWp`, confirms that all four platforms
were queued directly and the exact retained MP4 from a cancelled trial was
approved for reuse. Keep the prior trial cancelled and leave publishing
schedules intact.

Run the local tests:

```sh
node --test tests/*.test.cjs tests/relationship-crm.test.js
```

The regression uses the actual calendar identity and synthetic private file
metadata. On the personal account, verify that its retained publisher job
or synced CRM source has the exact Drive file ID, SHA-256 and byte size.
After the owner deploys the branch, open the 10 January slot, play the embedded
video and use the Open / Download Video link; refresh and reopen in another
authenticated session. If the retained source is not present, link the
verified existing MP4 without creating a publishing request. No live
scheduling, publication, video upload, or Drive permission changes are needed
to perform this verification.
