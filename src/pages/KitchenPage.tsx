import {useCallback, useEffect, useState} from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellOff,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CookingPot,
  Download,
  History,
  LogOut,
  Minus,
  Package,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {StaffPinGate} from '../components/StaffPinGate.tsx';
import type {
  Ingredient,
  KitchenReport,
  Order,
  OrderStatus,
  StockMovement,
  StockOpname,
} from '../types.ts';
import {apiFetch, elapsedMinutes, fmtTime, playOrderBell} from '../utils/format.ts';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function localDateInputValue(date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function printKitchenTicket(order: Order) {
  const win = window.open('', '_blank', 'width=380,height=640');
  if (!win) {
    alert('Popup diblokir. Izinkan popup untuk mencetak tiket dapur.');
    return;
  }
  const itemRows = order.items
    .map(
      (item) => `
        <div class="item">
          <div class="item-head">
            <span class="qty">${item.qty}x</span>
            <span class="name">${escapeHtml(item.menu_name)}</span>
          </div>
          ${item.selected_option ? `<div class="option">${escapeHtml(item.selected_option)}</div>` : ''}
          ${item.notes ? `<div class="notes">Catatan: ${escapeHtml(item.notes)}</div>` : ''}
        </div>`
    )
    .join('');
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Tiket ${escapeHtml(order.order_number)}</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 8px 10px;
    font-family: ui-monospace, "Courier New", monospace;
    color: #111;
    width: 72mm;
  }
  h1 { font-size: 15px; margin: 0 0 2px; text-align: center; letter-spacing: 1px; }
  .meta { text-align: center; font-size: 11px; margin-bottom: 7px; }
  .table { font-size: 20px; font-weight: bold; text-align: center; margin: 3px 0; }
  .number { text-align: center; font-size: 12px; font-weight: bold; margin-bottom: 2px; }
  .guest { text-align: center; font-size: 11px; margin-bottom: 6px; }
  .rule { border-top: 1px dashed #111; margin: 6px 0; }
  .item { margin: 6px 0; page-break-inside: avoid; }
  .item-head { display: flex; gap: 6px; align-items: flex-start; font-size: 13px; font-weight: bold; }
  .qty { min-width: 24px; }
  .name { flex: 1; }
  .option { font-size: 11px; margin-left: 30px; }
  .notes { font-size: 11px; font-weight: bold; margin-left: 30px; border: 1px solid #111; padding: 2px 4px; margin-top: 2px; }
  .footer { text-align: center; font-size: 10px; margin-top: 8px; }
  @media print { body { width: auto; } @page { margin: 4mm; } }
</style>
</head>
<body>
  <h1>DAPUR</h1>
  <div class="meta">${escapeHtml(new Date().toLocaleString('id-ID'))}</div>
  <div class="table">${escapeHtml(order.table_label)}</div>
  <div class="number">${escapeHtml(order.order_number)}</div>
  ${order.guest_name ? `<div class="guest">Tamu: ${escapeHtml(order.guest_name)}</div>` : ''}
  <div class="rule"></div>
  ${itemRows}
  <div class="rule"></div>
  <div class="footer">Masuk: ${escapeHtml(new Date(order.created_at).toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'}))}</div>
</body>
</html>`;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.setTimeout(() => {
    win.print();
  }, 250);
}

function KitchenBoard({onLogout}: {onLogout: () => void}) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState<'active' | 'done'>('active');
  const [muted, setMuted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<'orders' | 'stock' | 'report'>('orders');
  const [search, setSearch] = useState('');
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [adjustingId, setAdjustingId] = useState<number | null>(null);
  const [opnames, setOpnames] = useState<StockOpname[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [showOpname, setShowOpname] = useState(false);
  const [opnameNote, setOpnameNote] = useState('');
  const [opnameValues, setOpnameValues] = useState<Record<number, string>>({});
  const [opnameError, setOpnameError] = useState('');
  const [savingOpname, setSavingOpname] = useState(false);
  const [wasteTarget, setWasteTarget] = useState<Ingredient | null>(null);
  const [wasteQty, setWasteQty] = useState('');
  const [wasteNote, setWasteNote] = useState('');
  const [wasteError, setWasteError] = useState('');
  const [savingWaste, setSavingWaste] = useState(false);
  const [reportDate, setReportDate] = useState(() => localDateInputValue());
  const [report, setReport] = useState<KitchenReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const loadOrders = useCallback(async () => {
    try {
      const data = await apiFetch<{orders: Order[]}>('/api/staff/orders', {}, true);
      setOrders(data.orders);
    } catch {
      // handled by auth gate if 401
    } finally {
      setLoading(false);
    }
  }, []);

  const loadIngredients = useCallback(async () => {
    try {
      const data = await apiFetch<{ingredients: Ingredient[]}>('/api/staff/ingredients', {}, true);
      setIngredients(data.ingredients);
    } catch {
      // handled by auth gate if 401
    }
  }, []);

  const loadOpnames = useCallback(async () => {
    try {
      const data = await apiFetch<{opnames: StockOpname[]}>('/api/staff/stock-opnames', {}, true);
      setOpnames(data.opnames);
    } catch {
      // handled by auth gate if 401
    }
  }, []);

  const loadMovements = useCallback(async () => {
    try {
      const data = await apiFetch<{movements: StockMovement[]}>(
        '/api/staff/stock-movements',
        {},
        true
      );
      setMovements(data.movements);
    } catch {
      // handled by auth gate if 401
    }
  }, []);

  const loadReport = useCallback(async (date: string) => {
    setLoadingReport(true);
    try {
      const data = await apiFetch<{report: KitchenReport}>(
        `/api/staff/kitchen-report?date=${encodeURIComponent(date)}`,
        {},
        true
      );
      setReport(data.report);
    } catch {
      // handled by auth gate if 401
    } finally {
      setLoadingReport(false);
    }
  }, []);

  const adjustStock = async (id: number, delta: number) => {
    setAdjustingId(id);
    try {
      const res = await apiFetch<{ingredients: Ingredient[]; movements: StockMovement[]}>(
        `/api/staff/ingredients/${id}/adjust`,
        {method: 'POST', body: JSON.stringify({delta})},
        true
      );
      setIngredients(res.ingredients);
      setMovements(res.movements);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyesuaikan stok bahan.');
    } finally {
      setAdjustingId(null);
    }
  };

  const openOpname = () => {
    setOpnameValues(
      Object.fromEntries(ingredients.map((ing) => [ing.id, String(ing.stock_qty)]))
    );
    setOpnameNote('');
    setOpnameError('');
    loadOpnames();
    setShowOpname(true);
  };

  const handleSaveOpname = async () => {
    setOpnameError('');
    const items = ingredients.map((ing) => ({
      ingredientId: ing.id,
      actualQty: Number(opnameValues[ing.id]),
    }));
    if (
      items.length === 0 ||
      items.some((item) => !Number.isFinite(item.actualQty) || item.actualQty < 0)
    ) {
      setOpnameError('Isi stok fisik untuk semua bahan dengan angka 0 atau lebih.');
      return;
    }
    setSavingOpname(true);
    try {
      const res = await apiFetch<{ingredients: Ingredient[]; opnames: StockOpname[]}>(
        '/api/staff/stock-opnames',
        {
          method: 'POST',
          body: JSON.stringify({note: opnameNote, items}),
        },
        true
      );
      setIngredients(res.ingredients);
      setOpnames(res.opnames);
      setShowOpname(false);
      setOpnameNote('');
    } catch (err) {
      setOpnameError(err instanceof Error ? err.message : 'Gagal menyimpan stok opname.');
    } finally {
      setSavingOpname(false);
    }
  };

  const openWaste = (ing: Ingredient) => {
    setWasteTarget(ing);
    setWasteQty('');
    setWasteNote('');
    setWasteError('');
  };

  const handleSaveWaste = async () => {
    if (!wasteTarget) return;
    setWasteError('');
    const qty = Number(wasteQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setWasteError('Jumlah waste harus lebih dari 0.');
      return;
    }
    if (qty > wasteTarget.stock_qty) {
      setWasteError('Jumlah waste melebihi stok yang tersedia.');
      return;
    }
    setSavingWaste(true);
    try {
      const res = await apiFetch<{ingredients: Ingredient[]; movements: StockMovement[]}>(
        `/api/staff/ingredients/${wasteTarget.id}/waste`,
        {method: 'POST', body: JSON.stringify({qty, note: wasteNote})},
        true
      );
      setIngredients(res.ingredients);
      setMovements(res.movements);
      setWasteTarget(null);
      setWasteQty('');
      setWasteNote('');
    } catch (err) {
      setWasteError(err instanceof Error ? err.message : 'Gagal mencatat waste.');
    } finally {
      setSavingWaste(false);
    }
  };

  const handleExportReport = () => {
    if (!report) return;
    const rows: string[][] = [
      ['Laporan Dapur', report.date],
      ['Total Pesanan', String(report.totals.orders)],
      ['Total Item', String(report.totals.items)],
      ['Selesai', String(report.totals.served)],
      ['Batal', String(report.totals.cancelled)],
      ['Rata-rata Menit', String(report.avg_minutes)],
      [],
      ['No Pesanan', 'Meja', 'Status', 'Waktu Masuk', 'Item', 'Total Qty'],
      ...report.orders.map((order) => [
        order.order_number,
        order.table_label,
        order.status,
        new Date(order.created_at).toLocaleString('id-ID'),
        String(order.item_lines),
        String(order.total_qty),
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-dapur-${report.date}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    loadOrders();
    loadIngredients();
    loadOpnames();
    loadMovements();
  }, [loadOrders, loadIngredients, loadOpnames, loadMovements]);

  useEffect(() => {
    if (view === 'report') loadReport(reportDate);
  }, [view, reportDate, loadReport]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/staff/stream', {withCredentials: true});

    es.addEventListener('order:created', (e) => {
      const order = JSON.parse((e as MessageEvent).data) as Order;
      setOrders((prev) => (prev.some((o) => o.id === order.id) ? prev : [order, ...prev]));
      if (!muted) playOrderBell();
    });

    es.addEventListener('order:updated', (e) => {
      const updated = JSON.parse((e as MessageEvent).data) as Order;
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    });

    es.addEventListener('table:settled', () => {
      loadOrders();
    });

    es.addEventListener('ingredients:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {ingredients?: Ingredient[]};
      if (payload.ingredients) setIngredients(payload.ingredients);
    });

    es.addEventListener('stock-opname:created', () => {
      loadOpnames();
    });

    return () => es.close();
  }, [muted, loadOrders]);

  const changeStatus = async (orderId: number, status: OrderStatus) => {
    try {
      const res = await apiFetch<{order: Order}>(
        `/api/staff/orders/${orderId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({status}),
        },
        true
      );
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  };

  const visibleOrders = orders
    .filter((o) =>
      filter === 'active'
        ? o.status === 'pending' || o.status === 'preparing' || o.status === 'ready'
        : o.status === 'served' || o.status === 'cancelled'
    )
    .sort((a, b) => (filter === 'active' ? a.id - b.id : b.id - a.id));

  const searchTerm = search.trim().toLowerCase();
  const searchedOrders = searchTerm
    ? visibleOrders.filter((order) => {
        const haystack = [
          order.order_number,
          order.table_label,
          order.table_code,
          order.guest_name,
          ...order.items.map((item) => `${item.menu_name} ${item.selected_option} ${item.notes}`),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(searchTerm);
      })
    : visibleOrders;

  const statusColumns = [
    {
      key: 'pending' as const,
      label: 'Baru',
      hint: 'Menunggu dimasak',
      tone: 'bg-amber-100 text-amber-900',
      orders: searchedOrders.filter((order) => order.status === 'pending'),
    },
    {
      key: 'preparing' as const,
      label: 'Dimasak',
      hint: 'Sedang diproses',
      tone: 'bg-orange-100 text-orange-900',
      orders: searchedOrders.filter((order) => order.status === 'preparing'),
    },
    {
      key: 'ready' as const,
      label: 'Siap Antar',
      hint: 'Menunggu diantar',
      tone: 'bg-emerald-100 text-emerald-900',
      orders: searchedOrders.filter((order) => order.status === 'ready'),
    },
  ];

  const activeCount = orders.filter(
    (o) => o.status === 'pending' || o.status === 'preparing' || o.status === 'ready'
  ).length;

  const lowStock = ingredients.filter((i) => i.stock_qty <= i.min_qty);
  const lowCount = lowStock.length;
  const sortedIngredients = [...ingredients].sort((a, b) => {
    const aLow = a.stock_qty <= a.min_qty ? 0 : 1;
    const bLow = b.stock_qty <= b.min_qty ? 0 : 1;
    if (aLow !== bLow) return aLow - bLow;
    return a.name.localeCompare(b.name, 'id');
  });

  const renderOrderCard = (order: Order) => {

              const mins = elapsedMinutes(order.created_at);
              const isUrgent = order.status === 'pending' && mins >= 10;
              return (
                <article
                  key={order.id}
                  className={`rounded-2xl bg-white border p-4 flex flex-col justify-between gap-4 shadow-sm ${
                    order.status === 'pending'
                      ? isUrgent
                        ? 'border-red-400 ring-2 ring-red-200'
                        : 'border-amber-300 ring-2 ring-amber-100'
                      : order.status === 'preparing'
                      ? 'border-orange-300'
                      : order.status === 'ready'
                      ? 'border-emerald-300'
                      : 'border-stone-200 opacity-80'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-stone-100">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold text-stone-900">
                            {order.table_label}
                          </span>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-stone-100 text-stone-700">
                            {order.order_number}
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-500 mt-1 flex items-center gap-1.5">
                          <Clock className="w-3 h-3" />
                          <span>Masuk {fmtTime(order.created_at)}</span>
                          <span>· {mins} mnt lalu</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => printKitchenTicket(order)}
                          className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 grid place-items-center cursor-pointer"
                          title="Cetak tiket dapur"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                          order.status === 'pending'
                            ? 'bg-amber-100 text-amber-900'
                            : order.status === 'preparing'
                            ? 'bg-orange-100 text-orange-900'
                            : order.status === 'ready'
                            ? 'bg-emerald-100 text-emerald-900'
                            : order.status === 'served'
                            ? 'bg-stone-200 text-stone-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {order.status === 'pending'
                          ? 'Baru'
                          : order.status === 'preparing'
                          ? 'Dimasak'
                          : order.status === 'ready'
                          ? 'Siap Antar'
                          : order.status === 'served'
                          ? 'Selesai'
                          : 'Batal'}
                        </span>
                      </div>
                      </div>

                    <ul className="space-y-2">
                      {order.items.map((item) => (
                        <li key={item.id} className="text-sm flex items-start gap-2.5">
                          <span className="min-w-[26px] h-6 px-1.5 rounded-md bg-stone-900 text-white text-xs font-bold grid place-items-center shrink-0">
                            {item.qty}×
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-900 leading-snug">
                              {item.menu_name}
                            </div>
                            <div className="text-xs text-stone-500">{item.selected_option}</div>
                            {item.notes && (
                              <div className="text-xs font-semibold text-[#9A3412] bg-orange-50 border border-orange-200 rounded-lg px-2 py-0.5 mt-1">
                                Catatan: {item.notes}
                              </div>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {filter === 'active' && (
                    <div className="flex gap-2 pt-2 border-t border-stone-100">
                      {order.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => changeStatus(order.id, 'preparing')}
                            className="flex-1 h-10 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-bold cursor-pointer"
                          >
                            Mulai Masak
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Batalkan pesanan ${order.order_number}?`)) {
                                changeStatus(order.id, 'cancelled');
                              }
                            }}
                            className="h-10 px-3 rounded-xl bg-stone-100 hover:bg-red-100 text-stone-700 hover:text-red-700 text-xs font-semibold cursor-pointer"
                          >
                            Batal
                          </button>
                        </>
                      )}
                      {order.status === 'preparing' && (
                        <button
                          type="button"
                          onClick={() => changeStatus(order.id, 'ready')}
                          className="flex-1 h-10 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
                        >
                          Tandai Siap Diantar
                        </button>
                      )}
                      {order.status === 'ready' && (
                        <button
                          type="button"
                          onClick={() => changeStatus(order.id, 'served')}
                          className="flex-1 h-10 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Sudah Diantar ke Meja
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );

  };

  return (
    <div className="min-h-screen bg-[#EFEAE1] text-stone-900">
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-stone-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#9A3412] text-white grid place-items-center">
            <CookingPot className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif-display text-lg font-bold leading-tight">
              Dapur TokoKita (KDS)
            </h1>
            <p className="text-xs text-stone-500">
              {activeCount} tiket aktif menunggu/diproses
            </p>
          </div>
        </div>

        <nav className="flex items-center gap-2 text-xs font-semibold">
          <a href="/kitchen" className="px-3 py-1.5 rounded-lg bg-stone-900 text-white">
            Dapur
          </a>
          <button
            type="button"
            onClick={() => {
              const nextMuted = !muted;
              setMuted(nextMuted);
              if (!nextMuted) playOrderBell();
            }}
            className="h-8 px-3 rounded-lg bg-stone-100 hover:bg-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {muted ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5 text-[#9A3412]" />}
            <span>{muted ? 'Suara Mati' : 'Suara Aktif'}</span>
          </button>
          <button
            type="button"
            onClick={loadOrders}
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

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setView('orders');
              setFilter('active');
            }}
            className={`h-9 px-4 rounded-xl text-xs font-bold cursor-pointer ${
              view === 'orders' && filter === 'active'
                ? 'bg-stone-900 text-white'
                : 'bg-white text-stone-700 border border-stone-200'
            }`}
          >
            Pesanan Aktif ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setView('orders');
              setFilter('done');
            }}
            className={`h-9 px-4 rounded-xl text-xs font-bold cursor-pointer ${
              view === 'orders' && filter === 'done'
                ? 'bg-stone-900 text-white'
                : 'bg-white text-stone-700 border border-stone-200'
            }`}
          >
            Riwayat Selesai
          </button>
          <button
            type="button"
            onClick={() => setView('stock')}
            className={`h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
              view === 'stock' ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 border border-stone-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            Bahan Baku
            {lowCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold grid place-items-center">
                {lowCount}
              </span>
            )}
          </button>
          {ingredients.length > 0 && (
            <button
              type="button"
              onClick={openOpname}
              className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 bg-white text-stone-700 border border-stone-200 hover:bg-stone-100"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Stok Opname
            </button>
          )}
          <button
            type="button"
            onClick={() => setView('report')}
            className={`h-9 px-4 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
              view === 'report' ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 border border-stone-200'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Laporan Shift
          </button>
        </div>

        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari meja, order, atau menu..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#9A3412]"
          />
        </div>

        {lowCount > 0 && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
            <div className="text-xs text-red-800">
              <span className="font-bold">{lowCount} bahan baku perlu restock:</span>{' '}
              {lowStock.map((i) => i.name).join(', ')}
            </div>
          </div>
        )}

        {view === 'report' ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-lg font-bold text-stone-900">Laporan Shift Dapur</h2>
                <p className="text-xs text-stone-500">
                  Ringkasan pesanan dan kinerja dapur per tanggal.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900"
                />
                <button
                  type="button"
                  onClick={() => loadReport(reportDate)}
                  className="h-9 px-3 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Muat
                </button>
                <button
                  type="button"
                  disabled={!report}
                  onClick={handleExportReport}
                  className="h-9 px-3 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {loadingReport ? (
              <div className="py-20 text-center text-sm text-stone-500">Memuat laporan...</div>
            ) : !report ? (
              <div className="py-20 text-center text-sm text-stone-500">Belum ada data laporan.</div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {[
                    {label: 'Pesanan', value: report.totals.orders},
                    {label: 'Item', value: report.totals.items},
                    {label: 'Selesai', value: report.totals.served},
                    {label: 'Batal', value: report.totals.cancelled},
                    {label: 'Rata-rata (mnt)', value: report.avg_minutes},
                  ].map((card) => (
                    <div key={card.label} className="bg-white rounded-2xl border border-stone-200 p-3">
                      <p className="text-[11px] font-semibold text-stone-500">{card.label}</p>
                      <p className="text-xl font-bold text-stone-900">{card.value}</p>
                    </div>
                  ))}
                </div>

                {report.top_menus.length > 0 && (
                  <div className="bg-white rounded-2xl border border-stone-200 p-4">
                    <h3 className="text-sm font-bold text-stone-900 mb-2">Menu Terbanyak</h3>
                    <div className="space-y-1.5">
                      {report.top_menus.map((menu, index) => (
                        <div key={menu.name} className="flex items-center justify-between text-xs">
                          <span className="text-stone-700">
                            {index + 1}. {menu.name}
                          </span>
                          <span className="font-bold text-stone-900">{menu.qty} porsi</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-stone-50 text-left text-xs text-stone-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">No Pesanan</th>
                          <th className="px-4 py-3 font-semibold">Meja</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold">Waktu</th>
                          <th className="px-4 py-3 font-semibold text-right">Item</th>
                          <th className="px-4 py-3 font-semibold text-right">Qty</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.orders.map((order) => (
                          <tr key={order.id} className="border-t border-stone-100">
                            <td className="px-4 py-3 font-semibold text-stone-900">{order.order_number}</td>
                            <td className="px-4 py-3 text-stone-700">{order.table_label}</td>
                            <td className="px-4 py-3 text-stone-600">{order.status}</td>
                            <td className="px-4 py-3 text-stone-500 text-xs">
                              {new Date(order.created_at).toLocaleTimeString('id-ID', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="px-4 py-3 text-right">{order.item_lines}</td>
                            <td className="px-4 py-3 text-right font-semibold">{order.total_qty}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        ) : view === 'stock' ? (
          <section className="space-y-3">
            {sortedIngredients.length === 0 ? (
              <div className="bg-white/80 rounded-3xl border border-stone-200 py-16 text-center space-y-2">
                <Package className="w-8 h-8 mx-auto text-stone-400" />
                <p className="font-serif-display text-lg font-semibold">Belum ada bahan baku</p>
                <p className="text-xs text-stone-500">
                  Tambahkan daftar bahan baku lewat halaman Admin → tab Bahan Baku.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {sortedIngredients.map((ing) => {
                  const isOut = ing.stock_qty <= 0;
                  const isLow = ing.stock_qty <= ing.min_qty;
                  const ratio =
                    ing.min_qty > 0
                      ? Math.min(100, Math.round((ing.stock_qty / (ing.min_qty * 2)) * 100))
                      : isOut
                      ? 0
                      : 100;
                    return (
                      <article
                        key={ing.id}
                        className={`rounded-2xl bg-white border p-4 space-y-3 shadow-sm ${isOut ? 'border-red-300 ring-2 ring-red-100' : isLow ? 'border-amber-300 ring-2 ring-amber-100' : 'border-stone-200'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-stone-900">{ing.name}</p>
                            <p className="text-[11px] text-stone-500">
                              Minimum {ing.min_qty} {ing.unit}
                            </p>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${isOut ? 'bg-red-100 text-red-800' : isLow ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}
                          >
                            {isOut ? 'Habis' : isLow ? 'Menipis' : 'Aman'}
                          </span>
                        </div>
                        <div>
                          <p className="text-2xl font-bold text-stone-900">
                            {ing.stock_qty}
                            <span className="text-xs font-semibold text-stone-500 ml-1">{ing.unit}</span>
                          </p>
                          <div className="mt-1.5 h-2 rounded-full bg-stone-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isOut ? 'bg-red-500' : isLow ? 'bg-amber-500' : 'bg-emerald-500'}`}
                              style={{width: `${ratio}%`}}
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-stone-100">
                          <button
                            type="button"
                            disabled={adjustingId === ing.id}
                            onClick={() => adjustStock(ing.id, 1)}
                            className="h-8 px-2.5 rounded-lg bg-stone-900 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Tambah 1"
                          >
                            <Plus className="w-3 h-3" />1
                          </button>
                          <button
                            type="button"
                            disabled={adjustingId === ing.id}
                            onClick={() => adjustStock(ing.id, 5)}
                            className="h-8 px-2.5 rounded-lg bg-stone-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Tambah 5"
                          >
                            <Plus className="w-3 h-3" />5
                          </button>
                          <button
                            type="button"
                            disabled={adjustingId === ing.id || ing.stock_qty <= 0}
                            onClick={() => adjustStock(ing.id, -1)}
                            className="h-8 px-2.5 rounded-lg bg-stone-100 text-stone-700 hover:bg-red-100 hover:text-red-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            title="Kurangi 1 (terpakai)"
                          >
                            <Minus className="w-3 h-3" />1
                          </button>
                          <button
                            type="button"
                            disabled={ing.stock_qty <= 0}
                            onClick={() => openWaste(ing)}
                            className="h-8 px-2.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            title="Catat waste/pembuangan"
                          >
                            <Trash2 className="w-3 h-3" />Waste
                          </button>
                          <button
                            type="button"
                            onClick={loadIngredients}
                            className="ml-auto h-8 px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Muat ulang stok"
                          >
                            <RefreshCw className="w-3 h-3" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
              {opnames.length > 0 && (
                <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-[#9A3412]" />
                    <h3 className="text-sm font-bold text-stone-900">Riwayat Stok Opname</h3>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {opnames.slice(0, 5).map((opname) => {
                      const diffCount = opname.items.filter((item) => item.difference !== 0).length;
                      return (
                        <div
                          key={opname.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-1 text-xs text-stone-600"
                        >
                          <span className="font-semibold text-stone-800">
                            {new Date(opname.created_at).toLocaleString('id-ID', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            })}
                          </span>
                          <span>
                            {opname.items.length} bahan · {diffCount} selisih
                            {opname.note ? ` · ${opname.note}` : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {movements.length > 0 && (
                <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-[#9A3412]" />
                    <h3 className="text-sm font-bold text-stone-900">Riwayat Penyesuaian Stok</h3>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {movements.slice(0, 10).map((movement) => {
                      const label =
                        movement.reason === 'restock'
                          ? 'Restock'
                          : movement.reason === 'waste'
                          ? 'Waste'
                          : movement.reason === 'usage'
                          ? 'Terpakai'
                          : 'Penyesuaian';
                      return (
                        <div
                          key={movement.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-1 text-xs text-stone-600"
                        >
                          <span className="font-semibold text-stone-800">
                            {movement.ingredient_name}
                          </span>
                          <span>
                            {movement.delta > 0 ? '+' : ''}
                            {movement.delta} {movement.unit} · {label}
                            {movement.note ? ` · ${movement.note}` : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          ) : loading ? (
            <div className="py-20 text-center text-sm text-stone-500">Memuat tiket dapur...</div>
          ) : searchedOrders.length === 0 ? (
            <div className="bg-white/80 rounded-3xl border border-stone-200 py-16 text-center space-y-2">
              <UtensilsCrossed className="w-8 h-8 mx-auto text-stone-400" />
              <p className="font-serif-display text-lg font-semibold">
                {search.trim() ? 'Tidak ada pesanan yang cocok' : 'Belum ada pesanan'}
              </p>
              <p className="text-xs text-stone-500">
                {search.trim()
                  ? 'Coba kata kunci lain atau ubah filter.'
                  : 'Pesanan baru dari QR meja tamu akan muncul di sini otomatis.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {searchedOrders.map(renderOrderCard)}
            </div>
          )}
      </main>

      {wasteTarget && (
        <div className="fixed inset-0 z-50 bg-stone-950/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif-display text-lg font-bold text-stone-900">Catat Waste</h2>
                <p className="text-xs text-stone-500">{wasteTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setWasteTarget(null)}
                className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-stone-200 grid place-items-center cursor-pointer shrink-0"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Jumlah waste ({wasteTarget.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  max={wasteTarget.stock_qty}
                  value={wasteQty}
                  onChange={(e) => setWasteQty(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                  placeholder={`Maks ${wasteTarget.stock_qty} ${wasteTarget.unit}`}
                />
                <p className="text-[11px] text-stone-500 mt-1">
                  Stok tersedia: {wasteTarget.stock_qty} {wasteTarget.unit}
                </p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Catatan (opsional)
                </label>
                <textarea
                  value={wasteNote}
                  onChange={(e) => setWasteNote(e.target.value)}
                  rows={2}
                  placeholder="Contoh: bahan tercecer / expired"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm resize-none"
                />
              </div>
              {wasteError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {wasteError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWasteTarget(null)}
                  className="h-10 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingWaste}
                  onClick={handleSaveWaste}
                  className="h-10 px-5 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  {savingWaste ? 'Menyimpan...' : 'Catat Waste'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showOpname && (
        <div className="fixed inset-0 z-50 bg-stone-950/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b border-stone-200 px-5 py-4 flex items-start justify-between gap-3 z-10">
              <div>
                <h2 className="font-serif-display text-lg font-bold text-stone-900">Stok Opname</h2>
                <p className="text-xs text-stone-500">
                  Masukkan stok fisik hasil hitung akhir hari. Selisih akan disesuaikan otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOpname(false)}
                className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-stone-200 grid place-items-center cursor-pointer shrink-0"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2">
                {ingredients.map((ing) => {
                  const raw = opnameValues[ing.id] ?? '';
                  const actual = Number(raw);
                  const valid = raw !== '' && Number.isFinite(actual) && actual >= 0;
                  const diff = valid ? actual - ing.stock_qty : 0;
                  return (
                    <div
                      key={ing.id}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_110px_120px_90px] gap-2 sm:items-center rounded-xl border border-stone-200 px-3 py-2.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-stone-900">{ing.name}</p>
                        <p className="text-[11px] text-stone-500">
                          Sistem: {ing.stock_qty} {ing.unit}
                        </p>
                      </div>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        value={raw}
                        onChange={(e) =>
                          setOpnameValues((prev) => ({...prev, [ing.id]: e.target.value}))
                        }
                        className="h-9 px-2.5 rounded-lg border border-stone-300 text-sm"
                        placeholder={`Stok fisik (${ing.unit})`}
                      />
                      <span className="text-[11px] text-stone-500 sm:text-right">
                        {valid ? `${actual} ${ing.unit}` : 'Belum diisi'}
                      </span>
                      <span
                        className={`text-xs font-bold sm:text-right ${
                          !valid || diff === 0
                            ? 'text-stone-400'
                            : diff > 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        }`}
                      >
                        {!valid || diff === 0
                          ? 'Sesuai'
                          : `${diff > 0 ? '+' : ''}${diff} ${ing.unit}`}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Catatan (opsional)
                </label>
                <textarea
                  value={opnameNote}
                  onChange={(e) => setOpnameNote(e.target.value)}
                  rows={2}
                  placeholder="Contoh: stok opname tutup toko"
                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm resize-none"
                />
              </div>

              {opnameError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  {opnameError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowOpname(false)}
                  className="h-10 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingOpname || ingredients.length === 0}
                  onClick={handleSaveOpname}
                  className="h-10 px-5 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ClipboardCheck className="w-4 h-4" />
                  {savingOpname ? 'Menyimpan...' : 'Simpan Stok Opname'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function KitchenPage() {
  return (
    <StaffPinGate title="Layar Dapur (KDS)" role="kitchen">
      {({onLogout}) => <KitchenBoard onLogout={onLogout} />}
    </StaffPinGate>
  );
}
