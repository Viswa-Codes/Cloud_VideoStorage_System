// Run with MongoDB, storage node and gateway running:   node test-signed.js
import crypto from 'node:crypto';
import { createUploadUrl } from '../sdk/index.js';

const GATEWAY = 'http://localhost:3000';
const check = (name, ok, details = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${details}`);
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

const post = (path, body, token) => fetch(`${GATEWAY}${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
  body: JSON.stringify(body),
});

// ---------- Setup: a fresh account with three keys ----------
const cloud = 'test-' + crypto.randomBytes(3).toString('hex');
const { token } = await (await post('/accounts/signup',
  { email: `${cloud}@example.com`, password: 'password123', cloudName: cloud })).json();
const uploader = await (await post('/keys', { role: 'upload' }, token)).json();
const reader = await (await post('/keys', { role: 'read' }, token)).json();

const file = crypto.randomBytes(1024 * 1024); // a 1 MB test file

// Helper: make a signed URL, like Aman's server would
const makeUrl = (overrides = {}) => createUploadUrl({
  gatewayUrl: GATEWAY,
  cloudName: cloud,
  apiKey: uploader.apiKey,
  apiSecret: uploader.apiSecret,
  publicId: 'vid_' + crypto.randomBytes(4).toString('hex'),
  maxBytes: file.length,
  ...overrides,
});
const put = (url, body = file) => fetch(url, { method: 'PUT', body });

// Helper: change one field in a signed URL (what an attacker would try)
const tamper = (url, field, value) => {
  const u = new URL(url);
  u.searchParams.set(field, value);
  return u.toString();
};

// 1. Valid signed upload
const goodUrl = makeUrl();
let res = await put(goodUrl);
const result = await res.json();
check('1. Valid signed URL uploads', res.status === 201, `publicId ${result.publicId}`);

// 2. The file arrived intact (download with a read key)
res = await fetch(`${GATEWAY}/videos/${cloud}/${result.publicId}/original`, {
  headers: { 'X-Api-Key': reader.apiKey, 'X-Api-Secret': reader.apiSecret },
});
const back = Buffer.from(await res.arrayBuffer());
check('2. Uploaded file is identical', sha256(back) === sha256(file));

// 3. The secret is not in the URL
check('3. URL does not contain the secret', !goodUrl.includes(uploader.apiSecret));

// 4. Expired URL
res = await put(makeUrl({ expiresInSeconds: -1 }));
check('4. Expired URL → 401', res.status === 401, (await res.json()).error);

// 5. Attacker raises max_bytes
res = await put(tamper(makeUrl(), 'max_bytes', '999999999'));
check('5. Changed max_bytes → 401', res.status === 401, (await res.json()).error);

// 6. Attacker changes public_id (to overwrite another video)
res = await put(tamper(makeUrl(), 'public_id', 'vid_someone_else'));
check('6. Changed public_id → 401', res.status === 401, (await res.json()).error);

// 7. Attacker extends the expiry
res = await put(tamper(makeUrl(), 'expires', '9999999999'));
check('7. Changed expires → 401', res.status === 401, (await res.json()).error);

// 8. File bigger than allowed
res = await put(makeUrl({ maxBytes: 1000 }));
check('8. File larger than max_bytes → 413', res.status === 413, (await res.json()).error);

// 9. Signed with a wrong secret
res = await put(makeUrl({ apiSecret: 'sk_guessed' }));
check('9. Wrong secret → 401', res.status === 401, (await res.json()).error);

// 10. A read-only key can't sign uploads
res = await put(makeUrl({ apiKey: reader.apiKey, apiSecret: reader.apiSecret }));
check('10. Read key cannot sign uploads → 403', res.status === 403, (await res.json()).error);

// 11. Revoked key: its URLs stop working immediately
const urlBeforeRevoke = makeUrl();
await fetch(`${GATEWAY}/keys/${uploader.apiKey}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
res = await put(urlBeforeRevoke);
check('11. URL from a revoked key → 401', res.status === 401, (await res.json()).error);