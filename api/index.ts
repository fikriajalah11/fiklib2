import 'dotenv/config';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createExpressApp } from '../server/app.ts';

let cachedApp: ReturnType<typeof createExpressApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createExpressApp();
  }
  return cachedApp;
}

function normalizeVercelRequestUrl(rawUrl: string | undefined): string {
  const input = rawUrl || '/api';
  try {
    const parsed = new URL(input, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__fiklib_path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__fiklib_path');
      const cleanSegment = rewrittenPath.replace(/^\/+/, '');
      const targetPathname = cleanSegment ? `/api/${cleanSegment}` : '/api';
      const qs = parsed.searchParams.toString();
      return qs ? `${targetPathname}?${qs}` : targetPathname;
    }
    if (!parsed.pathname.startsWith('/api')) {
      const targetPathname = parsed.pathname === '/' ? '/api' : `/api${parsed.pathname}`;
      const qs = parsed.searchParams.toString();
      return qs ? `${targetPathname}?${qs}` : targetPathname;
    }
    return input;
  } catch {
    return input;
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    req.url = normalizeVercelRequestUrl(req.url);
    const app = getApp();
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Server API FikLib mengalami gangguan internal.';
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: message }));
    }
    return undefined;
  }
}
