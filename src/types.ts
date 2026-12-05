export type StaffRole = 'kitchen' | 'cashier' | 'admin';

export interface CafeSettings {
  cafe_name: string;
  tax_percent: number;
  service_percent: number;
  menu_background_url: string;
}

export interface CafeTable {
  id: number;
  code: string;
  label: string;
  capacity: number;
  qr_token?: string;
  is_active: boolean;
  current_session_id: string;
  unpaid_count?: number;
  unpaid_total?: number;
}

export interface GuestInfo {
  name: string;
  phone: string;
}

export interface Category {
  id: number;
  name: string;
  sort_order: number;
}

export interface Ingredient {
  id: number;
  name: string;
  unit: string;
  stock_qty: number;
  min_qty: number;
  updated_at: string;
}

export interface StockOpnameItem {
  id: number;
  opname_id: number;
  ingredient_id: number;
  ingredient_name: string;
  unit: string;
  system_qty: number;
  actual_qty: number;
  difference: number;
}

export interface StockOpname {
  id: number;
  note: string;
  created_at: string;
  items: StockOpnameItem[];
}

export type StockMovementReason = 'restock' | 'usage' | 'waste' | 'adjust';

export interface StockMovement {
  id: number;
  ingredient_id: number;
  ingredient_name: string;
  unit: string;
  delta: number;
  stock_after: number;
  reason: StockMovementReason;
  note: string;
  created_at: string;
}

export interface KitchenReportOrder {
  id: number;
  order_number: string;
  table_label: string;
  table_code: string;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
  item_lines: number;
  total_qty: number;
}

export interface KitchenReport {
  date: string;
  totals: {
    orders: number;
    items: number;
    served: number;
    cancelled: number;
    active: number;
  };
  avg_minutes: number;
  top_menus: Array<{name: string; qty: number}>;
  orders: KitchenReportOrder[];
}

export interface MenuOption {
  id: number;
  menu_id: number;
  group_label: string;
  option_name: string;
  extra_price: number;
  is_default: boolean;
}

export interface MenuItem {
  id: number;
  category_id: number;
  category_name: string;
  name: string;
  description: string;
  ingredients: string;
  calories: number;
  prep_minutes: number;
  base_price: number;
  image_url: string;
  crop_size: string;
  crop_pos: string;
  tray_slot: { left: string; top: string; width: string } | null;
  is_available: boolean;
  sort_order: number;
  options: MenuOption[];
}

export type OrderStatus = 'pending' | 'preparing' | 'ready' | 'served' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'paid';
export type PaymentMethod = 'cash' | 'qris_kasir' | 'card' | null;

export interface OrderItem {
  id: number;
  order_id: number;
  menu_id: number | null;
  menu_name: string;
  selected_option: string;
  unit_price: number;
  qty: number;
  notes: string;
}

export interface Order {
  id: number;
  order_number: string;
  table_id: number;
  table_code: string;
  table_label: string;
  table_session_id: string;
  guest_name: string;
  guest_phone: string;
  visit_type: 'walkin' | 'reservation';
  guest_count: number;
  reserved_table_code: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  subtotal: number;
  service_charge: number;
  tax: number;
  grand_total: number;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
}

export interface CartEntry {
  key: string;
  menuId: number;
  optionId: number | null;
  optionName: string;
  unitPrice: number;
  qty: number;
  notes: string;
}

export interface BootstrapPayload {
  settings: CafeSettings;
  table: CafeTable | null;
  qrValid: boolean;
  categories: Category[];
  menus: MenuItem[];
  tables: CafeTable[];
  activeOrders: Order[];
}

export interface NetworkInfo {
  port: number;
  urls: string[];
}
