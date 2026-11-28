import express from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const PORT = process.env.PORT;
const STORAGE = process.env.STORAGE_NODE_URL;

const app = express();

// Build the storage node's URL for a file
function storageUrl({ cloud, video, file }) {
  return `${STORAGE}/pieces/${encodeURIComponent(cloud)}/${encodeURIComponent(video)}/${encodeURIComponent(file)}`;
}

// UPLOAD: the bytes flow  client → gateway → storage node, without being stored here
app.put('/upload/:cloud/:video/:file', async (req, res) => {
  const size = req.headers['content-length'];
  if (!size) return res.status(411).json({ error: 'Content-Length header is required' });

  const headers = { 'content-length': size };
  if (req.headers['x-checksum-sha256']) {
    headers['x-checksum-sha256'] = req.headers['x-checksum-sha256'];
  }

  try {
    const response = await fetch(storageUrl(req.params), {
      method: 'PUT',
      body: req,          // the incoming request IS the stream we forward
      duplex: 'half',     // required by Node when the body is a stream
      headers,
    });
    res.status(response.status).json(await response.json());
  } catch {
    res.status(502).json({ error: 'Storage node is not reachable' });
  }
});

// DOWNLOAD: the bytes flow  storage node → gateway → client
app.get('/videos/:cloud/:video/:file', async (req, res) => {
  const headers = {};
  if (req.headers.range) headers.range = req.headers.range;   // pass seeking requests through

  try {
    const response = await fetch(storageUrl(req.params), { headers });

    // Copy the important headers from the storage node's answer
    res.status(response.status);
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const value = response.headers.get(name);
      if (value) res.setHeader(name, value);
    }

    if (!response.body) return res.end();
    await pipeline(Readable.fromWeb(response.body), res);    // stream it, piece by piece
  } catch {
    if (!res.headersSent) res.status(502).json({ error: 'Storage node is not reachable' });
  }
});

app.listen(PORT, () => console.log(`Gateway running on http://localhost:${PORT}`));