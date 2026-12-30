import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');
const adapterHost = process.env['TINYASR_ADAPTER_HOST'] || '127.0.0.1';
const adapterPort = Number(process.env['TINYASR_ADAPTER_PORT'] || 8787);

const app = express();
const angularApp = new AngularNodeAppEngine();

app.use('/api', (req, res) => {
  proxyToAdapter(req, res);
});

app.use('/v1', (req, res) => {
  proxyToAdapter(req, res);
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
function proxyToAdapter(req: express.Request, res: express.Response): void {
  const proxy = httpRequest(
    {
      hostname: adapterHost,
      port: adapterPort,
      path: req.originalUrl,
      method: req.method,
      headers: {
        ...req.headers,
        host: `${adapterHost}:${adapterPort}`,
      },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxy.on('error', () => {
    res.status(502).json({ error: 'TinyASR adapter is not reachable.' });
  });
  req.pipe(proxy);
}

export const reqHandler = createNodeRequestHandler(app);
