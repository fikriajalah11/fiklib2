import express from 'express';
import { hydrateAccountsFromRequest } from './accountVault.ts';
import { hydrateCirculationFromRequest } from './circulationVault.ts';
import { IS_SERVERLESS } from './config.ts';
import { initializeDatabase } from './db.ts';
import { registerApiRoutes } from './routes.ts';

let dbInitialized = false;

export function ensureDatabaseInitialized(): void {
  if (!dbInitialized) {
    initializeDatabase();
    dbInitialized = true;
  }
}

export function createExpressApp(): express.Express {
  ensureDatabaseInitialized();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use('/api', (req, _res, next) => {
    hydrateAccountsFromRequest(req);
    if (IS_SERVERLESS) {
      hydrateCirculationFromRequest(req);
    }
    next();
  });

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

  return app;
}
