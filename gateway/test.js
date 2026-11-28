// Run while BOTH the storage node and the gateway are running:   node test.js
import fs from 'node:fs';
import crypto from 'node:crypto';

const GATEWAY = 'http://localhost:3000';
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const check = (name, ok, details = '') => console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${details}`);

const file = crypto.randomBytes(20 * 1024 * 1024);   // a 20 MB test file, in memory
const hash = sha256(file);

// 1. Upload through the gateway
let res = await fetch(`${GATEWAY}/upload/aman-app/vid_1/chunk_1`, {
  method: 'PUT',
  body: file,
  headers: { 'X-Checksum-SHA256': hash },
});
check('1. Upload through gateway', res.status === 201, JSON.stringify(await res.json()));

// 2. Download through the gateway and compare
res = await fetch(`${GATEWAY}/videos/aman-app/vid_1/chunk_1`);
const back = Buffer.from(await res.arrayBuffer());
check('2. Download is identical', sha256(back) === hash, `${back.length} bytes`);

// 3. Range read through the gateway
res = await fetch(`${GATEWAY}/videos/aman-app/vid_1/chunk_1`, { headers: { Range: 'bytes=0-99' } });
const part = Buffer.from(await res.arrayBuffer());
check('3. Range read passes through', res.status === 206 && part.length === 100, `status ${res.status}`);

// 4. Wrong checksum is still rejected (the storage node checks it)
res = await fetch(`${GATEWAY}/upload/aman-app/vid_1/chunk_2`, {
  method: 'PUT',
  body: file,
  headers: { 'X-Checksum-SHA256': 'wrong' },
});
check('4. Wrong checksum rejected', res.status === 400, `status ${res.status}`);