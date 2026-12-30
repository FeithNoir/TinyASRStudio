export function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) {
    throw new Error('Multipart request is missing a boundary.');
  }
  const boundary = `--${match[1] || match[2]}`;
  const parts = buffer.toString('binary').split(boundary);
  const fields = {};
  let file = null;

  for (const part of parts) {
    if (!part || part === '--\r\n' || part === '--') {
      continue;
    }
    const splitAt = part.indexOf('\r\n\r\n');
    if (splitAt < 0) {
      continue;
    }
    const rawHeaders = part.slice(0, splitAt);
    let body = part.slice(splitAt + 4);
    if (body.endsWith('\r\n')) {
      body = body.slice(0, -2);
    }
    const nameMatch = /name="([^"]+)"/i.exec(rawHeaders);
    if (!nameMatch) {
      continue;
    }
    const name = nameMatch[1];
    const filenameMatch = /filename="([^"]*)"/i.exec(rawHeaders);
    const bytes = Buffer.from(body, 'binary');
    if (filenameMatch) {
      file = { field: name, filename: filenameMatch[1], bytes };
    } else {
      fields[name] = bytes.toString('utf8');
    }
  }

  return { fields, file };
}
