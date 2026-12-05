import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express, {type Request, type Response} from 'express';
import {
  clearLoginFailures,
  createStaffToken,
  extractStaffToken,
  loginRateLimit,
  orderRateLimit,
  recordLoginFailure,
  requireRole,
  requireStaffAuth,
  STAFF_COOKIE_NAME,
  verifyStaffToken,
} from './auth.ts';
import {
  categoryExists,
  createCategory,
  createIngredient,
  createOrderForTable,
  createStockOpname,
  deleteCategory,
  deleteIngredient,
  updateCategory,
  updateIngredient,
  adjustIngredientStock,
  db,
  deleteTable,
  getActiveTableOrders,
  getCategories,
  getIngredients,
  getKitchenReport,
  getMenus,
  getPublicSettings,
  getStaffOrders,
  getStockMovements,
  getStockOpnames,
  getTableByCode,
  getTables,
  setSetting,
  settleTableBill,
  updateOrderStatus,
  updateStaffPin,
  verifyStaffPin,
  verifyTableQr,
} from './db.ts';
import {broadcastAllTables, broadcastStaff, broadcastTable, subscribeStaff, subscribeTable} from './sse.ts';
import type {BootstrapPayload, OrderStatus, PaymentMethod, StaffRole} from '../src/types.ts';

function getLanUrls(port: number): string[] {
  const nets = os.networkInterfaces();
  const urls: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  if (urls.length === 0) {
    urls.push(`http://localhost:${port}`);
  }
  return urls;
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (/["'()\\\r\n<>]/.test(url)) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function hasValidImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function createApiRouter(port: number): express.Router {
  const router = express.Router();

  // --- Public Customer Routes ---

  router.get('/public/bootstrap', (req: Request, res: Response) => {
    const meja = typeof req.query.meja === 'string' ? req.query.meja.trim() : '';
    const qrToken = typeof req.query.k === 'string' ? req.query.k.trim() : '';
    const settings = getPublicSettings();
    const categories = getCategories();
    const menus = getMenus();
    const tables = getTables();

    const verifiedTable = meja && qrToken ? verifyTableQr(meja, qrToken) : null;
    const activeOrders = verifiedTable
      ? getActiveTableOrders(verifiedTable.code, verifiedTable.current_session_id)
      : [];

    const payload: BootstrapPayload = {
      settings,
      table: verifiedTable,
      qrValid: Boolean(verifiedTable),
      categories,
      menus,
      tables,
      activeOrders,
    };
    res.json(payload);
  });

  router.get('/public/stream', (req: Request, res: Response) => {
    const meja = typeof req.query.meja === 'string' ? req.query.meja.trim() : '';
    const qrToken = typeof req.query.k === 'string' ? req.query.k.trim() : '';
    if (!meja || !qrToken) {
      res.status(400).json({error: 'Parameter meja dan token QR wajib diisi.'});
      return;
    }
    const verified = verifyTableQr(meja, qrToken);
    if (!verified) {
      res.status(403).json({error: 'Token QR meja tidak valid.'});
      return;
    }
    subscribeTable(verified.code, res);
  });

  router.post('/public/orders', orderRateLimit, (req: Request, res: Response) => {
    try {
      const {tableCode, qrToken, items, guestName, guestPhone, visitType, guestCount, reservedTableCode} = req.body as {
        tableCode?: string;
        qrToken?: string;
        items?: Array<{menuId: number; optionId: number | null; qty: number; notes?: string}>;
        guestName?: string;
        guestPhone?: string;
        visitType?: 'walkin' | 'reservation';
         guestCount?: number;
         reservedTableCode?: string | null;
      };

      if (!tableCode || typeof tableCode !== 'string') {
        res.status(400).json({error: 'Nomor meja belum dipilih.'});
        return;
      }
      if (!qrToken || typeof qrToken !== 'string') {
        res.status(403).json({error: 'Token QR meja tidak valid. Silakan scan ulang QR Code di meja Anda.'});
        return;
      }
      if (!verifyTableQr(tableCode.trim(), qrToken.trim())) {
        res.status(403).json({error: 'Token QR meja tidak valid atau meja sedang nonaktif.'});
        return;
      }

      const order = createOrderForTable(tableCode.trim(), qrToken.trim(), items ?? [], guestName, guestPhone, visitType, guestCount, reservedTableCode);
      broadcastStaff('order:created', order);
      broadcastTable(order.table_code, 'order:created', order);
      res.status(201).json({order});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membuat pesanan.';
      res.status(400).json({error: message});
    }
  });

  // --- Staff Authentication ---

  router.get('/staff/session', (req: Request, res: Response) => {
    const token = extractStaffToken(req);
    const role = verifyStaffToken(token);
    res.json({authenticated: Boolean(role), role});
  });

  router.post('/staff/login', loginRateLimit, (req: Request, res: Response) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const role = req.body?.role as StaffRole | undefined;
    if (!role || !['kitchen', 'cashier', 'admin'].includes(role)) {
      res.status(400).json({error: 'Role staf tidak valid.'});
      return;
    }
    if (!pin || !verifyStaffPin(pin, role)) {
      recordLoginFailure(req.ip);
      res.status(401).json({error: `PIN ${role} salah.`});
      return;
    }
    clearLoginFailures(req.ip);
    const token = createStaffToken(role);
    res.cookie(STAFF_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
    res.json({ok: true, token});
  });

  router.post('/staff/logout', (_req: Request, res: Response) => {
    res.clearCookie(STAFF_COOKIE_NAME, {path: '/'});
    res.json({ok: true});
  });

  // --- Protected Staff Routes (Kitchen, Cashier, Admin) ---

  router.get('/staff/network-info', requireRole('admin'), (_req: Request, res: Response) => {
    res.json({port, urls: getLanUrls(port)});
  });

  router.get('/staff/stream', requireStaffAuth, (_req: Request, res: Response) => {
    subscribeStaff(res);
  });

  router.get('/staff/orders', requireStaffAuth, (_req: Request, res: Response) => {
    res.json({
      orders: getStaffOrders(),
      tables: getTables(true, false),
      settings: getPublicSettings(),
    });
  });

  router.patch('/staff/orders/:id/status', requireRole('kitchen', 'admin'), (req: Request, res: Response) => {
    try {
      const orderId = Number(req.params.id);
      const status = req.body?.status as OrderStatus;
      const updated = updateOrderStatus(orderId, status);
      if (!updated) {
        res.status(404).json({error: 'Pesanan tidak ditemukan.'});
        return;
      }
      broadcastStaff('order:updated', updated);
      broadcastTable(updated.table_code, 'order:updated', updated);
      res.json({order: updated});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal mengubah status.'});
    }
  });

  router.post('/staff/tables/:code/settle', requireRole('cashier', 'admin'), (req: Request, res: Response) => {
    try {
      const code = String(req.params.code);
      const method = (req.body?.paymentMethod || 'cash') as Exclude<PaymentMethod, null>;
      if (!['cash', 'qris_kasir', 'card'].includes(method)) {
        res.status(400).json({error: 'Metode pembayaran tidak valid.'});
        return;
      }
      const result = settleTableBill(code, method);
      broadcastStaff('table:settled', result);
      broadcastTable(code, 'table:settled', {tableCode: code});
      res.json(result);
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menyelesaikan tagihan meja.'});
    }
  });

  router.get('/staff/admin-data', requireRole('admin'), (_req: Request, res: Response) => {
    res.json({
      settings: getPublicSettings(),
      categories: getCategories(),
      menus: getMenus(),
      tables: getTables(true, true),
      ingredients: getIngredients(),
    });
  });

  router.post('/staff/upload-image', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const {dataUrl} = req.body as {dataUrl?: string};
      if (!dataUrl || typeof dataUrl !== 'string') {
        res.status(400).json({error: 'Data gambar tidak valid.'});
        return;
      }
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!match) {
        res.status(400).json({error: 'Format gambar harus PNG, JPG, atau WebP.'});
        return;
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 2 * 1024 * 1024) {
        res.status(400).json({error: 'Ukuran gambar maksimal 2 MB.'});
        return;
      }
      if (!hasValidImageMagicBytes(buffer, ext)) {
        res.status(400).json({error: 'Isi file gambar rusak atau tidak sesuai format.'});
        return;
      }
      const uploadDir = path.resolve(process.cwd(), 'data', 'uploads');
      fs.mkdirSync(uploadDir, {recursive: true});
      const fileName = `dish_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(uploadDir, fileName), buffer);
      res.json({url: `/uploads/${fileName}`});
    } catch {
      res.status(500).json({error: 'Gagal menyimpan gambar.'});
    }
  });

  router.get('/staff/categories', requireRole('admin'), (_req, res) => {
    res.json({categories: getCategories()});
  });

  router.post('/staff/categories', requireRole('admin'), (req, res) => {
    try {
      const name = String(req.body?.name ?? '').trim();
      const sortOrder = Number(req.body?.sort_order ?? 0);
      const cat = createCategory(name, sortOrder);
      res.status(201).json({category: cat, categories: getCategories()});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menambah kategori.'});
    }
  });

  router.put('/staff/categories/:id', requireRole('admin'), (req, res) => {
    try {
      const id = Number(req.params.id);
      const name = String(req.body?.name ?? '').trim();
      const sortOrder = req.body?.sort_order !== undefined ? Number(req.body.sort_order) : undefined;
      const cat = updateCategory(id, name, sortOrder);
      if (!cat) { res.status(404).json({error: 'Kategori tidak ditemukan.'}); return; }
      res.json({category: cat, categories: getCategories()});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal memperbarui kategori.'});
    }
  });

  router.delete('/staff/categories/:id', requireRole('admin'), (req, res) => {
    try {
      const id = Number(req.params.id);
      const ok = deleteCategory(id);
      if (!ok) { res.status(404).json({error: 'Kategori tidak ditemukan.'}); return; }
      res.json({categories: getCategories()});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menghapus kategori.'});
    }
  });

  router.get('/staff/ingredients', requireStaffAuth, (_req: Request, res: Response) => {
    res.json({ingredients: getIngredients()});
  });

  router.post('/staff/ingredients', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const {name, unit, stock_qty, min_qty} = req.body as {
        name?: string;
        unit?: string;
        stock_qty?: number;
        min_qty?: number;
      };
      const ingredient = createIngredient(name ?? '', unit ?? 'pcs', Number(stock_qty ?? 0), Number(min_qty ?? 0));
      const ingredients = getIngredients();
      broadcastStaff('ingredients:updated', {ingredients});
      res.status(201).json({ingredient, ingredients});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menambah bahan baku.';
      res.status(message.includes('UNIQUE') ? 409 : 400).json({
        error: message.includes('UNIQUE') ? 'Nama bahan baku sudah ada.' : message,
      });
    }
  });

  router.put('/staff/ingredients/:id', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const {name, unit, stock_qty, min_qty} = req.body as {
        name?: string;
        unit?: string;
        stock_qty?: number;
        min_qty?: number;
      };
      const ingredient = updateIngredient(
        id,
        name ?? '',
        unit ?? 'pcs',
        Number(stock_qty ?? 0),
        Number(min_qty ?? 0)
      );
      if (!ingredient) { res.status(404).json({error: 'Bahan baku tidak ditemukan.'}); return; }
      const ingredients = getIngredients();
      broadcastStaff('ingredients:updated', {ingredients});
      res.json({ingredient, ingredients});
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal memperbarui bahan baku.';
      res.status(message.includes('UNIQUE') ? 409 : 400).json({
        error: message.includes('UNIQUE') ? 'Nama bahan baku sudah ada.' : message,
      });
    }
  });

  router.delete('/staff/ingredients/:id', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const ok = deleteIngredient(Number(req.params.id));
      if (!ok) { res.status(404).json({error: 'Bahan baku tidak ditemukan.'}); return; }
      const ingredients = getIngredients();
      broadcastStaff('ingredients:updated', {ingredients});
      res.json({ingredients});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menghapus bahan baku.'});
    }
  });

  router.post('/staff/ingredients/:id/adjust', requireRole('kitchen', 'admin'), (req: Request, res: Response) => {
    try {
      const delta = Number(req.body?.delta);
      const note = typeof req.body?.note === 'string' ? req.body.note : '';
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 100000) {
        res.status(400).json({error: 'Jumlah penyesuaian stok tidak valid.'});
        return;
      }
      const ingredient = adjustIngredientStock(
        Number(req.params.id),
        delta,
        delta > 0 ? 'restock' : 'usage',
        note
      );
      if (!ingredient) { res.status(404).json({error: 'Bahan baku tidak ditemukan.'}); return; }
      const ingredients = getIngredients();
      const movements = getStockMovements(50);
      broadcastStaff('ingredients:updated', {ingredients});
      res.json({ingredient, ingredients, movements});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menyesuaikan stok.'});
    }
  });

  router.post('/staff/ingredients/:id/waste', requireRole('kitchen', 'admin'), (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const qty = Number(req.body?.qty);
      const note = typeof req.body?.note === 'string' ? req.body.note : '';
      if (!Number.isFinite(qty) || qty <= 0) {
        res.status(400).json({error: 'Jumlah waste harus lebih dari 0.'});
        return;
      }
      const current = getIngredients().find((item) => item.id === id);
      if (!current) { res.status(404).json({error: 'Bahan baku tidak ditemukan.'}); return; }
      if (qty > current.stock_qty) {
        res.status(400).json({error: 'Jumlah waste melebihi stok yang tersedia.'});
        return;
      }
      const ingredient = adjustIngredientStock(id, -qty, 'waste', note);
      if (!ingredient) { res.status(400).json({error: 'Gagal mencatat waste.'}); return; }
      const ingredients = getIngredients();
      const movements = getStockMovements(50);
      broadcastStaff('ingredients:updated', {ingredients});
      res.json({ingredient, ingredients, movements});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal mencatat waste.'});
    }
  });

  router.get('/staff/stock-movements', requireRole('kitchen', 'admin'), (_req: Request, res: Response) => {
    res.json({movements: getStockMovements(50)});
  });

  router.get('/staff/kitchen-report', requireRole('kitchen', 'admin'), (req: Request, res: Response) => {
    try {
      const date = typeof req.query.date === 'string' ? req.query.date : undefined;
      res.json({report: getKitchenReport(date)});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal memuat laporan dapur.'});
    }
  });

  router.get('/staff/stock-opnames', requireRole('kitchen', 'admin'), (_req: Request, res: Response) => {
    res.json({opnames: getStockOpnames(20)});
  });

  router.post('/staff/stock-opnames', requireRole('kitchen', 'admin'), (req: Request, res: Response) => {
    try {
      const body = req.body as {
        note?: string;
        items?: Array<{ingredientId: number; actualQty: number}>;
      };
      const items = Array.isArray(body.items) ? body.items.slice(0, 200) : [];
      const opname = createStockOpname(items, body.note ?? '');
      const ingredients = getIngredients();
      const opnames = getStockOpnames(20);
      broadcastStaff('ingredients:updated', {ingredients});
      broadcastStaff('stock-opname:created', {opname});
      res.status(201).json({opname, opnames, ingredients});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menyimpan stok opname.'});
    }
  });

  router.post('/staff/menus', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const body = req.body as {
        category_id: number;
        name: string;
        description?: string;
        ingredients?: string;
        calories?: number;
        prep_minutes?: number;
        base_price: number;
        image_url?: string;
        is_available?: boolean;
        options?: Array<{group_label: string; option_name: string; extra_price: number; is_default?: boolean}>;
      };
      const categoryId = Number(body.category_id);
      if (!Number.isInteger(categoryId) || !categoryExists(categoryId)) {
        res.status(400).json({error: 'Kategori menu tidak valid atau tidak ditemukan.'});
        return;
      }
      const name = String(body.name ?? '').trim().slice(0, 80);
      const basePrice = Number(body.base_price);
      if (!name || !Number.isFinite(basePrice) || basePrice < 0) {
        res.status(400).json({error: 'Nama menu dan harga valid wajib diisi.'});
        return;
      }
      const imgUrl = (body.image_url || '/src/assets/images/dish_wagyu_donburi_1795105691046.jpg').trim();
      if (!isSafeImageUrl(imgUrl)) {
        res.status(400).json({error: 'URL foto hidangan tidak valid.'});
        return;
      }

      db.exec('BEGIN IMMEDIATE');
      let menuId = 0;
      try {
        const maxSort = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM menus').get() as {m: number}).m;
        const result = db
          .prepare(
            `INSERT INTO menus (
              category_id, name, description, ingredients, calories, prep_minutes,
              base_price, image_url, crop_size, crop_pos, tray_slot_json, is_available, sort_order
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '118% 118%', '50% 50%', NULL, ?, ?)`
          )
          .run(
            categoryId,
            name,
            String(body.description ?? '').trim().slice(0, 500),
            String(body.ingredients ?? '').trim().slice(0, 400),
            Math.max(0, Math.round(Number(body.calories || 0))),
            Math.max(1, Math.round(Number(body.prep_minutes || 10))),
            Math.round(basePrice),
            imgUrl,
            body.is_available === false ? 0 : 1,
            maxSort + 1
          );
        menuId = Number(result.lastInsertRowid);

        const opts = Array.isArray(body.options) ? body.options.slice(0, 20) : [];
        const insertOpt = db.prepare(
          'INSERT INTO menu_options (menu_id, group_label, option_name, extra_price, is_default) VALUES (?, ?, ?, ?, ?)'
        );
        opts.forEach((o, i) => {
          const optName = String(o.option_name ?? '').trim().slice(0, 50);
          if (optName) {
            insertOpt.run(
              menuId,
              String(o.group_label || 'Sajian').trim().slice(0, 40),
              optName,
              Math.max(0, Math.round(Number(o.extra_price || 0))),
              o.is_default || i === 0 ? 1 : 0
            );
          }
        });
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const menus = getMenus();
     const tables = getTables();
      broadcastStaff('menus:updated', {menus});
      broadcastAllTables('menus:updated', {menus});
      res.status(201).json({menu: menus.find((m) => m.id === menuId), menus});
    } catch {
      res.status(400).json({error: 'Gagal menambah menu. Periksa kembali isian Anda.'});
    }
  });

  router.put('/staff/menus/:id', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const menuId = Number(req.params.id);
      if (!Number.isInteger(menuId) || menuId <= 0) {
        res.status(400).json({error: 'ID menu tidak valid.'});
        return;
      }
      const body = req.body as {
        category_id: number;
        name: string;
        description?: string;
        ingredients?: string;
        calories?: number;
        prep_minutes?: number;
        base_price: number;
        image_url?: string;
        is_available?: boolean;
        options?: Array<{group_label: string; option_name: string; extra_price: number; is_default?: boolean}>;
      };
      const categoryId = Number(body.category_id);
      if (!Number.isInteger(categoryId) || !categoryExists(categoryId)) {
        res.status(400).json({error: 'Kategori menu tidak valid atau tidak ditemukan.'});
        return;
      }
      const name = String(body.name ?? '').trim().slice(0, 80);
      const basePrice = Number(body.base_price);
      if (!name || !Number.isFinite(basePrice) || basePrice < 0) {
        res.status(400).json({error: 'Nama menu dan harga valid wajib diisi.'});
        return;
      }
      const imgUrl = (body.image_url || '/src/assets/images/dish_wagyu_donburi_1795105691046.jpg').trim();
      if (!isSafeImageUrl(imgUrl)) {
        res.status(400).json({error: 'URL foto hidangan tidak valid.'});
        return;
      }

      db.exec('BEGIN IMMEDIATE');
      try {
        const upd = db
          .prepare(
            `UPDATE menus SET
              category_id = ?, name = ?, description = ?, ingredients = ?,
              calories = ?, prep_minutes = ?, base_price = ?, image_url = ?, is_available = ?
             WHERE id = ?`
          )
          .run(
            categoryId,
            name,
            String(body.description ?? '').trim().slice(0, 500),
            String(body.ingredients ?? '').trim().slice(0, 400),
            Math.max(0, Math.round(Number(body.calories || 0))),
            Math.max(1, Math.round(Number(body.prep_minutes || 10))),
            Math.round(basePrice),
            imgUrl,
            body.is_available === false ? 0 : 1,
            menuId
          );

        if (upd.changes === 0) {
          db.exec('ROLLBACK');
          res.status(404).json({error: 'Menu tidak ditemukan.'});
          return;
        }

        if (Array.isArray(body.options)) {
          db.prepare('DELETE FROM menu_options WHERE menu_id = ?').run(menuId);
          const insertOpt = db.prepare(
            'INSERT INTO menu_options (menu_id, group_label, option_name, extra_price, is_default) VALUES (?, ?, ?, ?, ?)'
          );
          body.options.slice(0, 20).forEach((o, i) => {
            const optName = String(o.option_name ?? '').trim().slice(0, 50);
            if (optName) {
              insertOpt.run(
                menuId,
                String(o.group_label || 'Sajian').trim().slice(0, 40),
                optName,
                Math.max(0, Math.round(Number(o.extra_price || 0))),
                o.is_default || i === 0 ? 1 : 0
              );
            }
          });
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      const menus = getMenus();
      broadcastStaff('menus:updated', {menus});
      broadcastAllTables('menus:updated', {menus});
      res.json({menu: menus.find((m) => m.id === menuId), menus});
    } catch {
      res.status(400).json({error: 'Gagal memperbarui menu. Periksa kembali isian Anda.'});
    }
  });

  router.patch('/staff/menus/:id/availability', requireRole('admin'), (req: Request, res: Response) => {
    const menuId = Number(req.params.id);
    const isAvailable = Boolean(req.body?.is_available);
    const upd = db.prepare('UPDATE menus SET is_available = ? WHERE id = ?').run(isAvailable ? 1 : 0, menuId);
    if (upd.changes === 0) {
      res.status(404).json({error: 'Menu tidak ditemukan.'});
      return;
    }
    const menus = getMenus();
    broadcastStaff('menus:updated', {menus});
    broadcastAllTables('menus:updated', {menus});
    res.json({menus});
  });

  router.delete('/staff/menus/:id', requireRole('admin'), (req: Request, res: Response) => {
    const menuId = Number(req.params.id);
    const del = db.prepare('DELETE FROM menus WHERE id = ?').run(menuId);
    if (del.changes === 0) {
      res.status(404).json({error: 'Menu tidak ditemukan.'});
      return;
    }
    const menus = getMenus();
    broadcastStaff('menus:updated', {menus});
    broadcastAllTables('menus:updated', {menus});
    res.json({menus});
  });

  router.post('/staff/tables', requireRole('admin'), (req: Request, res: Response) => {
    try {
      const code = String(req.body?.code ?? '').trim();
      if (!/^[a-zA-Z0-9_-]{1,16}$/.test(code)) {
        res.status(400).json({error: 'Kode meja hanya boleh berisi huruf, angka, "-" atau "_" (maks 16 karakter).'});
        return;
      }
      const label = (String(req.body?.label ?? '').trim() || `Meja ${code}`).slice(0, 40);
      db.prepare(
        'INSERT INTO cafe_tables (code, label, qr_token, is_active, current_session_id) VALUES (?, ?, ?, 1, ?)'
      ).run(code, label, crypto.randomBytes(4).toString('hex'), crypto.randomUUID());
      res.status(201).json({tables: getTables(true, true)});
    } catch {
      res.status(400).json({error: 'Kode meja sudah ada atau tidak valid.'});
    }
  });

  router.patch('/staff/tables/:code', requireRole('admin'), (req: Request, res: Response) => {
    const code = String(req.params.code);
    const existing = getTableByCode(code);
    if (!existing) {
      res.status(404).json({error: 'Meja tidak ditemukan.'});
      return;
    }
    const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : existing.is_active;
    const label =
      typeof req.body?.label === 'string' && req.body.label.trim()
        ? req.body.label.trim().slice(0, 40)
        : existing.label;
    db.prepare('UPDATE cafe_tables SET is_active = ?, label = ? WHERE code = ?').run(isActive ? 1 : 0, label, code);
    res.json({tables: getTables(true, true)});
  });

  router.delete('/staff/tables/:code', requireRole('admin'), (req, res) => {
    try {
      const code = String(req.params.code);
      const ok = deleteTable(code);
      if (!ok) { res.status(404).json({error: 'Meja tidak ditemukan.'}); return; }
      res.json({tables: getTables(true, true)});
    } catch (err) {
      res.status(400).json({error: err instanceof Error ? err.message : 'Gagal menghapus meja.'});
    }
  });

  router.post('/staff/tables/:code/rotate-qr', requireRole('admin'), (req: Request, res: Response) => {
    const code = String(req.params.code);
    const newToken = crypto.randomBytes(4).toString('hex');
    const upd = db.prepare('UPDATE cafe_tables SET qr_token = ? WHERE code = ?').run(newToken, code);
    if (upd.changes === 0) {
      res.status(404).json({error: 'Meja tidak ditemukan.'});
      return;
    }
    res.json({tables: getTables(true, true)});
  });

  router.put('/staff/settings', requireRole('admin'), (req: Request, res: Response) => {
    const {cafe_name, tax_percent, service_percent, menu_background_url, pin_kitchen, pin_cashier, pin_admin} = req.body as {
      cafe_name?: string;
      tax_percent?: number;
      service_percent?: number;
      menu_background_url?: string;
      pin_kitchen?: string;
      pin_cashier?: string;
      pin_admin?: string;
    };
    if (typeof cafe_name === 'string' && cafe_name.trim()) {
      setSetting('cafe_name', cafe_name.trim().slice(0, 60));
    }
    if (tax_percent !== undefined && Number.isFinite(Number(tax_percent))) {
      setSetting('tax_percent', String(Math.max(0, Math.min(30, Number(tax_percent)))));
    }
    if (service_percent !== undefined && Number.isFinite(Number(service_percent))) {
      setSetting('service_percent', String(Math.max(0, Math.min(30, Number(service_percent)))));
    }
    if (typeof menu_background_url === 'string' && menu_background_url.trim()) {
      if (!isSafeImageUrl(menu_background_url.trim())) {
        res.status(400).json({error: 'URL background tidak valid.'});
        return;
      }
      setSetting('menu_background_url', menu_background_url.trim());
    }
    const pinUpdates: Array<[StaffRole, string | undefined]> = [
      ['kitchen', pin_kitchen],
      ['cashier', pin_cashier],
      ['admin', pin_admin],
    ];
    for (const [role, pin] of pinUpdates) {
      if (typeof pin === 'string' && pin.trim()) {
        if (pin.trim().length < 4) {
          res.status(400).json({error: `PIN ${role} minimal 4 karakter.`});
          return;
        }
        updateStaffPin(pin.trim(), role);
      }
    }
    if (pinUpdates.some(([, pin]) => typeof pin === 'string' && pin.trim())) {
      // Refresh current admin cookie to the new token version
      const refreshedToken = createStaffToken('admin');
      res.cookie(STAFF_COOKIE_NAME, refreshedToken, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 1000 * 60 * 60 * 24 * 7,
      });
    }
    const settings = getPublicSettings();
    broadcastStaff('settings:updated', {settings});
    broadcastAllTables('settings:updated', {settings});
    res.json({settings});
  });

  return router;
}
