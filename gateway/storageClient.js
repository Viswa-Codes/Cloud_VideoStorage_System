//What it does: all the "talk to the storage node" code in one place, so routes stay short.

// Everything the Gateway needs to talk to the storage node, in one place.
const STORAGE = process.env.STORAGE_NODE_URL;
const INTERNAL_TOKEN = process.env.INTERNAL_TOKEN;

function pieceUrl(cloud, video, file) {
  return `${STORAGE}/pieces/${encodeURIComponent(cloud)}/${encodeURIComponent(video)}/${encodeURIComponent(file)}`;
}

// Stream a request body into the storage node. Returns { status, body }.
export async function putPiece(cloud, video, file, stream, size, sha256) {
  const response = await fetch(pieceUrl(cloud, video, file), {
    method: 'PUT',
    body: stream,
    duplex: 'half',
    headers: { 'content-length': String(size), 'x-checksum-sha256': sha256, 'x-internal-token': INTERNAL_TOKEN },
  });
  return { status: response.status, body: await response.json() };
}

export async function deletePiece(cloud, video, file) {
  await fetch(pieceUrl(cloud, video, file), {
    method: 'DELETE',
    headers: { 'x-internal-token': INTERNAL_TOKEN },
  });
}