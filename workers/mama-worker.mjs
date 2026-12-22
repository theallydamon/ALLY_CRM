// Dedicated single-account work-only deployment. Never exposes personal/brand/Drive endpoints.
import { createHandler } from './worker.mjs';
export default {
  fetch:createHandler(undefined,{workOnly:true}),
  async scheduled(_event,env){
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare('DELETE FROM auth_state WHERE key IN (SELECT key FROM auth_state WHERE expires <= ? LIMIT 1000)').bind(Date.now()),
      env.AUTH_DB.prepare('DELETE FROM rate_limits WHERE key IN (SELECT key FROM rate_limits WHERE expires <= ? LIMIT 1000)').bind(Date.now())
    ]);
  }
};
