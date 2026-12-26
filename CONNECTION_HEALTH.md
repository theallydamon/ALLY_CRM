# Connection health

The Connections popover uses evidence, not configured-account labels. It does
not initiate publishing, change permissions, or write the registry for diagnosis.

| Integration | Existing evidence and limits |
|---|---|
| ERP database | Server-confirmed Firestore transaction or snapshot timestamp; cached or stale state is not healthy. |
| Calendar | Correct primary account, valid current token, and actual recent Calendar API response. |
| Skit Registry | Last successful write, current token and recent Sheets API result; sync failure remains visible. Manual access check reads only spreadsheet ID. |
| Attachments | Existing encrypted Drive renewal endpoint establishes authentication, not upload health. Actual Drive API result supplies last verification. |
| Private publishing intake | Owner Drive identity check with existing intake token. This confirms access, not scheduling. |
| Background workflows | Existing authenticated status endpoint and runner timestamps/error. Stored grant or disabled workflows are not green. The panel fetches on open and explicit refresh; no minute polling while closed. |
| Trial Reel publisher | Existing publisher snapshot/bridge permission and blocked state; recent posted job is additional evidence. If missing/stale, opening the panel can read the single snapshot header, at most once per five minutes. No new Sheets polling. |
| Buffer, native Facebook, personal assistant connector | Unverified: no authoritative current service-health feed in this ERP. Individual content calendar confirmations remain authoritative for individual posts. Do not infer health from configuration or historical imports. |

Status labels: operational (recent successful operation for the stated scope),
authenticated (current access, operation not verified), configured (known
configuration/grant, access or operation not current), degraded (failed,
expired or overdue), disconnected (no active grant), unverified (missing or
stale evidence). Most runtime observations are session-local and contain no
tokens, payloads or raw provider errors.

No integration work is needed for existing evidence. If the personal account
later provides a health feed for Buffer/native Facebook/assistant connector,
it must be an existing owner-authenticated, read-only status output with
service name, observedAt UTC, lastSuccessfulAt UTC when known, result
(success/error/unverified), and a sanitized reason code. Do not add a second
publishing automation or a new periodic Sheets reader solely for this panel.

Run: node --test tests/connection-health.test.cjs tests/task-files.test.cjs
 tests/trial-reels.test.cjs tests/trial-upload-master.test.cjs
 tests/trial-calendar-intake.test.cjs tests/content-insights.test.cjs
