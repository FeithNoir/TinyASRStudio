import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { adapterConfig } from './config.mjs';
import { decodeWav, isWavBuffer, padToChunk } from './wav.mjs';
import { parseMultipart } from './multipart.mjs';
import { TinyAsrEngine } from './tinyasr-engine.mjs';

const engine = new TinyAsrEngine();
const LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
let activeLiveSocket = null;

const server = createServer(async (req, res) => {
  try {
    if (!allowRequest(req, res)) {
      return;
    }
    if (req.method === 'OPTIONS') {
      writeCors(req, res);
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (req.method === 'GET' && (path === '/health' || path === '/api/health')) {
      await engine.start().catch(() => undefined);
      return sendJson(req, res, 200, {
        status: engine.ready ? 'ok' : 'degraded',
        engine: engine.ready ? 'ready' : 'unavailable',
        languages: engine.languages,
      });
    }

    if (req.method === 'GET' && (path === '/languages' || path === '/api/languages')) {
      await engine.start();
      return sendJson(req, res, 200, { languages: engine.languages });
    }

    if (req.method === 'POST' && (path === '/detect' || path === '/api/detect')) {
      const audio = await readAudio(req);
      const detected = await engine.detect(audio.samples, parseCandidates(url.searchParams.get('lang')));
      return sendJson(req, res, 200, detected);
    }

    if (req.method === 'POST' && (path === '/transcribe' || path === '/api/transcribe')) {
      const audio = await readAudio(req);
      const language = await resolveLanguage(url.searchParams.get('language'), audio.samples);
      const transcript = await engine.transcribe(audio.samples, language);
      return sendJson(req, res, 200, transcript);
    }

    if (req.method === 'POST' && path === '/v1/audio/transcriptions') {
      const body = await readBody(req);
      const parsed = parseMultipart(body, req.headers['content-type']);
      if (!parsed.file) {
        return sendJson(req, res, 400, { error: 'Missing audio file.' });
      }
      const audio = decodeUploaded(parsed.file.bytes);
      const language = await resolveLanguage(parsed.fields['language'] || 'auto', audio.samples);
      const transcript = await engine.transcribe(audio.samples, language);
      const format = parsed.fields['response_format'] || 'json';
      if (format === 'text') {
        writeCors(req, res);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(transcript.text);
        return;
      }
      if (format === 'verbose_json') {
        return sendJson(req, res, 200, transcript);
      }
      return sendJson(req, res, 200, { text: transcript.text });
    }

    sendJson(req, res, 404, { error: 'Not found.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Adapter error.';
    const status = /missing|must be|unsupported|too large|duration|chunk/i.test(message) ? 400 : 500;
    sendJson(req, res, status, { error: message });
  }
});

const sockets = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  if (url.pathname !== '/live' && url.pathname !== '/api/live') {
    socket.destroy();
    return;
  }
  if (!isAllowedOrigin(req.headers.origin) || !isLoopbackHost(req.headers.host)) {
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws, req));
});

sockets.on('connection', (ws) => {
  if (activeLiveSocket && activeLiveSocket.readyState === activeLiveSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'error', message: 'A live dictation session is already running.' }));
    ws.close();
    return;
  }
  activeLiveSocket = ws;

  let started = false;
  let finishing = false;
  const pending = [];
  let liveBuffer = new Float32Array(0);
  let chain = Promise.resolve();

  const send = (payload) => {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  };

  ws.on('error', (error) => {
    const message = error instanceof Error ? error.message : 'Live dictation socket failed.';
    console.error('live socket error', message);
  });

  ws.on('message', (data, isBinary) => {
    chain = chain.then(async () => {
      if (finishing) {
        return;
      }
      if (isBinary) {
        const samples = bufferToFloat32(data);
        if (!samples.length) {
          return;
        }
        if (!started) {
          pending.push(samples);
          const total = pending.reduce((sum, chunk) => sum + chunk.length, 0);
          if (pending.language === 'auto' && total >= 16_000 * 1.6) {
            const language = await resolveLiveLanguage('auto', pending);
            await engine.startLive(language);
            started = true;
            send({ type: 'ready', language });
            await flushPending(pending, send);
          }
          return;
        }
        liveBuffer = concatFloat32([liveBuffer, samples]);
        while (liveBuffer.length >= 16000) {
          const chunk = liveBuffer.subarray(0, 16000);
          liveBuffer = new Float32Array(liveBuffer.subarray(16000));
          const events = await engine.pushLive(chunk);
          for (const event of events) {
            send(event);
          }
        }
        return;
      }

      let message;
      try {
        message = JSON.parse(String(data));
      } catch {
        send({ type: 'error', message: 'Live dictation received a malformed control message.' });
        return;
      }
      if (!message || typeof message !== 'object') {
        send({ type: 'error', message: 'Live dictation received an invalid control message.' });
        return;
      }
      if (message.type === 'start') {
        const requested = String(message.language || 'auto').trim().toLowerCase();
        if (requested && requested !== 'auto') {
          await engine.startLive(requested);
          started = true;
          send({ type: 'ready', language: requested });
          await flushPending(pending, send);
        } else {
          pending.language = 'auto';
        }
        return;
      }
      if (message.type === 'finish') {
        finishing = true;
        if (!started) {
          if (pending.length) {
            const language = await resolveLiveLanguage(pending.language || 'auto', pending);
            await engine.startLive(language);
            started = true;
            send({ type: 'ready', language });
            await flushPending(pending, send);
          } else {
            send({ type: 'replace', text: '' });
            send({ type: 'done' });
            return;
          }
        }
        if (liveBuffer.length) {
          const events = await engine.pushLive(padToChunk(liveBuffer));
          liveBuffer = new Float32Array(0);
          for (const event of events) {
            send(event);
          }
        }
        const finished = await engine.finishLive();
        for (const event of finished.events) {
          send(event);
        }
        send({ type: 'done', language: finished.language });
        started = false;
      }
    }).catch((error) => {
      const message = error instanceof Error ? error.message : 'Live dictation failed.';
      console.error('live error', message);
      send({ type: 'error', message });
    });
  });

  ws.on('close', () => {
    if (activeLiveSocket === ws) {
      activeLiveSocket = null;
    }
    if (started) {
      engine.finishLive().catch(() => undefined);
    }
  });
});

sockets.on('error', (error) => {
  const message = error instanceof Error ? error.message : 'Live dictation server failed.';
  console.error('live server error', message);
});

server.listen(adapterConfig.port, adapterConfig.host, async () => {
  try {
    await engine.start();
    console.log(`TinyASR adapter listening on http://${adapterConfig.host}:${adapterConfig.port}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.log(`TinyASR adapter listening on http://${adapterConfig.host}:${adapterConfig.port} (engine unavailable)`);
  }
});

async function shutdown() {
  sockets.close();
  server.close();
  await engine.stop();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

async function resolveLanguage(language, samples) {
  const value = String(language || 'auto').trim().toLowerCase();
  if (!value || value === 'auto') {
    const detected = await engine.detect(samples, engine.languages);
    return detected.language;
  }
  return value;
}

async function resolveLiveLanguage(language, pending) {
  const value = String(language || 'auto').trim().toLowerCase();
  if (value && value !== 'auto') {
    return value;
  }
  const samples = concatFloat32(pending);
  if (!samples.length) {
    return engine.languages.includes('es') ? 'es' : engine.languages[0];
  }
  const detected = await engine.detect(samples, engine.languages);
  return detected.language;
}

async function readAudio(req) {
  const body = await readBody(req);
  return decodeUploaded(body);
}

function decodeUploaded(buffer) {
  if (buffer.length > adapterConfig.maxUploadBytes) {
    throw new Error('Audio is too large.');
  }
  if (!isWavBuffer(buffer)) {
    throw new Error('Upload a WAV file, or let the browser decode the recording first.');
  }
  const audio = decodeWav(buffer);
  if (audio.duration > adapterConfig.maxDurationSec) {
    throw new Error('Audio duration exceeds the adapter limit.');
  }
  return audio;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > adapterConfig.maxUploadBytes + 1024 * 1024) {
        reject(new Error('Audio is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseCandidates(value) {
  if (!value) {
    return engine.languages;
  }
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

async function flushPending(pending, send) {
  const merged = concatFloat32(pending);
  pending.length = 0;
  let offset = 0;
  while (offset + 16000 <= merged.length) {
    const events = await engine.pushLive(merged.subarray(offset, offset + 16000));
    for (const event of events) {
      send(event);
    }
    offset += 16000;
  }
  if (offset < merged.length) {
    const events = await engine.pushLive(padToChunk(merged.subarray(offset)));
    for (const event of events) {
      send(event);
    }
  }
}

function bufferToFloat32(data) {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const usable = buffer.byteLength - (buffer.byteLength % 4);
  const samples = new Float32Array(usable / 4);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = buffer.readFloatLE(i * 4);
  }
  return samples;
}

function concatFloat32(chunks) {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const output = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function allowRequest(req, res) {
  if (!isLoopbackHost(req.headers.host)) {
    sendJson(req, res, 403, { error: 'Adapter accepts loopback hosts only.' });
    return false;
  }
  if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
    sendJson(req, res, 403, { error: 'Origin is not allowed.' });
    return false;
  }
  return true;
}

function isLoopbackHost(hostHeader) {
  const host = String(hostHeader || '').split(':')[0].replace(/^\[|\]$/g, '');
  return LOOPBACK.has(host);
}

function isAllowedOrigin(origin) {
  if (!origin) {
    return true;
  }
  return adapterConfig.allowedOrigins.includes(origin);
}

function writeCors(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
}

function sendJson(req, res, status, payload) {
  writeCors(req, res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

