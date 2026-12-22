# Private MAMA ChatGPT connector

This deployment is separate from the existing ally-crm-logger Worker. Its entrypoint is mama-worker.mjs, which always uses the work-only policy, independent of environment variables. Only the verified Firebase identity ally@mama.co.za may consent or use MCP. No organization-wide sharing, no personal ERP boards, no brand or Drive API endpoints. Links are returned as data: ChatGPT opens source documents using separately authorized Basecamp/Google Drive tools.

## Account-specific deployment

Cloudflare account: the existing MAMA account. Worker name: ally-crm-chatgpt. Configuration: workers/wrangler.mama.jsonc (do not deploy the older personal wrangler.jsonc). The dedicated D1 auth database and its auth_state/rate_limits schema have already been created and checked. The configured database ID is an identifier, not a credential.

The normal Cloudflare build from this repository should use root directory workers, install dependencies with npm ci, run npm test, and deploy with npx wrangler deploy --config wrangler.mama.jsonc. Alternatively use the official Wrangler CLI from an authenticated machine with the same commands. Do not change billing plans, Firestore rules, the existing logger, or the personal connector.

After deployment set the Worker secrets through the Cloudflare dashboard or Wrangler's secret prompt:
- CONNECTION_KEY: an independent random 32-byte base64 encryption key. Never reuse or expose the logger's credential. Preserve this key after deployment.
- FIREBASE_SERVER_API_KEY: dedicated Google Cloud API key for the existing Firebase project ally-crm-cbdd1, restricted to Identity Toolkit API and Token Service API. It does not replace the existing browser key.

Keep website restrictions on the Firebase browser key. Add exactly https://ally-crm-chatgpt.ally-ad8.workers.dev/* to the existing browser-key website allowlist, and add exactly ally-crm-chatgpt.ally-ad8.workers.dev in Firebase Authentication's Authorized domains. Do not remove restrictions or modify Firestore rules.

MAMA sign-in uses Google Identity Services to return a Google ID token, then Firebase signInWithCredential to obtain the existing Firebase identity. Add exactly https://ally-crm-chatgpt.ally-ad8.workers.dev as an Authorized JavaScript origin on the existing Google web client. This flow does not use the shared Google client secrets that support Drive and brand workflows. The encrypted MAMA connection has no scheduled expiry; Google revocation and explicit disconnection still end access.

The health endpoint /health must return version 3.2.0 and configured true before registering the ChatGPT connector. Health does not establish live access.

## ChatGPT

Add the verified Worker /mcp URL as a custom MCP server using OAuth and Dynamic Client Registration. Leave OIDC disabled. Scopes: crm.records.read crm.records.write offline_access. Restrict app access to only Ally's MAMA account, using the workspace's private app and access assignment controls; do not grant organization-wide membership. Even a mistakenly listed app cannot grant ERP access to another Google identity. Do not share a connector or credentials.

Authorize only with ally@mama.co.za. Verify tool discovery returns exactly searchWorkRecords, getWorkRecord and saveWorkTask, then perform one harmless read of a creator profile and its saved links. Writes must be authorized real tasks, use a stable source key for new tasks and a fresh version for updates, and be read back. The underlying operation history requires the signed-in user's existing user document; if absent, writes fail closed. Do not create a legacy owner-marker document or change Firestore rules to work around it.

Known MAMA AI projects are explicitly allowlisted from the existing ERP's work project definitions; personal AI projects are never included. Add future work project names only after confirming their classification. No arbitrary URL fetch or deletion tool is exposed.
