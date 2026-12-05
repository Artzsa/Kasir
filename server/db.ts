import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import type {
  CafeSettings,
  CafeTable,
  Category,
  Ingredient,
  KitchenReport,
  KitchenReportOrder,
  MenuItem,
  MenuOption,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  StaffRole,
  StockMovement,
  StockMovementReason,
  StockOpname,
  StockOpnameItem,
} from '../src/types.ts';

const dataDir = path.resolve(process.cwd(), 'data');
fs.mkdirSync(dataDir, {recursive: true});

const dbPath = path.join(dataDir, 'tokokita.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPinHash(pin: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const candidate = crypto.scryptSync(pin, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cafe_tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 4,
      qr_token TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      current_session_id TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ingredients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      unit TEXT NOT NULL DEFAULT 'pcs',
      stock_qty REAL NOT NULL DEFAULT 0,
      min_qty REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_opnames (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_opname_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      opname_id INTEGER NOT NULL REFERENCES stock_opnames(id) ON DELETE CASCADE,
      ingredient_id INTEGER NOT NULL,
      ingredient_name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'pcs',
      system_qty REAL NOT NULL,
      actual_qty REAL NOT NULL,
      difference REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ingredient_id INTEGER NOT NULL,
      ingredient_name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'pcs',
      delta REAL NOT NULL,
      stock_after REAL NOT NULL,
      reason TEXT NOT NULL DEFAULT 'adjust',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS menus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      ingredients TEXT NOT NULL DEFAULT '',
      calories INTEGER NOT NULL DEFAULT 0,
      prep_minutes INTEGER NOT NULL DEFAULT 10,
      base_price INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      crop_size TEXT NOT NULL DEFAULT '135% 135%',
      crop_pos TEXT NOT NULL DEFAULT '50% 50%',
      tray_slot_json TEXT,
      is_available INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS menu_options (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_id INTEGER NOT NULL REFERENCES menus(id) ON DELETE CASCADE,
      group_label TEXT NOT NULL DEFAULT 'Sajian',
      option_name TEXT NOT NULL,
      extra_price INTEGER NOT NULL DEFAULT 0,
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      table_id INTEGER NOT NULL REFERENCES cafe_tables(id),
      table_code TEXT NOT NULL,
      table_label TEXT NOT NULL,
      table_session_id TEXT NOT NULL,
      guest_name TEXT NOT NULL DEFAULT '',
      guest_phone TEXT NOT NULL DEFAULT '',
      visit_type TEXT NOT NULL DEFAULT 'walkin',
      status TEXT NOT NULL DEFAULT 'pending',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      payment_method TEXT,
      subtotal INTEGER NOT NULL,
      service_charge INTEGER NOT NULL DEFAULT 0,
      tax INTEGER NOT NULL DEFAULT 0,
      grand_total INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      menu_id INTEGER REFERENCES menus(id) ON DELETE SET NULL,
      menu_name TEXT NOT NULL,
      selected_option TEXT NOT NULL DEFAULT '',
      unit_price INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );
  `);

  // Safe migration for existing DBs created before qr_token was added
  const tableCols = db.prepare('PRAGMA table_info(cafe_tables)').all() as Array<{name: string}>;
  if (!tableCols.some((c) => c.name === 'qr_token')) {
    db.exec("ALTER TABLE cafe_tables ADD COLUMN qr_token TEXT NOT NULL DEFAULT ''");
  }
  if (!tableCols.some((c) => c.name === 'capacity')) {
    db.exec("ALTER TABLE cafe_tables ADD COLUMN capacity INTEGER NOT NULL DEFAULT 4");
  }

  const orderCols = db.prepare('PRAGMA table_info(orders)').all() as Array<{name: string}>;
  if (!orderCols.some((c) => c.name === 'guest_name')) {
    db.exec("ALTER TABLE orders ADD COLUMN guest_name TEXT NOT NULL DEFAULT ''");
  }
  if (!orderCols.some((c) => c.name === 'guest_phone')) {
    db.exec("ALTER TABLE orders ADD COLUMN guest_phone TEXT NOT NULL DEFAULT ''");
  }
  if (!orderCols.some((c) => c.name === 'visit_type')) {
    db.exec("ALTER TABLE orders ADD COLUMN visit_type TEXT NOT NULL DEFAULT 'walkin'");
  }
  if (!orderCols.some((c) => c.name === 'guest_count')) {
    db.exec("ALTER TABLE orders ADD COLUMN guest_count INTEGER NOT NULL DEFAULT 1");
  }
  if (!orderCols.some((c) => c.name === 'reserved_table_code')) {
    db.exec("ALTER TABLE orders ADD COLUMN reserved_table_code TEXT");
  }
}

function seedInitialData(): void {
  const defaultSettings: Array<[string, string]> = [
    ['cafe_name', 'TokoKita'],
    ['tax_percent', '10'],
    ['service_percent', '0'],
    ['menu_background_url', '/src/assets/images/dining_bistro_room_1795105688512.jpg'],
    ['token_version', '1'],
    ['auth_secret', crypto.randomBytes(32).toString('hex')],
  ];
  const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v);
  }

  // Migrate plaintext staff_pin (if any) to salted scrypt hash
  const existingHash = getSetting('staff_pin_hash');
  if (!existingHash) {
    const legacyPin = getSetting('staff_pin') || process.env.STAFF_PIN || '1234';
    setSetting('staff_pin_hash', hashPin(legacyPin));
    db.prepare("DELETE FROM settings WHERE key = 'staff_pin'").run();
  }

  const legacyHash = getSetting('staff_pin_hash');
  const roleDefaults: Array<[StaffRole, string]> = [
    ['admin', legacyHash || hashPin('1234')],
    ['kitchen', hashPin('1234')],
    ['cashier', hashPin('1234')],
  ];
  for (const [role, fallback] of roleDefaults) {
    const key = `staff_pin_hash_${role}`;
    if (!getSetting(key)) setSetting(key, fallback);
  }

  const tableCount = (db.prepare('SELECT COUNT(*) AS cnt FROM cafe_tables').get() as {cnt: number}).cnt;
  if (tableCount === 0) {
    const insertTable = db.prepare(
      'INSERT INTO cafe_tables (code, label, qr_token, is_active, current_session_id) VALUES (?, ?, ?, 1, ?)'
    );
    for (let i = 1; i <= 8; i++) {
      const code = String(i).padStart(2, '0');
      insertTable.run(code, `Meja ${code}`, crypto.randomBytes(4).toString('hex'), crypto.randomUUID());
    }
  } else {
    // Backfill qr_token for tables from older schema
    const emptyQrRows = db
      .prepare("SELECT id FROM cafe_tables WHERE qr_token IS NULL OR qr_token = ''")
      .all() as Array<{id: number}>;
    const updQr = db.prepare('UPDATE cafe_tables SET qr_token = ? WHERE id = ?');
    for (const row of emptyQrRows) {
      updQr.run(crypto.randomBytes(4).toString('hex'), row.id);
    }
  }

  const catCount = (db.prepare('SELECT COUNT(*) AS cnt FROM categories').get() as {cnt: number}).cnt;
  if (catCount === 0) {
    const insertCat = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)');
    insertCat.run('Utama', 1);
    insertCat.run('Pendamping', 2);
    insertCat.run('Minuman', 3);
    insertCat.run('Penutup', 4);
  }

  const menuCount = (db.prepare('SELECT COUNT(*) AS cnt FROM menus').get() as {cnt: number}).cnt;
  if (menuCount === 0) {
    const getCatId = (name: string) =>
      (db.prepare('SELECT id FROM categories WHERE name = ?').get(name) as {id: number}).id;

    const insertMenu = db.prepare(`
      INSERT INTO menus (
        category_id, name, description, ingredients, calories, prep_minutes,
        base_price, image_url, crop_size, crop_pos, tray_slot_json, is_available, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    const insertOpt = db.prepare(`
      INSERT INTO menu_options (menu_id, group_label, option_name, extra_price, is_default)
      VALUES (?, ?, ?, ?, ?)
    `);

    const seedMenus = [
      {
        cat: 'Utama',
        name: 'Wagyu Donburi',
        desc: 'Irisan daging wagyu A4 yang dipanggang sekejap dengan api besar hingga tepinya terkaramelisasi, disajikan di atas nasi melati pulen dengan glasir saus tare manis-gurih.',
        ing: 'Wagyu A4 panggang · Nasi melati hangat · Telur ajitama · Daun bawang bakar · Wijen sangrai',
        cal: 620,
        prep: 12,
        price: 98000,
        img: '/src/assets/images/dish_wagyu_donburi_1795105691046.jpg',
        cropSize: '143% 143%',
        cropPos: '50% 50%',
        slot: {left: '12%', top: '43%', width: '35%'},
        optsLabel: 'Kematangan',
        opts: [
          {name: 'Medium', extra: 0, def: true},
          {name: 'Well Done', extra: 0, def: false},
          {name: 'Extra Wagyu', extra: 28000, def: false},
        ],
      },
      {
        cat: 'Utama',
        name: 'Truffle Tagliatelle',
        desc: 'Pasta tagliatelle buatan tangan yang dimasak al dente lalu dibalut emulsi mentega black truffle yang harum, diperkaya serutan keju parmesan tua dan daun basil segar.',
        ing: 'Tagliatelle segar · Pasta black truffle · Mentega Prancis · Parmesan 24 bulan · Micro basil',
        cal: 540,
        prep: 14,
        price: 86000,
        img: '/src/assets/images/dish_truffle_pasta_1795105691015.jpg',
        cropSize: '125% 125%',
        cropPos: '50.5% 50.5%',
        slot: {left: '40%', top: '10%', width: '33%'},
        optsLabel: 'Porsi',
        opts: [
          {name: 'Reguler', extra: 0, def: true},
          {name: 'Jumbo', extra: 15000, def: false},
          {name: '+ Parmesan', extra: 8000, def: false},
        ],
      },
      {
        cat: 'Pendamping',
        name: 'Crispy Chili Gyoza',
        desc: 'Lima potong gyoza isian ayam dan udang cincang dengan bagian dasar kulit yang digoreng renyah keemasan, disiram minyak cabai aromatik buatan dapur.',
        ing: 'Isian ayam & udang · Kulit gyoza tipis · Chili oil bawang putih · Daun kucai · Wijen putih',
        cal: 290,
        prep: 8,
        price: 42000,
        img: '/src/assets/images/dish_crispy_gyoza_1795105691454.jpg',
        cropSize: '126.5% 126.5%',
        cropPos: '50% 50%',
        slot: {left: '9%', top: '10%', width: '24%'},
        optsLabel: 'Level Pedas',
        opts: [
          {name: 'Original', extra: 0, def: true},
          {name: 'Sedang', extra: 0, def: false},
          {name: 'Pedas', extra: 0, def: false},
        ],
      },
      {
        cat: 'Minuman',
        name: 'Uji Iced Matcha',
        desc: 'Seduhan teh hijau seremonial asal Uji yang dikocok hingga berbusa halus, dituangkan berlapis di atas susu dingin dan es batu kristal dengan rasa umami yang lembut.',
        ing: 'Matcha seremonial Uji · Susu segar dingin · Sirup tebu ringan · Es batu kristal',
        cal: 180,
        prep: 4,
        price: 38000,
        img: '/src/assets/images/dish_iced_matcha_1795105692138.jpg',
        cropSize: '169% 169%',
        cropPos: '50% 51%',
        slot: {left: '74%', top: '10%', width: '19%'},
        optsLabel: 'Sajian',
        opts: [
          {name: 'Normal Ice', extra: 0, def: true},
          {name: 'Less Ice', extra: 0, def: false},
          {name: 'Oat Milk', extra: 8000, def: false},
        ],
      },
      {
        cat: 'Penutup',
        name: 'Basque Cheesecake',
        desc: 'Kue keju panggang suhu tinggi khas San Sebastián dengan permukaan karamel gelap dan bagian tengah yang lumer lembut, ditemani krim mascarpone dan buah beri segar.',
        ing: 'Cream cheese panggang · Krim mascarpone vanila · Stroberi, blueberry & blackberry · Remah biskuit',
        cal: 360,
        prep: 5,
        price: 48000,
        img: '/src/assets/images/dish_burnt_cheesecake_1795105691384.jpg',
        cropSize: '139% 139%',
        cropPos: '50% 50%',
        slot: {left: '64%', top: '52%', width: '25%'},
        optsLabel: 'Pendamping',
        opts: [
          {name: 'Berry', extra: 0, def: true},
          {name: 'Caramel', extra: 4000, def: false},
          {name: 'Polos', extra: 0, def: false},
        ],
      },
    ];

    seedMenus.forEach((m, idx) => {
      const result = insertMenu.run(
        getCatId(m.cat),
        m.name,
        m.desc,
        m.ing,
        m.cal,
        m.prep,
        m.price,
        m.img,
        m.cropSize,
        m.cropPos,
        JSON.stringify(m.slot),
        idx + 1
      );
      const menuId = Number(result.lastInsertRowid);
      for (const opt of m.opts) {
        insertOpt.run(menuId, m.optsLabel, opt.name, opt.extra, opt.def ? 1 : 0);
      }
    });
  }
}

initSchema();
seedInitialData();

export function getSetting(key: string): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as {value: string} | undefined;
  return row ? row.value : '';
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value
  );
}

export function verifyStaffPin(pin: string, role: StaffRole): boolean {
  const stored = getSetting(`staff_pin_hash_${role}`);
  if (!stored) return false;
  return verifyPinHash(pin, stored);
}

export function updateStaffPin(newPin: string, role: StaffRole): void {
  setSetting(`staff_pin_hash_${role}`, hashPin(newPin));
  const nextVer = Number(getSetting('token_version') || '1') + 1;
  setSetting('token_version', String(nextVer));
}

export function getPublicSettings(): CafeSettings {
  return {
    cafe_name: getSetting('cafe_name') || 'TokoKita',
    tax_percent: Number(getSetting('tax_percent') || '10'),
    service_percent: Number(getSetting('service_percent') || '0'),
    menu_background_url:
      getSetting('menu_background_url') || '/src/assets/images/dining_bistro_room_1795105688512.jpg',
  };
}

export function getCategories(): Category[] {
  return db.prepare('SELECT id, name, sort_order FROM categories ORDER BY sort_order ASC, id ASC').all() as unknown as Category[];
}

export function categoryExists(id: number): boolean {
  const row = db.prepare('SELECT 1 AS ok FROM categories WHERE id = ?').get(id) as {ok: number} | undefined;
  return Boolean(row);
}

export function getTables(includeBilling = false, includeQrToken = false): CafeTable[] {
  const rows = db
    .prepare('SELECT id, code, label, capacity, qr_token, is_active, current_session_id FROM cafe_tables ORDER BY code ASC')
    .all() as Array<{
    id: number;
    code: string;
    label: string;
    capacity: number;
    qr_token: string;
    is_active: number;
    current_session_id: string;
  }>;
 
  return rows.map((r) => {
    const table: CafeTable = {
      id: r.id,
      code: r.code,
      label: r.label,
      capacity: r.capacity,
      is_active: Boolean(r.is_active),
      current_session_id: r.current_session_id,
    };
    if (includeQrToken) {
      table.qr_token = r.qr_token;
    }
    if (includeBilling) {
      const agg = db
        .prepare(
          `SELECT COUNT(*) AS cnt, COALESCE(SUM(grand_total), 0) AS total
           FROM orders
           WHERE table_id = ? AND table_session_id = ? AND payment_status = 'unpaid' AND status != 'cancelled'`
        )
        .get(r.id, r.current_session_id) as {cnt: number; total: number};
      table.unpaid_count = agg.cnt;
      table.unpaid_total = agg.total;
    }
    return table;
  });
}

export function getTableByCode(code: string, includeQrToken = false): CafeTable | null {
  const r = db
    .prepare('SELECT id, code, label, capacity, qr_token, is_active, current_session_id FROM cafe_tables WHERE code = ?')
    .get(code) as
    | {
        id: number;
        code: string;
        label: string;
        capacity: number;
        qr_token: string;
        is_active: number;
        current_session_id: string;
      }
    | undefined;
  if (!r) return null;
  const table: CafeTable = {
    id: r.id,
    code: r.code,
    label: r.label,
    capacity: r.capacity,
    is_active: Boolean(r.is_active),
    current_session_id: r.current_session_id,
  };
  if (includeQrToken) {
    table.qr_token = r.qr_token;
  }
  return table;
}

export function verifyTableQr(code: string, qrToken: string): CafeTable | null {
  const table = getTableByCode(code, true);
  if (!table || !table.is_active || !table.qr_token || !qrToken) return null;
  const a = Buffer.from(qrToken);
  const b = Buffer.from(table.qr_token);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const {qr_token: _omit, ...publicTable} = table;
  return publicTable;
}

export function getMenus(): MenuItem[] {
  const menuRows = db
    .prepare(
      `SELECT m.*, c.name AS category_name
       FROM menus m
       JOIN categories c ON c.id = m.category_id
       ORDER BY m.sort_order ASC, m.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const optionRows = db
    .prepare('SELECT id, menu_id, group_label, option_name, extra_price, is_default FROM menu_options ORDER BY id ASC')
    .all() as Array<{
    id: number;
    menu_id: number;
    group_label: string;
    option_name: string;
    extra_price: number;
    is_default: number;
  }>;

  const optsByMenu = new Map<number, MenuOption[]>();
  for (const o of optionRows) {
    const arr = optsByMenu.get(o.menu_id) ?? [];
    arr.push({
      id: o.id,
      menu_id: o.menu_id,
      group_label: o.group_label,
      option_name: o.option_name,
      extra_price: o.extra_price,
      is_default: Boolean(o.is_default),
    });
    optsByMenu.set(o.menu_id, arr);
  }

  return menuRows.map((m) => {
    let traySlot: {left: string; top: string; width: string} | null = null;
    if (typeof m.tray_slot_json === 'string' && m.tray_slot_json) {
      try {
        traySlot = JSON.parse(m.tray_slot_json);
      } catch {
        traySlot = null;
      }
    }
    const id = Number(m.id);
    return {
      id,
      category_id: Number(m.category_id),
      category_name: String(m.category_name),
      name: String(m.name),
      description: String(m.description),
      ingredients: String(m.ingredients),
      calories: Number(m.calories),
      prep_minutes: Number(m.prep_minutes),
      base_price: Number(m.base_price),
      image_url: String(m.image_url),
      crop_size: String(m.crop_size),
      crop_pos: String(m.crop_pos),
      tray_slot: traySlot,
      is_available: Boolean(m.is_available),
      sort_order: Number(m.sort_order),
      options: optsByMenu.get(id) ?? [],
    };
  });
}

function hydrateOrders(orderRows: Array<Record<string, unknown>>): Order[] {
  if (orderRows.length === 0) return [];
  const ids = orderRows.map((o) => Number(o.id));
  const placeholders = ids.map(() => '?').join(',');
  const itemRows = db
    .prepare(`SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`)
    .all(...ids) as unknown as OrderItem[];

  const itemsByOrder = new Map<number, OrderItem[]>();
  for (const item of itemRows) {
    const arr = itemsByOrder.get(item.order_id) ?? [];
    arr.push(item);
    itemsByOrder.set(item.order_id, arr);
  }

  return orderRows.map((o) => ({
    id: Number(o.id),
    order_number: String(o.order_number),
    table_id: Number(o.table_id),
    table_code: String(o.table_code),
    table_label: String(o.table_label),
    table_session_id: String(o.table_session_id),
    guest_name: String(o.guest_name ?? ''),
    guest_phone: String(o.guest_phone ?? ''),
    visit_type: (o.visit_type === 'reservation' ? 'reservation' : 'walkin'),
    guest_count: Number(o.guest_count || 1),
    reserved_table_code: o.reserved_table_code ? String(o.reserved_table_code) : null,
    status: o.status as OrderStatus,
    payment_status: o.payment_status as 'unpaid' | 'paid',
    payment_method: (o.payment_method as PaymentMethod) ?? null,
    subtotal: Number(o.subtotal),
    service_charge: Number(o.service_charge),
    tax: Number(o.tax),
    grand_total: Number(o.grand_total),
    created_at: String(o.created_at),
    updated_at: String(o.updated_at),
    items: itemsByOrder.get(Number(o.id)) ?? [],
  }));
}

export function getActiveTableOrders(tableCode: string, sessionId: string): Order[] {
  const rows = db
    .prepare(
      `SELECT * FROM orders
       WHERE table_code = ? AND table_session_id = ? AND payment_status = 'unpaid' AND status != 'cancelled'
       ORDER BY id DESC`
    )
    .all(tableCode, sessionId) as Array<Record<string, unknown>>;
  return hydrateOrders(rows);
}

export function getStaffOrders(limit = 120): Order[] {
  const rows = db
    .prepare(
      `SELECT * FROM orders
       WHERE payment_status = 'unpaid' OR datetime(created_at) >= datetime('now', '-1 day')
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(limit) as Array<Record<string, unknown>>;
  return hydrateOrders(rows);
}

export interface CreateOrderInputItem {
  menuId: number;
  optionId: number | null;
  qty: number;
  notes?: string;
}

export function createOrderForTable(
  tableCode: string,
  qrToken: string,
  items: CreateOrderInputItem[],
  guestName = '',
  guestPhone = '',
  visitType: 'walkin' | 'reservation' = 'walkin',
  guestCount = 1,
  reservedTableCode: string | null = null
): Order {
  const table = verifyTableQr(tableCode, qrToken);
  if (!table) {
    throw new Error('Token QR meja tidak valid atau meja sedang nonaktif. Silakan scan ulang QR Code di meja Anda.');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Keranjang pesanan tidak boleh kosong.');
  }
  if (items.length > 50) {
    throw new Error('Maksimal 50 baris item per pengiriman pesanan.');
  }

  const settings = getPublicSettings();
  const resolvedItems: Array<{
    menuId: number;
    menuName: string;
    selectedOption: string;
    unitPrice: number;
    qty: number;
    notes: string;
  }> = [];

  for (const reqItem of items) {
    if (!Number.isInteger(reqItem.menuId) || reqItem.menuId <= 0) {
      throw new Error('ID menu tidak valid.');
    }
    if (
      reqItem.optionId !== null &&
      reqItem.optionId !== undefined &&
      (!Number.isInteger(reqItem.optionId) || reqItem.optionId <= 0)
    ) {
      throw new Error('ID varian tidak valid.');
    }
    const qty = Number(reqItem.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
      throw new Error('Jumlah porsi tidak valid.');
    }
    const menu = db
      .prepare('SELECT id, name, base_price, is_available FROM menus WHERE id = ?')
      .get(reqItem.menuId) as
      | {id: number; name: string; base_price: number; is_available: number}
      | undefined;
    if (!menu) {
      throw new Error('Salah satu menu tidak ditemukan.');
    }
    if (!menu.is_available) {
      throw new Error(`Maaf, menu "${menu.name}" baru saja habis.`);
    }

    let selectedOption = 'Standar';
    let extraPrice = 0;

    if (reqItem.optionId !== null && reqItem.optionId !== undefined) {
      const opt = db
        .prepare('SELECT id, option_name, extra_price FROM menu_options WHERE id = ? AND menu_id = ?')
        .get(reqItem.optionId, menu.id) as {id: number; option_name: string; extra_price: number} | undefined;
      if (!opt) {
        throw new Error(`Varian untuk "${menu.name}" tidak valid.`);
      }
      selectedOption = opt.option_name;
      extraPrice = opt.extra_price;
    } else {
      const defaultOpt = db
        .prepare('SELECT option_name, extra_price FROM menu_options WHERE menu_id = ? ORDER BY is_default DESC, id ASC LIMIT 1')
        .get(menu.id) as {option_name: string; extra_price: number} | undefined;
      if (defaultOpt) {
        selectedOption = defaultOpt.option_name;
        extraPrice = defaultOpt.extra_price;
      }
    }

    const cleanNotes = String(reqItem.notes ?? '').trim().slice(0, 120);
    resolvedItems.push({
      menuId: menu.id,
      menuName: menu.name,
      selectedOption,
      unitPrice: menu.base_price + extraPrice,
      qty,
      notes: cleanNotes,
    });
  }

  const subtotal = resolvedItems.reduce((sum, it) => sum + it.unitPrice * it.qty, 0);
  const serviceCharge = Math.round((subtotal * settings.service_percent) / 100);
  const tax = Math.round(((subtotal + serviceCharge) * settings.tax_percent) / 100);
  const grandTotal = subtotal + serviceCharge + tax;
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    const maxIdRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM orders').get() as {max_id: number};
    const nextSeq = maxIdRow.max_id + 1;
    const orderNumber = `TK-${String(nextSeq).padStart(4, '0')}`;

    const res = db
      .prepare(
        `INSERT INTO orders (
          order_number, table_id, table_code, table_label, table_session_id,
          guest_name, guest_phone, visit_type, guest_count, reserved_table_code,
          status, payment_status, payment_method, subtotal, service_charge, tax, grand_total, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'unpaid', NULL, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        orderNumber,
        table.id,
        table.code,
        table.label,
        table.current_session_id,
        String(guestName || '').trim().slice(0, 80),
        String(guestPhone || '').trim().slice(0, 30),
        visitType === 'reservation' ? 'reservation' : 'walkin',
        Math.max(1, Math.round(Number(guestCount || 1))),
        reservedTableCode ? String(reservedTableCode).trim() : null,
        subtotal,
        serviceCharge,
        tax,
        grandTotal,
        now,
        now
      );

    const orderId = Number(res.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO order_items (order_id, menu_id, menu_name, selected_option, unit_price, qty, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of resolvedItems) {
      insertItem.run(orderId, item.menuId, item.menuName, item.selectedOption, item.unitPrice, item.qty, item.notes);
    }

    db.exec('COMMIT');
    const created = hydrateOrders(
      db.prepare('SELECT * FROM orders WHERE id = ?').all(orderId) as Array<Record<string, unknown>>
    );
    return created[0];
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served'],
  served: [],
  cancelled: [],
};

export function updateOrderStatus(orderId: number, status: OrderStatus): Order | null {
  if (!Number.isInteger(orderId) || orderId <= 0) {
    throw new Error('ID pesanan tidak valid.');
  }
  const existing = db
    .prepare('SELECT id, status, payment_status FROM orders WHERE id = ?')
    .get(orderId) as {id: number; status: OrderStatus; payment_status: 'unpaid' | 'paid'} | undefined;
  if (!existing) return null;

  if (existing.payment_status === 'paid') {
    throw new Error('Pesanan yang sudah lunas tidak dapat diubah statusnya.');
  }

  const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
  if (!allowed.includes(status)) {
    throw new Error(`Transisi status dari "${existing.status}" ke "${status}" tidak diperbolehkan.`);
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, now, orderId);
  const rows = db.prepare('SELECT * FROM orders WHERE id = ?').all(orderId) as Array<Record<string, unknown>>;
  return hydrateOrders(rows)[0] ?? null;
}

export function settleTableBill(
  tableCode: string,
  paymentMethod: Exclude<PaymentMethod, null>
): {table: CafeTable; settledCount: number; settledTotal: number} {
  const table = getTableByCode(tableCode);
  if (!table) {
    throw new Error('Meja tidak ditemukan.');
  }

  const now = new Date().toISOString();
  const newSessionId = crypto.randomUUID();

  db.exec('BEGIN IMMEDIATE');
  try {
    const agg = db
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(grand_total), 0) AS total
         FROM orders
         WHERE table_id = ? AND table_session_id = ? AND payment_status = 'unpaid' AND status != 'cancelled'`
      )
      .get(table.id, table.current_session_id) as {cnt: number; total: number};

    db.prepare(
      `UPDATE orders
       SET payment_status = 'paid',
           payment_method = ?,
           status = CASE WHEN status IN ('pending', 'preparing', 'ready') THEN 'served' ELSE status END,
           updated_at = ?
       WHERE table_id = ? AND table_session_id = ? AND payment_status = 'unpaid' AND status != 'cancelled'`
    ).run(paymentMethod, now, table.id, table.current_session_id);

    db.prepare('UPDATE cafe_tables SET current_session_id = ? WHERE id = ?').run(newSessionId, table.id);

    db.exec('COMMIT');
    return {
      table: {...table, current_session_id: newSessionId, unpaid_count: 0, unpaid_total: 0},
      settledCount: agg.cnt,
      settledTotal: agg.total,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}


export function createCategory(name: string, sortOrder: number = 0): Category {
  const n = String(name || '').trim().slice(0, 40);
  if (!n) throw new Error('Nama kategori wajib diisi.');
  const res = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run(n, Math.max(0, Math.round(sortOrder)));
  return db.prepare('SELECT id, name, sort_order FROM categories WHERE id = ?').get(Number(res.lastInsertRowid)) as unknown as Category;
}

export function updateCategory(id: number, name: string, sortOrder?: number): Category | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  const n = String(name || '').trim().slice(0, 40);
  if (!n) throw new Error('Nama kategori wajib diisi.');
  const existing = db.prepare('SELECT sort_order FROM categories WHERE id = ?').get(id) as {sort_order: number} | undefined;
  if (!existing) return null;
  const so = sortOrder !== undefined ? Math.max(0, Math.round(Number(sortOrder))) : existing.sort_order;
  db.prepare('UPDATE categories SET name = ?, sort_order = ? WHERE id = ?').run(n, so, id);
  return db.prepare('SELECT id, name, sort_order FROM categories WHERE id = ?').get(id) as unknown as Category;
}

export function deleteCategory(id: number): boolean {
  if (!Number.isInteger(id) || id <= 0) return false;
  const used = db.prepare('SELECT COUNT(*) AS cnt FROM menus WHERE category_id = ?').get(id) as {cnt: number} | undefined;
  if (used && used.cnt > 0) throw new Error('Kategori masih dipakai oleh menu. Hapus/pindahkan menu terlebih dahulu.');
  const res = db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  return res.changes > 0;
}


export function deleteTable(code: string): boolean {
  const res = db.prepare('DELETE FROM cafe_tables WHERE code = ?').run(code);
  return res.changes > 0;
}

function hydrateIngredient(row: Record<string, unknown>): Ingredient {
  return {
    id: Number(row.id),
    name: String(row.name),
    unit: String(row.unit),
    stock_qty: Number(row.stock_qty),
    min_qty: Number(row.min_qty),
    updated_at: String(row.updated_at),
  };
}

export function getIngredients(): Ingredient[] {
  const rows = db
    .prepare(
      `SELECT id, name, unit, stock_qty, min_qty, updated_at
       FROM ingredients
       ORDER BY name COLLATE NOCASE ASC`
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map(hydrateIngredient);
}

export function createIngredient(
  name: string,
  unit: string,
  stockQty: number,
  minQty: number
): Ingredient {
  const n = String(name || '').trim().slice(0, 60);
  if (!n) throw new Error('Nama bahan baku wajib diisi.');
  const u = String(unit || 'pcs').trim().slice(0, 12) || 'pcs';
  const stock = Math.max(0, Number(stockQty) || 0);
  const min = Math.max(0, Number(minQty) || 0);
  const res = db
    .prepare(
      'INSERT INTO ingredients (name, unit, stock_qty, min_qty, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(n, u, stock, min, new Date().toISOString());
  return hydrateIngredient(
    db.prepare('SELECT * FROM ingredients WHERE id = ?').get(Number(res.lastInsertRowid)) as Record<
      string,
      unknown
    >
  );
}

export function updateIngredient(
  id: number,
  name: string,
  unit: string,
  stockQty: number,
  minQty: number
): Ingredient | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  const existing = db.prepare('SELECT id FROM ingredients WHERE id = ?').get(id);
  if (!existing) return null;
  const n = String(name || '').trim().slice(0, 60);
  if (!n) throw new Error('Nama bahan baku wajib diisi.');
  const u = String(unit || 'pcs').trim().slice(0, 12) || 'pcs';
  const stock = Math.max(0, Number(stockQty) || 0);
  const min = Math.max(0, Number(minQty) || 0);
  db.prepare(
    'UPDATE ingredients SET name = ?, unit = ?, stock_qty = ?, min_qty = ?, updated_at = ? WHERE id = ?'
  ).run(n, u, stock, min, new Date().toISOString(), id);
  return hydrateIngredient(
    db.prepare('SELECT * FROM ingredients WHERE id = ?').get(id) as Record<string, unknown>
  );
}

export function deleteIngredient(id: number): boolean {
  if (!Number.isInteger(id) || id <= 0) return false;
  const res = db.prepare('DELETE FROM ingredients WHERE id = ?').run(id);
  return res.changes > 0;
}

export function adjustIngredientStock(
  id: number,
  delta: number,
  reason: StockMovementReason = 'adjust',
  note = ''
): Ingredient | null {
  if (!Number.isInteger(id) || id <= 0) return null;
  if (!Number.isFinite(delta) || delta === 0) return null;
  const row = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  const current = hydrateIngredient(row);
  const after = Math.max(0, current.stock_qty + delta);
  const appliedDelta = after - current.stock_qty;
  if (appliedDelta === 0) return current;
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE ingredients SET stock_qty = ?, updated_at = ? WHERE id = ?').run(
      after,
      now,
      id
    );
    db.prepare(
      `INSERT INTO stock_movements (
        ingredient_id, ingredient_name, unit, delta, stock_after, reason, note, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      current.name,
      current.unit,
      appliedDelta,
      after,
      reason,
      String(note || '').trim().slice(0, 200),
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return hydrateIngredient(
    db.prepare('SELECT * FROM ingredients WHERE id = ?').get(id) as Record<string, unknown>
  );
}

function hydrateStockMovement(row: Record<string, unknown>): StockMovement {
  return {
    id: Number(row.id),
    ingredient_id: Number(row.ingredient_id),
    ingredient_name: String(row.ingredient_name),
    unit: String(row.unit),
    delta: Number(row.delta),
    stock_after: Number(row.stock_after),
    reason: String(row.reason) as StockMovementReason,
    note: String(row.note),
    created_at: String(row.created_at),
  };
}

export function getStockMovements(limit = 50): StockMovement[] {
  const safeLimit = Math.max(1, Math.min(100, Math.round(limit)));
  const rows = db
    .prepare(
      `SELECT id, ingredient_id, ingredient_name, unit, delta, stock_after, reason, note, created_at
       FROM stock_movements
       ORDER BY id DESC
       LIMIT ?`
    )
    .all(safeLimit) as Array<Record<string, unknown>>;
  return rows.map(hydrateStockMovement);
}

function hydrateStockOpname(
  row: Record<string, unknown>,
  items: StockOpnameItem[]
): StockOpname {
  return {
    id: Number(row.id),
    note: String(row.note),
    created_at: String(row.created_at),
    items,
  };
}

function getStockOpnameItems(opnameId: number): StockOpnameItem[] {
  const rows = db
    .prepare(
      `SELECT id, opname_id, ingredient_id, ingredient_name, unit, system_qty, actual_qty, difference
       FROM stock_opname_items
       WHERE opname_id = ?
       ORDER BY ingredient_name COLLATE NOCASE ASC`
    )
    .all(opnameId) as Array<Record<string, unknown>>;
  return rows.map((row) => ({
    id: Number(row.id),
    opname_id: Number(row.opname_id),
    ingredient_id: Number(row.ingredient_id),
    ingredient_name: String(row.ingredient_name),
    unit: String(row.unit),
    system_qty: Number(row.system_qty),
    actual_qty: Number(row.actual_qty),
    difference: Number(row.difference),
  }));
}

export function getStockOpnames(limit = 20): StockOpname[] {
  const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
  const rows = db
    .prepare('SELECT id, note, created_at FROM stock_opnames ORDER BY id DESC LIMIT ?')
    .all(safeLimit) as Array<Record<string, unknown>>;
  return rows.map((row) => hydrateStockOpname(row, getStockOpnameItems(Number(row.id))));
}

export function getStockOpname(id: number): StockOpname | null {
  const row = db.prepare('SELECT id, note, created_at FROM stock_opnames WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) return null;
  return hydrateStockOpname(row, getStockOpnameItems(id));
}

export function createStockOpname(
  items: Array<{ingredientId: number; actualQty: number}>,
  note = ''
): StockOpname {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Tidak ada bahan baku yang dihitung.');
  }
  const resolved: Array<{
    ingredient: Ingredient;
    actualQty: number;
  }> = [];
  for (const item of items) {
    const ingredientId = Number(item.ingredientId);
    if (!Number.isInteger(ingredientId) || ingredientId <= 0) {
      throw new Error('Bahan baku tidak valid.');
    }
    const row = db.prepare('SELECT * FROM ingredients WHERE id = ?').get(ingredientId) as
      | Record<string, unknown>
      | undefined;
    if (!row) throw new Error('Bahan baku tidak ditemukan.');
    const actualQty = Number(item.actualQty);
    if (!Number.isFinite(actualQty) || actualQty < 0) {
      throw new Error('Stok fisik tidak valid.');
    }
    resolved.push({ingredient: hydrateIngredient(row), actualQty});
  }

  db.exec('BEGIN IMMEDIATE');
  try {
    const now = new Date().toISOString();
    const opnameRes = db
      .prepare('INSERT INTO stock_opnames (note, created_at) VALUES (?, ?)')
      .run(String(note || '').trim().slice(0, 200), now);
    const opnameId = Number(opnameRes.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO stock_opname_items (
        opname_id, ingredient_id, ingredient_name, unit, system_qty, actual_qty, difference
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    const updateStock = db.prepare(
      'UPDATE ingredients SET stock_qty = ?, updated_at = ? WHERE id = ?'
    );
    for (const entry of resolved) {
      updateStock.run(entry.actualQty, now, entry.ingredient.id);
      insertItem.run(
        opnameId,
        entry.ingredient.id,
        entry.ingredient.name,
        entry.ingredient.unit,
        entry.ingredient.stock_qty,
        entry.actualQty,
        entry.actualQty - entry.ingredient.stock_qty
      );
    }
    db.exec('COMMIT');
    const created = getStockOpname(opnameId);
    if (!created) throw new Error('Gagal menyimpan stok opname.');
    return created;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getKitchenReport(date?: string): KitchenReport {
  const now = new Date();
  const localToday = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  let dateKey =
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : localToday;
  let start = new Date(`${dateKey}T00:00:00`);
  if (Number.isNaN(start.getTime())) {
    dateKey = localToday;
    start = new Date(`${dateKey}T00:00:00`);
  }
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const rows = db
    .prepare(
      `SELECT
         o.id, o.order_number, o.table_label, o.table_code, o.status, o.created_at, o.updated_at,
         COUNT(oi.id) AS item_lines, COALESCE(SUM(oi.qty), 0) AS total_qty
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.created_at >= ? AND o.created_at < ?
       GROUP BY o.id
       ORDER BY o.id ASC`
    )
    .all(startIso, endIso) as Array<Record<string, unknown>>;

  const orders: KitchenReportOrder[] = rows.map((row) => ({
    id: Number(row.id),
    order_number: String(row.order_number),
    table_label: String(row.table_label),
    table_code: String(row.table_code),
    status: String(row.status) as OrderStatus,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    item_lines: Number(row.item_lines),
    total_qty: Number(row.total_qty),
  }));

  const cancelled = orders.filter((o) => o.status === 'cancelled').length;
  const served = orders.filter((o) => o.status === 'served').length;
  const active = orders.filter(
    (o) => o.status === 'pending' || o.status === 'preparing' || o.status === 'ready'
  ).length;
  const items = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.total_qty, 0);

  const durations = orders
    .filter((o) => o.status === 'served')
    .map(
      (o) =>
        (new Date(o.updated_at).getTime() - new Date(o.created_at).getTime()) / 60000
    )
    .filter((minutes) => Number.isFinite(minutes) && minutes >= 0);
  const avgMinutes =
    durations.length > 0
      ? Math.round((durations.reduce((sum, m) => sum + m, 0) / durations.length) * 10) / 10
      : 0;

  const topMenuRows = db
    .prepare(
      `SELECT oi.menu_name AS name, SUM(oi.qty) AS qty
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.created_at >= ? AND o.created_at < ? AND o.status != 'cancelled'
       GROUP BY oi.menu_name
       ORDER BY qty DESC
       LIMIT 10`
    )
    .all(startIso, endIso) as Array<{name: string; qty: number}>;

  return {
    date: dateKey,
    totals: {
      orders: orders.length,
      items,
      served,
      cancelled,
      active,
    },
    avg_minutes: avgMinutes,
    top_menus: topMenuRows.map((row) => ({name: String(row.name), qty: Number(row.qty)})),
    orders,
  };
}
