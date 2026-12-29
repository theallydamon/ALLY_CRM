# Content Format

## Canonical model

Main Content records use `contentFormat`: `Character Skit` or `Monologue`. An absent value is displayed as **Needs review**, not a third creative format. Formats do not apply to music or branded production records. No IDs, publication states, jobs or source media are migrated by this feature. Existing format selections take precedence over structural inference.

On the first authenticated ERP load, the existing cloud reconciliation migrates legacy items, including Posted and Scheduled, and persists only the new metadata through the normal transaction. The registry mirror owns column T across the six regular stage tabs, with the title in T4. It writes formats in the existing sheet batch, aligned with the original IDs; existing A:G scripts and H:S annotations/formulas retain their previous sync behavior. T was empty at implementation. Old ERP sessions should refresh after deployment so they receive the current field.

New approved scripts can supply `contentFormat` in the existing Content connector `saveCrmRecord` fields; the search tool accepts an exact format filter and returns format metadata. OCA writes Monologue; VA writes Character Skit. The board also infers a format on idea creation from recognizable full scripts. Mark uncertain cases for owner review. Never change a confirmed classification due to a status transition or upload. Use the script ID to inherit format on a Trial/Repost, never infer it from a new caption or separate job classification.

## Analytics

Content Insights has an additive format filter and a per-platform side-by-side cohort table. Select a single capture-age band for fairer comparisons; all-ages results are descriptive only. Main vs Trial and repost vs unmarked filters are independent. Counts show measured observations per metric. Per-1,000 rates use measured numerator and positive views; unknown is never zero. Averages are medians of per-upload values. Retention can be derived from average watch time / known duration; looping can exceed 100%. Reported platform engagement and interactions / views are separate measures. Instagram registry does not currently provide watch time/duration/retention in its metrics tab; those cells remain unavailable. No new analytics requests or publication APIs are introduced.

VA's existing V1 character-learning gate remains in force for character skits only. Monologues form a separate evidence cohort, not an implicit change to V1 eligibility. Do not use an unverified format as creative evidence.

## Verification and owner deployment

1. Merge after reviewing the diff and checks. Main triggers GitHub Pages deployment. Refresh the ERP after successful deployment.
2. Deploy the existing **personal** Cloudflare connector from the updated checkout (follow `WORKERS_SETUP.md`; no new credentials, permissions or infrastructure). The common connector code is also compatible with the existing Firebase Functions deployment. MAMA work-record tools are unchanged.
3. Open the authenticated personal ERP. Verify the format cards and both filters across all stages. Confirm the normal workspace save and Skit Registry sync, then check column T. Review any displayed unclassified scripts.
4. Confirm the same original script format on linked trial/repost analytics and select a matching platform and capture-age window. Compare only available metrics. Verify status and schedule have not changed as a result of classification.
5. Check connector tool discovery and a read-only search with the new filter. If the connector exposes cached tool metadata, refresh its connection. Do not publish any test content.

The migration uses the existing authoring and publishing infrastructure; the private publishing runner was not changed. No live posting/scheduling request is necessary to verify classification.
