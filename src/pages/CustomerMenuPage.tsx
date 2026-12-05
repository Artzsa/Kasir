import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ChefHat,
  Clock,
  Info,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Utensils,
  X,
} from 'lucide-react';
import {MenuArc} from '../components/MenuArc.tsx';
import {OrderDrawer} from '../components/OrderDrawer.tsx';
import {SpatialTray} from '../components/SpatialTray.tsx';
import type {
  BootstrapPayload,
  CafeSettings,
  CafeTable,
  CartEntry,
  Category,
  MenuItem,
  Order,
} from '../types.ts';
import {apiFetch, fmtRp} from '../utils/format.ts';

function getTableParamsFromUrl(): {meja: string; qrToken: string} {
  const params = new URLSearchParams(window.location.search);
  return {
    meja: (params.get('meja') || params.get('table') || '').trim(),
    qrToken: (params.get('k') || '').trim(),
  };
}

export function CustomerMenuPage() {
  const [{meja: tableCode, qrToken}] = useState(() => getTableParamsFromUrl());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [settings, setSettings] = useState<CafeSettings>({
    cafe_name: 'TokoKita',
    tax_percent: 10,
    service_percent: 0,
    menu_background_url: '/src/assets/images/dining_bistro_room_1795105688512.jpg',
  });
  const [table, setTable] = useState<CafeTable | null>(null);
  const [qrValid, setQrValid] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);

  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(0);

  const [selectedOptionByMenu, setSelectedOptionByMenu] = useState<Record<number, number>>({});
  const [noteInput, setNoteInput] = useState('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [recentlyAddedMenuId, setRecentlyAddedMenuId] = useState<number | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'cart' | 'orders'>('cart');
  const [infoOpen, setInfoOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastOrderNumber, setLastOrderNumber] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [visitType, setVisitType] = useState<'walkin' | 'reservation'>('walkin');
  const [guestCount, setGuestCount] = useState(1);
  const [reservedTableCode, setReservedTableCode] = useState<string | null>(null);
  const [guestModalOpen, setGuestModalOpen] = useState(false);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const qs = new URLSearchParams();
      if (tableCode) qs.set('meja', tableCode);
      if (qrToken) qs.set('k', qrToken);
      const qStr = qs.toString() ? `?${qs.toString()}` : '';
      const data = await apiFetch<BootstrapPayload>(`/api/public/bootstrap${qStr}`);
      setSettings(data.settings);
      setTable(data.table);
      setQrValid(data.qrValid);
      setCategories(data.categories);
      setMenus(data.menus);
      setTables(data.tables || []);
      setActiveOrders(data.activeOrders);

      if (data.table) {
        try {
          const saved = localStorage.getItem(`tokokita_cart_${data.table.code}`);
          if (saved) setCart(JSON.parse(saved) as CartEntry[]);
          else setCart([]);
        } catch {
          setCart([]);
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat menu.');
    } finally {
      setLoading(false);
    }
  }, [tableCode, qrToken]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (!table) return;
    try {
      localStorage.setItem(`tokokita_cart_${table.code}`, JSON.stringify(cart));
    } catch {
      // Ignore storage quota errors
    }
    try {
      const savedGuest = localStorage.getItem(`tokokita_guest_${table.code}_${table.current_session_id}`);
      if (savedGuest) {
        const g = JSON.parse(savedGuest) as {name: string; phone: string; visitType: 'walkin' | 'reservation'; guestCount?: number; reservedTableCode?: string | null};
        setGuestName(g.name || '');
        setGuestPhone(g.phone || '');
        setVisitType(g.visitType || 'walkin');
        setGuestCount(g.guestCount || 1);
        setReservedTableCode(g.reservedTableCode || null);
      } else {
        setGuestName('');
        setGuestPhone('');
        setVisitType('walkin');
        if (qrValid) setGuestModalOpen(true);
      }
    } catch {
      if (qrValid) setGuestModalOpen(true);
    }
  }, [table, qrValid]);

  // Subscribe to real-time SSE updates when QR is verified
  useEffect(() => {
    if (!qrValid || !table?.code || !qrToken) return;
    const es = new EventSource(
      `/api/public/stream?meja=${encodeURIComponent(table.code)}&k=${encodeURIComponent(qrToken)}`
    );

    es.addEventListener('order:created', (e) => {
      const order = JSON.parse((e as MessageEvent).data) as Order;
      setActiveOrders((prev) => {
        if (prev.some((o) => o.id === order.id)) return prev;
        return [order, ...prev];
      });
    });

    es.addEventListener('order:updated', (e) => {
      const updated = JSON.parse((e as MessageEvent).data) as Order;
      setActiveOrders((prev) => {
        if (updated.status === 'cancelled') {
          return prev.filter((o) => o.id !== updated.id);
        }
        return prev.map((o) => (o.id === updated.id ? updated : o));
      });
    });

    es.addEventListener('table:settled', () => {
      setActiveOrders([]);
      setLastOrderNumber(null);
    });

    es.addEventListener('menus:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {menus: MenuItem[]};
      if (Array.isArray(payload.menus)) {
        setMenus(payload.menus);
      }
    });

    es.addEventListener('settings:updated', (e) => {
      const payload = JSON.parse((e as MessageEvent).data) as {settings: CafeSettings};
      if (payload.settings) {
        setSettings(payload.settings);
      }
    });

    return () => es.close();
  }, [qrValid, table?.code, qrToken]);

  const filteredMenus = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menus.filter((m) => {
      const catMatch = selectedCategory === 'Semua' || m.category_name === selectedCategory;
      const qMatch =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.ingredients.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [menus, selectedCategory, searchQuery]);

  useEffect(() => {
    setFocusedIndex(0);
  }, [selectedCategory, searchQuery]);

  const safeFocusedIndex =
    filteredMenus.length > 0 ? Math.min(focusedIndex, filteredMenus.length - 1) : 0;
  const focusedMenu = filteredMenus[safeFocusedIndex] ?? null;

  const getSelectedOption = (menu: MenuItem) => {
    const chosenId = selectedOptionByMenu[menu.id];
    if (chosenId) {
      const found = menu.options.find((o) => o.id === chosenId);
      if (found) return found;
    }
    return menu.options.find((o) => o.is_default) ?? menu.options[0] ?? null;
  };

  const handleAddToTray = (menu: MenuItem, customNote?: string) => {
    if (!menu.is_available) return;
    const opt = getSelectedOption(menu);
    const optionId = opt ? opt.id : null;
    const optionName = opt ? opt.option_name : 'Standar';
    const unitPrice = menu.base_price + (opt ? opt.extra_price : 0);
    const cleanNote = (customNote ?? '').trim().slice(0, 120);
    const key = `${menu.id}::${optionId ?? 'std'}::${cleanNote}`;

    const wasOnTray = cart.some((c) => c.menuId === menu.id);
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.key === key);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = {...copy[idx], qty: copy[idx].qty + 1};
        return copy;
      }
      return [
        ...prev,
        {
          key,
          menuId: menu.id,
          optionId,
          optionName,
          unitPrice,
          qty: 1,
          notes: cleanNote,
        },
      ];
    });

    if (customNote !== undefined) {
      setNoteInput('');
    }
    setSubmitError('');
    setLastOrderNumber(null);

    if (!wasOnTray) {
      setRecentlyAddedMenuId(menu.id);
      window.setTimeout(() => {
        setRecentlyAddedMenuId((cur) => (cur === menu.id ? null : cur));
      }, 900);
    }
  };

  const handleDecrementMenuFromTray = (menuId: number) => {
    setCart((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i >= 0; i--) {
        if (copy[i].menuId === menuId) {
          if (copy[i].qty > 1) {
            copy[i] = {...copy[i], qty: copy[i].qty - 1};
          } else {
            copy.splice(i, 1);
          }
          break;
        }
      }
      return copy;
    });
  };

  const handleUpdateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? {...c, qty: c.qty + delta} : c))
        .filter((c) => c.qty > 0)
    );
  };

  const handleSubmitOrder = async () => {
    if (!table || !qrValid || cart.length === 0) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await apiFetch<{order: Order}>('/api/public/orders', {
        method: 'POST',
        body: JSON.stringify({
          tableCode: table.code,
          qrToken,
          guestName,
          guestPhone,
          visitType,
          guestCount,
          reservedTableCode,
          items: cart.map((c) => ({
            menuId: c.menuId,
            optionId: c.optionId,
            qty: c.qty,
            notes: c.notes,
          })),
        }),
      });
      try {
        localStorage.setItem(
          `tokokita_guest_${table.code}_${table.current_session_id}`,
          JSON.stringify({name: guestName, phone: guestPhone, visitType, guestCount, reservedTableCode})
        );
      } catch {
        // ignore
      }
      setCart([]);
      setLastOrderNumber(res.order.order_number);
      setActiveOrders((prev) => (prev.some((o) => o.id === res.order.id) ? prev : [res.order, ...prev]));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal mengirim pesanan. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalQty = cart.reduce((sum, c) => sum + c.qty, 0);
  const cartSubtotal = cart.reduce((sum, c) => sum + c.unitPrice * c.qty, 0);
  const focusedOption = focusedMenu ? getSelectedOption(focusedMenu) : null;
  const focusedPrice = focusedMenu
    ? focusedMenu.base_price + (focusedOption ? focusedOption.extra_price : 0)
    : 0;
  const tableLabel = table?.label || 'Mode Pratinjau';

  if (loading) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-6">
        <div
          className="room-backdrop"
          aria-hidden="true"
          style={{backgroundImage: `url(${settings.menu_background_url})`}}
        />
        <div className="glass relative z-10 rounded-3xl px-8 py-6 text-center">
          <p className="font-serif-display text-lg font-bold text-stone-900">{settings.cafe_name}</p>
          <p className="text-xs text-stone-600 mt-1">Memuat menu meja...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-6">
        <div
          className="room-backdrop"
          aria-hidden="true"
          style={{backgroundImage: `url(${settings.menu_background_url})`}}
        />
        <div className="glass relative z-10 max-w-sm rounded-3xl p-6 text-center space-y-3">
          <p className="font-serif-display text-lg font-bold text-stone-900">Koneksi Bermasalah</p>
          <p className="text-xs text-stone-600">{loadError}</p>
          <button
            type="button"
            onClick={loadBootstrap}
            className="h-10 px-5 rounded-xl bg-[#9A3412] text-white text-xs font-bold cursor-pointer"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative overflow-x-hidden pb-24 lg:pb-6">
      <div
        className="room-backdrop"
        aria-hidden="true"
        style={{backgroundImage: `url(${settings.menu_background_url})`}}
      />

      {/* Top Bar */}
      <header className="relative z-30 pt-3 px-3 sm:px-6 flex flex-col items-center gap-2.5">
        <div className="w-full max-w-6xl flex items-center justify-between gap-2">
          <div className="glass rounded-full px-3.5 py-1.5 flex items-center gap-2">
            <Utensils className="w-4 h-4 text-[#9A3412]" />
            <span className="font-serif-display text-sm font-bold text-stone-900">
              {settings.cafe_name}
            </span>
            <span className="text-stone-400">·</span>
            <span className="text-xs font-bold text-[#9A3412]">{tableLabel}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Cari menu"
              className={`glass w-9 h-9 rounded-full grid place-items-center transition cursor-pointer ${
                searchOpen ? 'bg-stone-900 text-white' : 'text-stone-800'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setInfoOpen((v) => !v)}
              aria-label="Informasi meja"
              className="glass w-9 h-9 rounded-full grid place-items-center text-stone-800 cursor-pointer"
            >
              <Info className="w-4 h-4" />
            </button>
            {activeOrders.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDrawerTab('orders');
                  setDrawerOpen(true);
                }}
                className="glass h-9 px-3 rounded-full text-xs font-bold text-stone-900 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ChefHat className="w-3.5 h-3.5 text-[#9A3412]" />
                <span>{activeOrders.length} Aktif</span>
              </button>
            )}
          </div>
        </div>

        {!qrValid && (
          <div className="glass rounded-2xl px-4 py-2 text-xs text-stone-900 flex items-center gap-2 max-w-xl text-center">
            <QrCode className="w-4 h-4 text-[#9A3412] shrink-0" />
            <span>
              <strong>Mode Pratinjau:</strong> Scan QR Code di meja Anda untuk memesan (atau buka
              link meja dari <a href="/admin" className="underline font-bold">/admin</a>).
            </span>
          </div>
        )}

        {/* Category Pills */}
        <nav
          aria-label="Kategori Menu"
          className="glass rounded-full p-1 flex items-center gap-1 max-w-full overflow-x-auto no-scrollbar"
        >
          {['Semua', ...categories.map((c) => c.name)].map((catName) => {
            const active = selectedCategory === catName;
            return (
              <button
                key={catName}
                type="button"
                onClick={() => setSelectedCategory(catName)}
                className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                  active ? 'bg-stone-900 text-[#FAF8F5] shadow-sm' : 'text-stone-700 hover:text-stone-900'
                }`}
              >
                {catName}
              </button>
            );
          })}
        </nav>

        {searchOpen && (
          <div className="glass w-full max-w-md rounded-full px-3.5 py-1.5 flex items-center gap-2">
            <Search className="w-4 h-4 text-stone-500 shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama hidangan atau bahan..."
              autoFocus
              className="flex-1 bg-transparent text-xs text-stone-900 placeholder:text-stone-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-stone-500 hover:text-stone-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </header>

      {/* Info Popover */}
      {infoOpen && (
        <div className="fixed inset-0 z-40 flex items-start justify-end p-4 pt-16 pointer-events-none">
          <div className="glass pointer-events-auto w-72 rounded-2xl p-4 text-stone-900 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-serif-display text-base font-bold">
                {tableLabel} · {settings.cafe_name}
              </h3>
              <button
                type="button"
                onClick={() => setInfoOpen(false)}
                className="w-7 h-7 rounded-full bg-stone-900/8 grid place-items-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Geser kartu menu untuk melihat detail hidangan. Ketuk kartu tengah atau tombol{' '}
              <strong>Tambah ke Tatakan</strong> untuk menata pesanan Anda. Pembayaran dilakukan di
              kasir setelah selesai.
            </p>
            <div className="pt-2 border-t border-stone-900/10 flex items-center justify-between text-[11px] font-semibold text-stone-600">
              <span>PB1 {settings.tax_percent}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Split Spatial Workspace */}
      <main className="relative z-10 max-w-6xl mx-auto px-3 sm:px-6 pt-3 lg:pt-6 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
        <section className="order-2 lg:col-span-7 lg:order-2 flex flex-col items-center gap-3.5 min-w-0">
          <MenuArc
            menus={filteredMenus}
            focusedIndex={safeFocusedIndex}
            onFocusChange={setFocusedIndex}
            onQuickAdd={(item) => handleAddToTray(item)}
          />

          {focusedMenu && (
            <article className="glass w-full max-w-[560px] rounded-[24px] p-4 sm:p-5 space-y-3 text-stone-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11.5px] font-bold text-[#9A3412] flex items-center gap-1.5 flex-wrap">
                    <span>{focusedMenu.category_name}</span>
                    {focusedMenu.calories > 0 && <span>· {focusedMenu.calories} kkal</span>}
                    <span className="inline-flex items-center gap-0.5">
                      · <Clock className="w-3 h-3" /> ±{focusedMenu.prep_minutes} mnt
                    </span>
                  </div>
                  <h2 className="font-serif-display text-xl sm:text-2xl font-bold leading-snug">
                    {focusedMenu.name}
                  </h2>
                </div>
                <div className="text-base sm:text-lg font-bold tabular-nums shrink-0 pt-3">
                  {fmtRp(focusedPrice)}
                </div>
              </div>

              <p className="text-xs sm:text-[13.5px] leading-relaxed text-stone-800">
                {focusedMenu.description}
              </p>

              {focusedMenu.ingredients && (
                <p className="text-[11.5px] text-stone-600 pt-2 border-t border-stone-900/8 leading-relaxed">
                  <strong className="text-stone-900">Komposisi:</strong> {focusedMenu.ingredients}
                </p>
              )}

              {focusedMenu.options.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-stone-600">
                    {focusedMenu.options[0].group_label}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {focusedMenu.options.map((opt) => {
                      const active = focusedOption?.id === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setSelectedOptionByMenu((prev) => ({
                              ...prev,
                              [focusedMenu.id]: opt.id,
                            }))
                          }
                          className={`h-8 px-3 rounded-full text-xs font-semibold transition cursor-pointer ${
                            active
                              ? 'bg-stone-900 text-[#FAF8F5]'
                              : 'bg-stone-900/8 text-stone-900 hover:bg-stone-900/14'
                          }`}
                        >
                          {opt.option_name}
                          {opt.extra_price > 0 && (
                            <span className="opacity-80 ml-1">+{fmtRp(opt.extra_price)}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <input
                  type="text"
                  maxLength={120}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Catatan dapur (opsional, mis. tidak pedas)"
                  className="flex-1 h-11 px-3.5 rounded-xl bg-white/70 border border-stone-900/12 text-xs text-stone-900 placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-[#9A3412]/40"
                />
                <button
                  type="button"
                  disabled={!focusedMenu.is_available}
                  onClick={() => handleAddToTray(focusedMenu, noteInput)}
                  className="h-11 px-4 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] disabled:bg-stone-400 text-[#FAF8F5] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-md transition active:scale-95 shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{focusedMenu.is_available ? 'Tambah ke Tatakan' : 'Stok Habis'}</span>
                </button>
              </div>
            </article>
          )}
        </section>

        <section className="order-1 lg:col-span-5 lg:order-1 flex flex-col items-center gap-3.5">
          <div className="text-center hidden lg:block">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/90 drop-shadow">
              {tableLabel} · Tatakan Saji
            </span>
            <h1 className="font-serif-display text-2xl font-semibold text-[#FAF8F5] drop-shadow">
              Tata Hidangan Anda
            </h1>
          </div>

          <SpatialTray
            menus={menus}
            cart={cart}
            focusedMenu={focusedMenu}
            recentlyAddedMenuId={recentlyAddedMenuId}
            onDecrementMenu={handleDecrementMenuFromTray}
          />

          <div className="hidden lg:flex glass rounded-full py-1.5 pl-4 pr-2 items-center gap-3">
            <span className="text-xs font-medium text-stone-800 tabular-nums">
              {totalQty === 0 ? (
                <>
                  Tatakan kosong · <strong>Rp 0</strong>
                </>
              ) : (
                <>
                  {totalQty} menu di tatakan · <strong>{fmtRp(cartSubtotal)}</strong>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setDrawerTab(totalQty > 0 ? 'cart' : 'orders');
                setDrawerOpen(true);
              }}
              disabled={totalQty === 0 && activeOrders.length === 0}
              className="h-8 px-4 rounded-full bg-stone-900 hover:bg-[#9A3412] disabled:opacity-35 text-[#FAF8F5] text-xs font-semibold transition cursor-pointer"
            >
              {totalQty > 0 ? 'Lihat & Pesan' : 'Pesanan Aktif'}
            </button>
          </div>
        </section>
      </main>

      {/* Mobile Floating Sticky Bottom Bar */}
      <div className="lg:hidden fixed bottom-3 left-3 right-3 z-30 flex gap-2">
        <button
          type="button"
          onClick={() => {
            setDrawerTab('orders');
            setDrawerOpen(true);
          }}
          className="glass h-12 px-3.5 rounded-2xl flex items-center gap-1.5 text-xs font-bold text-stone-900 cursor-pointer shrink-0"
        >
          <Receipt className="w-4 h-4 text-[#9A3412]" />
          <span>Tagihan ({activeOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setDrawerTab('cart');
            setDrawerOpen(true);
          }}
          className="flex-1 h-12 px-4 rounded-2xl bg-stone-900 text-[#FAF8F5] shadow-xl flex items-center justify-between text-xs font-bold cursor-pointer active:scale-[0.98] transition"
        >
          <span className="inline-flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-amber-300" />
            <span>{totalQty > 0 ? `${totalQty} item di tatakan` : 'Tatakan Kosong'}</span>
          </span>
          <span className="tabular-nums">{fmtRp(cartSubtotal)}</span>
        </button>
      </div>

      {guestModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/45 backdrop-blur-xs">
          <div className="glass w-full max-w-sm rounded-3xl p-6 space-y-4 text-stone-900">
            <h2 className="font-serif-display text-xl font-bold">Data Tamu</h2>
            <p className="text-xs text-stone-600">Isi data sebelum memesan (sekali per sesi meja).</p>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Nama</label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                  placeholder="Nama Anda"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">No. Telepon</label>
                <input
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                  placeholder="08xxxxxxxxxx"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Jenis Kunjungan</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVisitType('walkin')}
                    className={`h-10 rounded-xl text-xs font-bold border cursor-pointer ${visitType === 'walkin' ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 text-stone-700 border-stone-200'}`}
                  >
                    Hari Ini (Walk-in)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisitType('reservation')}
                    className={`h-10 rounded-xl text-xs font-bold border cursor-pointer ${visitType === 'reservation' ? 'bg-stone-900 text-white border-stone-900' : 'bg-stone-50 text-stone-700 border-stone-200'}`}
                  >
                    Reservasi
                  </button>
                </div>
              </div>
              {visitType === 'reservation' && (
                <div className="space-y-3 pt-2 border-t border-stone-900/10">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Jumlah Orang</label>
                    <input
                      type="number"
                      min={1}
                      value={guestCount}
                      onChange={(e) => setGuestCount(Math.max(1, Number(e.target.value)))}
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Pilih Meja</label>
                    <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                      {tables.filter((t) => t.is_active).map((t) => (
                        <button
                          key={t.code}
                          type="button"
                          onClick={() => setReservedTableCode(t.code)}
                          className={`h-10 rounded-xl text-xs font-bold border cursor-pointer transition-all duration-300 ${reservedTableCode === t.code ? 'bg-[#9A3412] text-white border-[#9A3412] scale-105' : 'bg-stone-50 text-stone-700 border-stone-200 hover:scale-105'}`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGuestModalOpen(false)}
                className="h-10 px-4 rounded-xl bg-stone-100 text-xs font-semibold cursor-pointer"
              >
                Lewati
              </button>
              <button
                type="button"
                onClick={() => setGuestModalOpen(false)}
                className="h-10 px-5 rounded-xl bg-[#9A3412] text-white text-xs font-bold cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      <OrderDrawer
        open={drawerOpen}
        initialTab={drawerTab}
        tableLabel={tableLabel}
        qrValid={qrValid}
        settings={settings}
        menus={menus}
        cart={cart}
        activeOrders={activeOrders}
        submitting={submitting}
        submitError={submitError}
        lastOrderNumber={lastOrderNumber}
        onClose={() => setDrawerOpen(false)}
        onUpdateQty={handleUpdateQty}
        onClearCart={() => setCart([])}
        onSubmitOrder={handleSubmitOrder}
      />
    </div>
  );
}
