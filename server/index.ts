import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {createApiRouter} from './routes.ts';

const isProd = process.argv.includes('--prod') || process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3000);

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    const scriptSrc = isProd ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'";
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
    );
    next();
  });

  app.use(express.json({limit: '4mb'}));

  const uploadDir = path.resolve(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(uploadDir, {recursive: true});
  app.use('/uploads', express.static(uploadDir));

  app.use('/api', createApiRouter(port));

  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`\n🍽️  TokoKita Server (${isProd ? 'Production' : 'Development'}) berjalan di:`);
    console.log(`   Lokal : http://localhost:${port}`);
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] ?? []) {
        if (net.family === 'IPv4' && !net.internal) {
          console.log(`   Wi-Fi : http://${net.address}:${port}  (Gunakan URL ini untuk QR HP Tamu)`);
        }
      }
    }
    console.log(`   Dapur : http://localhost:${port}/kitchen`);
    console.log(`   Kasir : http://localhost:${port}/kasir`);
    console.log(`   Admin : http://localhost:${port}/admin\n`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server TokoKita:', err);
  process.exit(1);
});
