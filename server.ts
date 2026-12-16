import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { PORT } from './server/config.ts';
import { initializeDatabase } from './server/db.ts';
import { registerApiRoutes } from './server/routes.ts';

async function startServer() {
  initializeDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  registerApiRoutes(app);

  // Guarantee unmatched /api/* routes always return JSON instead of HTML/plain text
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // Global multer / API error handler
  app.use(
    (
      err: Error & { status?: number },
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      const status = typeof err.status === 'number' && err.status >= 400 ? err.status : 400;
      res.status(status).json({ error: err.message || 'Permintaan tidak dapat diproses.' });
    }
  );

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FikLib Institutional Repository running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FikLib server:', err);
  process.exit(1);
});
