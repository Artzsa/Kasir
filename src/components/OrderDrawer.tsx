import {useEffect, useState} from 'react';
import {AlertTriangle, CheckCircle2, Clock, CookingPot, Minus, Plus, Receipt, Trash2, X} from 'lucide-react';
import type {CafeSettings, CartEntry, MenuItem, Order, OrderStatus} from '../types.ts';
import {fmtRp, fmtTime} from '../utils/format.ts';

interface OrderDrawerProps {
  open: boolean;
  initialTab?: 'cart' | 'orders';
  tableLabel: string;
  qrValid: boolean;
  settings: CafeSettings;
  menus: MenuItem[];
  cart: CartEntry[];
  activeOrders: Order[];
  submitting: boolean;
  submitError: string;
  lastOrderNumber: string | null;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onClearCart: () => void;
  onSubmitOrder: () => void;
}

const STATUS_META: Record<OrderStatus, {label: string; cls: string}> = {
  pending: {label: 'Menunggu Dapur', cls: 'bg-amber-100 text-amber-900 border-amber-200'},
  preparing: {label: 'Sedang Dimasak', cls: 'bg-orange-100 text-orange-900 border-orange-200'},
  ready: {label: 'Siap Diantar', cls: 'bg-emerald-100 text-emerald-900 border-emerald-200'},
  served: {label: 'Sudah Diantar', cls: 'bg-stone-200 text-stone-800 border-stone-300'},
  cancelled: {label: 'Dibatalkan', cls: 'bg-red-100 text-red-800 border-red-200'},
};

export function OrderDrawer({
  open,
  initialTab = 'cart',
  tableLabel,
  qrValid,
  settings,
  menus,
  cart,
  activeOrders,
  submitting,
  submitError,
  lastOrderNumber,
  onClose,
  onUpdateQty,
  onClearCart,
  onSubmitOrder,
}: OrderDrawerProps) {
  const [tab, setTab] = useState<'cart' | 'orders'>(initialTab);

  // Sync tab whenever the drawer opens with a requested initialTab
  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  const menuById = new Map(menus.map((m) => [m.id, m]));
  const hasSoldOutInCart = cart.some((c) => {
    const m = menuById.get(c.menuId);
    return !m || !m.is_available;
  });

  const subtotal = cart.reduce((sum, c) => sum + c.unitPrice * c.qty, 0);
  const serviceCharge = Math.round((subtotal * settings.service_percent) / 100);
  const tax = Math.round(((subtotal + serviceCharge) * settings.tax_percent) / 100);
  const grandTotal = subtotal + serviceCharge + tax;
  const totalQty = cart.reduce((sum, c) => sum + c.qty, 0);

  const openBillTotal = activeOrders.reduce((sum, o) => sum + o.grand_total, 0);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        onClick={onClose}
        className="fixed inset-0 bg-stone-950/35 backdrop-blur-xs transition-opacity"
      />

      <aside
        aria-label="Pesanan Meja"
        className="glass relative z-10 w-full sm:w-[420px] h-full sm:h-[calc(100%-24px)] sm:my-3 sm:mr-3 sm:rounded-[26px] p-5 flex flex-col gap-4 text-stone-900"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-stone-900/10">
          <div>
            <h2 className="font-serif-display text-xl font-bold leading-tight">{tableLabel}</h2>
            <p className="text-xs text-stone-600 mt-0.5">
              Pesan sekarang, bayar nanti di kasir {settings.cafe_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="w-9 h-9 rounded-full bg-stone-900/8 hover:bg-stone-900/15 grid place-items-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-stone-900/8">
          <button
            type="button"
            onClick={() => setTab('cart')}
            className={`h-9 rounded-xl text-xs font-bold transition cursor-pointer ${
              tab === 'cart' ? 'bg-stone-900 text-[#FAF8F5] shadow-sm' : 'text-stone-700'
            }`}
          >
            Tatakan ({totalQty})
          </button>
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`h-9 rounded-xl text-xs font-bold transition cursor-pointer ${
              tab === 'orders' ? 'bg-stone-900 text-[#FAF8F5] shadow-sm' : 'text-stone-700'
            }`}
          >
            Pesanan Aktif ({activeOrders.length})
          </button>
        </div>

        {tab === 'cart' ? (
          <>
            <div className="flex-1 overflow-y-auto pr-1 space-y-2">
              {!qrValid && (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-amber-900 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Anda sedang dalam <strong>Mode Pratinjau</strong>. Scan QR Code di meja Anda
                    untuk mengirim pesanan ke dapur.
                  </span>
                </div>
              )}

              {lastOrderNumber && cart.length === 0 && (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-emerald-950 text-xs space-y-1">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    Pesanan {lastOrderNumber} Terkirim!
                  </div>
                  <p className="leading-relaxed">
                    Dapur sedang menyiapkan hidangan Anda. Anda bisa pantau status di tab{' '}
                    <strong>Pesanan Aktif</strong> atau tambah pesanan lagi kapan saja.
                  </p>
                </div>
              )}

              {cart.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-center px-4 text-stone-500">
                  <p className="font-serif-display text-base font-semibold text-stone-800">
                    Tatakan masih kosong
                  </p>
                  <p className="text-xs mt-1 max-w-[26ch]">
                    Pilih menu dan tekan Tambah ke Tatakan untuk mulai memesan.
                  </p>
                </div>
              ) : (
                cart.map((entry) => {
                  const menu = menuById.get(entry.menuId);
                  if (!menu) return null;
                  const unavailable = !menu.is_available;
                  return (
                    <div
                      key={entry.key}
                      className={`flex items-center gap-3 py-2.5 border-b border-stone-900/8 last:border-b-0 ${
                        unavailable ? 'opacity-65' : ''
                      }`}
                    >
                      <div
                        className={`w-12 h-12 rounded-full shrink-0 bg-no-repeat shadow ${
                          unavailable ? 'grayscale' : ''
                        }`}
                        style={{
                          backgroundImage: `url("${menu.image_url}")`,
                          backgroundSize: menu.crop_size || '125% 125%',
                          backgroundPosition: menu.crop_pos || '50% 50%',
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-semibold truncate flex items-center gap-1.5">
                          <span className="truncate">{menu.name}</span>
                          {unavailable && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 shrink-0">
                              Habis
                            </span>
                          )}
                        </div>
                        <div className="text-[11.5px] text-stone-600">{entry.optionName}</div>
                        {entry.notes && (
                          <div className="text-[11px] text-[#9A3412] italic truncate">
                            Catatan: {entry.notes}
                          </div>
                        )}
                        <div className="text-xs font-bold text-[#9A3412] tabular-nums mt-0.5">
                          {fmtRp(entry.unitPrice * entry.qty)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(entry.key, -1)}
                          aria-label={`Kurangi ${menu.name}`}
                          className="w-8 h-8 rounded-full bg-stone-900/8 hover:bg-stone-900/15 grid place-items-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-5 text-center text-xs font-bold tabular-nums">
                          {entry.qty}
                        </span>
                        <button
                          type="button"
                          disabled={unavailable}
                          onClick={() => onUpdateQty(entry.key, 1)}
                          aria-label={`Tambah ${menu.name}`}
                          className="w-8 h-8 rounded-full bg-stone-900/8 hover:bg-stone-900/15 disabled:opacity-35 grid place-items-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {hasSoldOutInCart && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800 font-medium">
                Ada menu di tatakan yang baru saja habis. Hapus item bertanda &ldquo;Habis&rdquo;
                untuk melanjutkan.
              </div>
            )}

            {submitError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800 font-medium">
                {submitError}
              </div>
            )}

            <div className="pt-3 border-t border-stone-900/10 space-y-2">
              <div className="flex justify-between text-xs text-stone-600 tabular-nums">
                <span>Subtotal</span>
                <span>{fmtRp(subtotal)}</span>
              </div>
              {settings.service_percent > 0 && (
                <div className="flex justify-between text-xs text-stone-600 tabular-nums">
                  <span>Layanan ({settings.service_percent}%)</span>
                  <span>{fmtRp(serviceCharge)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs text-stone-600 tabular-nums">
                <span>Pajak PB1 ({settings.tax_percent}%)</span>
                <span>{fmtRp(tax)}</span>
              </div>
              <div className="flex justify-between text-base font-bold text-stone-900 tabular-nums pt-1">
                <span>Estimasi Total</span>
                <span>{fmtRp(grandTotal)}</span>
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClearCart}
                  disabled={cart.length === 0 || submitting}
                  className="h-11 px-3.5 rounded-xl bg-stone-900/8 hover:bg-stone-900/14 disabled:opacity-35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Kosongkan
                </button>
                <button
                  type="button"
                  onClick={onSubmitOrder}
                  disabled={cart.length === 0 || submitting || !qrValid || hasSoldOutInCart}
                  className="flex-1 h-11 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-35 text-[#FAF8F5] text-sm font-bold transition cursor-pointer"
                >
                  {submitting ? 'Mengirim...' : 'Kirim ke Dapur'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto pr-1 space-y-3">
              {activeOrders.length === 0 ? (
                <div className="h-56 flex flex-col items-center justify-center text-center px-4 text-stone-500">
                  <Receipt className="w-8 h-8 mb-2 opacity-45" />
                  <p className="font-serif-display text-base font-semibold text-stone-800">
                    Belum ada pesanan dikirim
                  </p>
                  <p className="text-xs mt-1 max-w-[26ch]">
                    Pesanan yang sudah dikirim ke dapur akan muncul dan terpantau langsung di sini.
                  </p>
                </div>
              ) : (
                activeOrders.map((order) => {
                  const badge = STATUS_META[order.status] ?? STATUS_META.pending;
                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl bg-white/75 border border-stone-900/10 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-bold text-stone-900">
                            {order.order_number}
                          </span>
                          <span className="text-[11px] text-stone-500 ml-2 inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {fmtTime(order.created_at)}
                          </span>
                        </div>
                        <span
                          className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${badge.cls}`}
                        >
                          <CookingPot className="w-3 h-3" />
                          {badge.label}
                        </span>
                      </div>

                      <div className="space-y-1 border-t border-stone-200/80 pt-2">
                        {order.items.map((it) => (
                          <div key={it.id} className="flex justify-between text-xs gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold">{it.qty}×</span> {it.menu_name}{' '}
                              <span className="text-stone-500">({it.selected_option})</span>
                              {it.notes && (
                                <div className="text-[11px] text-[#9A3412] italic">
                                  Catatan: {it.notes}
                                </div>
                              )}
                            </div>
                            <span className="font-semibold tabular-nums shrink-0">
                              {fmtRp(it.unit_price * it.qty)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-between text-xs font-bold text-stone-900 pt-1.5 border-t border-stone-200/80 tabular-nums">
                        <span>Total Pesanan</span>
                        <span>{fmtRp(order.grand_total)}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 border-t border-stone-900/10 space-y-2">
              <div className="flex justify-between items-center">
                <div>
                  <div className="text-xs font-semibold text-stone-600">Total Tagihan Meja (Open Bill)</div>
                  <div className="text-[11px] text-stone-500">Bayar di kasir saat selesai makan</div>
                </div>
                <div className="text-lg font-bold text-[#9A3412] tabular-nums">
                  {fmtRp(openBillTotal)}
                </div>
              </div>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
