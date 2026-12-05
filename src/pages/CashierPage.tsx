import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Banknote,
  CheckCircle2,
  CreditCard,
  LogOut,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import {StaffPinGate} from '../components/StaffPinGate.tsx';
import type {CafeSettings, CafeTable, Order, PaymentMethod} from '../types.ts';
import {apiFetch, fmtRp, fmtTime, playOrderBell} from '../utils/format.ts';

function CashierBoard({onLogout}: {onLogout: () => void}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [settings, setSettings] = useState<CafeSettings>({
    cafe_name: 'TokoKita',
    tax_percent: 10,
    service_percent: 0,
    menu_background_url: '/src/assets/images/dining_bistro_room_1795105688512.jpg',
  });
  const [selectedTableCode, setSelectedTableCode] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<Exclude<PaymentMethod, null>>('cash');
  const [settling, setSettling] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const data = await apiFetch<{orders: Order[]; tables: CafeTable[]; settings: CafeSettings}>(
        '/api/staff/orders',
        {},
        true
      );
      setOrders(data.orders);
      setTables(data.tables);
      setSettings(data.settings);
      setSelectedTableCode((prev) => {
        if (prev && data.tables.some((t) => t.code === prev)) return prev;
        const firstOccupied = data.tables.find((t) => (t.unpaid_count ?? 0) > 0);
        return firstOccupied?.code || data.tables[0]?.code || '';
      });
    } catch {
      // handled by gate if 401
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const es = new EventSource('/api/staff/stream', {withCredentials: true});
    es.addEventListener('order:created', () => {
      playOrderBell();
      loadData();
    });
    es.addEventListener('order:updated', () => loadData());
    es.addEventListener('table:settled', () => loadData());
    es.addEventListener('settings:updated', () => loadData());
    return () => es.close();
  }, [loadData]);

  const selectedTable = tables.find((t) => t.code === selectedTableCode) ?? null;

  const tableUnpaidOrders = useMemo(() => {
    if (!selectedTable) return [];
    return orders.filter(
      (o) =>
        o.table_code === selectedTable.code &&
        o.table_session_id === selectedTable.current_session_id &&
        o.payment_status === 'unpaid' &&
        o.status !== 'cancelled'
    );
  }, [orders, selectedTable]);

  const paidOrders = useMemo(
    () => orders.filter((o) => o.payment_status === 'paid').slice(0, 12),
    [orders]
  );

  const billSubtotal = tableUnpaidOrders.reduce((s, o) => s + o.subtotal, 0);
  const billService = tableUnpaidOrders.reduce((s, o) => s + o.service_charge, 0);
  const billTax = tableUnpaidOrders.reduce((s, o) => s + o.tax, 0);
  const billTotal = tableUnpaidOrders.reduce((s, o) => s + o.grand_total, 0);

  const handleSettle = async () => {
    if (!selectedTable || tableUnpaidOrders.length === 0) return;
    if (
      !window.confirm(
        `Konfirmasi pembayaran ${fmtRp(billTotal)} untuk ${selectedTable.label} dan kosongkan sesi meja?`
      )
    ) {
      return;
    }
    setSettling(true);
    try {
      await apiFetch(
        `/api/staff/tables/${encodeURIComponent(selectedTable.code)}/settle`,
        {
          method: 'POST',
          body: JSON.stringify({paymentMethod}),
        },
        true
      );
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyelesaikan tagihan.');
    } finally {
      setSettling(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EFEAE1] text-stone-900">
      <header className="no-print sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-stone-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#9A3412] text-white grid place-items-center">
            <Receipt className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif-display text-lg font-bold leading-tight">
              Kasir {settings.cafe_name}
            </h1>
            <p className="text-xs text-stone-500">Rekap Open Bill per meja &amp; pelunasan</p>
          </div>
        </div>

        <nav className="flex items-center gap-2 text-xs font-semibold">
          <a href="/kasir" className="px-3 py-1.5 rounded-lg bg-stone-900 text-white">
            Kasir
          </a>
          <button
            type="button"
            onClick={loadData}
            className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-stone-200 grid place-items-center cursor-pointer"
            title="Segarkan"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-red-100 text-stone-700 hover:text-red-700 grid place-items-center cursor-pointer"
            title="Keluar"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </nav>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="no-print lg:col-span-7 space-y-5">
          <div>
            <h2 className="font-serif-display text-base font-bold mb-3">Status Meja</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {tables.map((t) => {
                const hasBill = (t.unpaid_count ?? 0) > 0;
                const selected = t.code === selectedTableCode;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTableCode(t.code)}
                    className={`rounded-2xl p-3.5 text-left border transition cursor-pointer ${
                      selected
                        ? 'ring-2 ring-[#9A3412] border-[#9A3412] bg-white shadow'
                        : hasBill
                        ? 'bg-amber-50 border-amber-300 hover:bg-amber-100/70'
                        : 'bg-white/80 border-stone-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-sm">{t.label}</span>
                      {hasBill ? (
                        <span className="w-2.5 h-2.5 rounded-full bg-[#9A3412]" />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-full bg-stone-300" />
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 mt-1">
                      {hasBill ? `${t.unpaid_count} pesanan aktif` : 'Kosong'}
                    </div>
                    <div className="text-sm font-bold text-stone-900 tabular-nums mt-1.5">
                      {fmtRp(t.unpaid_total ?? 0)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white/85 rounded-2xl border border-stone-200 p-4 space-y-3">
            <h3 className="font-serif-display text-sm font-bold">Riwayat Lunas Terbaru</h3>
            {paidOrders.length === 0 ? (
              <p className="text-xs text-stone-500">Belum ada transaksi lunas hari ini.</p>
            ) : (
              <div className="divide-y divide-stone-100">
                {paidOrders.map((o) => (
                  <div key={o.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold">{o.table_label}</span> ·{' '}
                      <span className="text-stone-600">{o.order_number}</span> ·{' '}
                      <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        {o.payment_method || 'cash'}
                      </span>
                    </div>
                    <div className="font-bold tabular-nums">{fmtRp(o.grand_total)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="bg-white rounded-3xl border border-stone-200 shadow-sm p-5 space-y-4 print:border-0 print:shadow-none print:rounded-none">
            <div className="flex items-start justify-between border-b border-stone-200 pb-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#9A3412]">
                  {settings.cafe_name}
                </p>
                <h2 className="font-serif-display text-xl font-bold">
                  {selectedTable ? `Tagihan ${selectedTable.label}` : 'Pilih Meja'}
                </h2>
                <p className="text-[11px] text-stone-500">
                  {new Date().toLocaleDateString('id-ID', {
                    dateStyle: 'medium',
                  })}
                </p>
              </div>
              {tableUnpaidOrders.length > 0 && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print h-9 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Struk
                </button>
              )}
            </div>

            {tableUnpaidOrders.length === 0 ? (
              <div className="py-12 text-center text-xs text-stone-500">
                Belum ada tagihan terbuka untuk meja ini.
              </div>
            ) : (
              <>
                <div className="space-y-3 max-h-[340px] overflow-y-auto print:max-h-none print:overflow-visible pr-1">
                  {tableUnpaidOrders.map((order) => (
                    <div key={order.id} className="space-y-1.5 pb-2 border-b border-dashed border-stone-200 last:border-b-0">
                      <div className="flex justify-between text-[11px] font-semibold text-stone-500">
                        <span>
                          {order.order_number} · {fmtTime(order.created_at)}
                        </span>
                        <span className="uppercase">{order.status}</span>
                      </div>
                      {order.items.map((it) => (
                        <div key={it.id} className="flex justify-between text-xs gap-2">
                          <div>
                            <span className="font-semibold">{it.qty}×</span> {it.menu_name}{' '}
                            <span className="text-stone-500">({it.selected_option})</span>
                          </div>
                          <span className="font-semibold tabular-nums">
                            {fmtRp(it.unit_price * it.qty)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-stone-200 space-y-1.5 text-xs">
                  <div className="flex justify-between text-stone-600 tabular-nums">
                    <span>Subtotal</span>
                    <span>{fmtRp(billSubtotal)}</span>
                  </div>
                  {billService > 0 && (
                    <div className="flex justify-between text-stone-600 tabular-nums">
                      <span>Service ({settings.service_percent}%)</span>
                      <span>{fmtRp(billService)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-stone-600 tabular-nums">
                    <span>Pajak PB1 ({settings.tax_percent}%)</span>
                    <span>{fmtRp(billTax)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-stone-900 pt-1.5 tabular-nums">
                    <span>Total Tagihan</span>
                    <span className="text-[#9A3412]">{fmtRp(billTotal)}</span>
                  </div>
                </div>

                <div className="no-print pt-2 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-stone-600 mb-1.5">Metode Pembayaran</p>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        {id: 'cash' as const, label: 'Tunai', icon: Banknote},
                        {id: 'qris_kasir' as const, label: 'QRIS Kasir', icon: QrCode},
                        {id: 'card' as const, label: 'Kartu/EDC', icon: CreditCard},
                      ].map((m) => {
                        const Icon = m.icon;
                        const active = paymentMethod === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPaymentMethod(m.id)}
                            className={`h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                              active
                                ? 'bg-stone-900 text-white border-stone-900'
                                : 'bg-stone-50 text-stone-700 border-stone-200'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={settling}
                    onClick={handleSettle}
                    className="w-full h-11 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{settling ? 'Memproses...' : 'Tandai Lunas & Kosongkan Meja'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

export function CashierPage() {
  return (
    <StaffPinGate title="Kasir & Open Bill" role="cashier">
      {({onLogout}) => <CashierBoard onLogout={onLogout} />}
    </StaffPinGate>
  );
}
