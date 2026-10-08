import test from 'node:test';
import assert from 'node:assert/strict';
import { request, configured, serviceHeaders } from '../server/db.js';
test('claves modernas solo van en apikey; JWT del usuario permanece separado', async () => {
  process.env.SUPABASE_URL='https://fixture.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture';
  process.env.SUPABASE_SECRET_KEY='sb_secret_fixture';
  assert.equal(configured(),true);
  assert.deepEqual(serviceHeaders(),{apikey:'sb_secret_fixture'});
  const prior=global.fetch;
  try {
    global.fetch=async(url,opts)=>{
      assert.equal(opts.headers.apikey,'sb_secret_fixture');
      assert.equal(opts.headers.Authorization,'Bearer verified-user-jwt');
      return Response.json({id:'fixture'});
    };
    await request('/auth/v1/user',{headers:{Authorization:'Bearer verified-user-jwt'}});
  } finally {global.fetch=prior;delete process.env.SUPABASE_PUBLISHABLE_KEY;delete process.env.SUPABASE_SECRET_KEY;}
});
test('las claves JWT antiguas siguen siendo compatibles',()=>{
  process.env.SUPABASE_SERVICE_ROLE_KEY='legacy-server-jwt';
  assert.deepEqual(serviceHeaders(),{apikey:'legacy-server-jwt',Authorization:'Bearer legacy-server-jwt'});
});
