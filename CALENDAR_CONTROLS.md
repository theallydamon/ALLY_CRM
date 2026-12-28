# Calendar controls handoff — 2026-12-26

## Scope and rollout
Review after the Connections health branch. No production publishing, automation edits,
Drive writes, Firebase writes or Sheets writes were performed during development.
The existing owner-only MP4 masters, fresh/regular job manifests and separate Trial
intake remain unchanged. No new OAuth scope, service, credential or dependency.

## Drive authentication
The publishing UI now shares the existing TaskFiles encrypted, Firebase-UID-bound
Drive renewal service. The existing OAuth client and `drive.file` scope are reused.
Access tokens are held in memory; refresh tokens remain encrypted in the existing
Worker database. Initial consent or actual revocation may still require Google.
The temporary Google session button is a fallback if the Worker is unavailable.
A 401 invalidates the in-memory token; the next explicit operation can renew it
rather than automatically replaying a write. The Worker now accepts
`POST /drive/token` with JSON `{"force":true}`, using the same existing Firebase
ID-token authentication, allowed origin, CSRF header, rate limit and encrypted
grant. It returns the existing response schema. Deploy reviewed Worker before the
frontend to enable forced renewal; no database migrations or new secrets required.
Sign-out clears local session tokens, not Google consent. Drive preview iframes
still rely on the browser's Google session; OAuth tokens are never embedded in URLs.

## Fresh and regular four-platform changes
Existing owner-confirmed filename: `Ally Publishing Change {jobId} {id}.json`
(private Drive, same location as existing main manifests). No competing queue.
Existing JSON schema 1: `id, jobId, manifestId, action, base, desired, requestedAt,
earliestProcessingAt, status:"requested", ownerConfirmed:true`.
`base`: id, date, dueAt, title, caption, skitId, sha256, platformIds (instagram,
tiktok, youtube, facebook). `desired`: caption for caption edits; date and UTC
dueAt for reschedule; empty object for cancel. Existing four-platform processing
window and 4-hour lead time preserved. Fresh slots Monday/Thursday, regular
Saturday, all 18:00 SAST. Trial Reels Tuesday/Wednesday/Sunday, with owner-approved exceptions. Repost suffix preserved.
Consumer must re-read current job and compare base identity, IDs and schedule,
validate rights and slot, claim request atomically, verify each platform result,
and never blindly retry an uncertain mutation or publish anew. Update the
original main manifest in place, keeping IDs, hashes, Drive source and history.
Set change status applied only after all four confirmations; update job caption,
date/dueAt and per-platform dueAt or cancelled status as appropriate. Partial or
unknown outcomes must remain non-applied (e.g. blocked/partial/uncertain) with a
safe diagnostic. No new change is accepted while an earlier request is unresolved.
The UI verifies the current manifest and all original platform IDs before
displaying confirmed; older superseded changes can show verification incomplete.
The ERP cannot independently query Buffer/native platform APIs; the automation's
verified manifest is the authoritative confirmation. Never use a CRM-only edit
as proof. No consumer changes were made here.
For regular reposts ONLY after existing consumer is tested for each action, add
`"changeCapabilities":{"schema":1,"actions":["caption","reschedule","cancel"]}`
to each supported private regular job manifest (omit unsupported actions).
This is an explicit capability flag, not a status claim. Until then regular
controls remain disabled. Fresh existing requests need no format change.

## Trial Reel controls
Reuse the existing authenticated publisher bridge: `queue` with
`{job_id,scheduled_at,caption}` for reschedule; `cancel` with the same fields
for cancellation. Canonical job ID and source SHA must match; only future
scheduled jobs with an authenticated snapshot under 5 minutes old qualify,
at least 30 minutes ahead. Never alter the original intake or source manifest.
UI waits for subsequent exact job state (schedule and caption or cancelled),
not simply any snapshot; pending changes block further submissions in that
browser tab, including reloads. No automatic retry. If ambiguous, check the
publisher directly; if it never confirms, resolve there before resetting the
browser session. The publisher must retain authoritative idempotency and block
duplicates across devices; this UI is not a distributed lock.
Caption control is disabled unless the publisher explicitly advertises
`changeCapabilities: {schema:1,actions:["caption"]}` in its existing status
snapshot, after verifying that queue updates an already scheduled job in place
and returns the current caption. The same snapshot job must return authoritative
`id,originalMediaId,sourceSha256,status,scheduledAt,caption`; cancellation keeps
job identity and reports cancelled. Maintain MANUAL graduation and disable
automatic follower sharing. No publisher modifications or live tests here.

## Review / test
Run `node --test tests/*.test.cjs workers/drive.test.mjs`. Tests use fixtures,
not production data. Browser-based real Google consent/Drive iframe behaviour
and end-to-end platform mutation must be verified by the authorized account
after review using an isolated non-production setup; do not schedule live tests.

## Owner-approved extra fresh intake — 2026-12-28
Monday/Thursday is the automatic cadence, not an upload restriction. An explicit
owner-submitted fresh master can reserve an otherwise free four-platform main
slot on another weekday at 18:00 SAST, including alongside an independently
scheduled Instagram-only Trial Reel at 18:00. Preserve the existing trial and
one active main job per date, and never auto-fill extra fresh slots. The existing
replenisher must reconcile each Content Plan row by date, time and format, append
an extra Fresh skit row only for a verified approved intake if absent, and never
overwrite a Trial Reel row. All existing approval, source, duplicate, platform
verification and status safeguards remain. Owner approved this specifically for
Car Guard Monologue on 29 December alongside the existing scheduled trial.
