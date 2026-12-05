import {useCallback, useEffect, useState, type FormEvent} from 'react';
import QRCode from 'qrcode';
import {
  Download,
  Edit3,
  ImageUp,
  LogOut,
  Package,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Settings,
  Trash2,
  Upload,
  UtensilsCrossed,
} from 'lucide-react';
import {StaffPinGate} from '../components/StaffPinGate.tsx';
import type {CafeSettings, CafeTable, Category, Ingredient, MenuItem, NetworkInfo} from '../types.ts';
import {apiFetch, fmtRp} from '../utils/format.ts';

interface OptionDraft {
  group_label: string;
  option_name: string;
  extra_price: number;
  is_default: boolean;
}

const PRESET_IMAGES = [
  {label: 'Wagyu Donburi', url: '/src/assets/images/dish_wagyu_donburi_1795105691046.jpg'},
  {label: 'Truffle Pasta', url: '/src/assets/images/dish_truffle_pasta_1795105691015.jpg'},
  {label: 'Crispy Gyoza', url: '/src/assets/images/dish_crispy_gyoza_1795105691454.jpg'},
  {label: 'Iced Matcha', url: '/src/assets/images/dish_iced_matcha_1795105692138.jpg'},
  {label: 'Burnt Cheesecake', url: '/src/assets/images/dish_burnt_cheesecake_1795105691384.jpg'},
];

function AdminDashboard({onLogout}: {onLogout: () => void}) {
  const [tab, setTab] = useState<'menus' | 'categories' | 'ingredients' | 'qr' | 'settings'>('menus');
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<CafeSettings>({
    cafe_name: 'TokoKita',
    tax_percent: 10,
    service_percent: 0,
    menu_background_url: '/src/assets/images/dining_bistro_room_1795105688512.jpg',
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [tables, setTables] = useState<CafeTable[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('pcs');
  const [ingStock, setIngStock] = useState(0);
  const [ingMin, setIngMin] = useState(1);
  const [editingIngredientId, setEditingIngredientId] = useState<number | null>(null);
  const [savingIngredient, setSavingIngredient] = useState(false);

  // Menu form modal state
  const [editingMenuId, setEditingMenuId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [formCategoryId, setFormCategoryId] = useState<number>(1);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formIng, setFormIng] = useState('');
  const [formCalories, setFormCalories] = useState(350);
  const [formPrep, setFormPrep] = useState(10);
  const [formPrice, setFormPrice] = useState(45000);
  const [formImage, setFormImage] = useState(PRESET_IMAGES[0].url);
  const [formOptions, setFormOptions] = useState<OptionDraft[]>([
    {group_label: 'Sajian', option_name: 'Reguler', extra_price: 0, is_default: true},
  ]);
  const [savingMenu, setSavingMenu] = useState(false);

  // QR state
  const [baseUrl, setBaseUrl] = useState<string>(() => window.location.origin);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [newTableCode, setNewTableCode] = useState('');
  const [newTableLabel, setNewTableLabel] = useState('');

  // Settings form state
  const [cafeNameInput, setCafeNameInput] = useState('TokoKita');
  const [taxInput, setTaxInput] = useState(10);
  const [serviceInput, setServiceInput] = useState(0);
  const [backgroundInput, setBackgroundInput] = useState(
    '/src/assets/images/dining_bistro_room_1795105688512.jpg'
  );
  const [pinKitchenInput, setPinKitchenInput] = useState('');
  const [pinCashierInput, setPinCashierInput] = useState('');
  const [pinAdminInput, setPinAdminInput] = useState('');
  const [settingsSaved, setSettingsSaved] = useState(false);

  const loadAll = useCallback(async () => {
    setLoadError('');
    try {
      const [adminData, net] = await Promise.all([
        apiFetch<{
          settings: CafeSettings;
          categories: Category[];
          menus: MenuItem[];
          tables: CafeTable[];
          ingredients: Ingredient[];
        }>('/api/staff/admin-data', {}, true),
        apiFetch<NetworkInfo>('/api/staff/network-info', {}, true),
      ]);
      setSettings(adminData.settings);
      setCategories(adminData.categories);
      setMenus(adminData.menus);
      setTables(adminData.tables);
      setIngredients(adminData.ingredients ?? []);
      setCafeNameInput(adminData.settings.cafe_name);
      setTaxInput(adminData.settings.tax_percent);
      setServiceInput(adminData.settings.service_percent);
      setBackgroundInput(adminData.settings.menu_background_url);

      setLanUrls(net.urls);
      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        if (net.urls[0]) setBaseUrl(net.urls[0]);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat data admin.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    let active = true;
    const buildQrs = async () => {
      const next: Record<string, string> = {};
      const cleanBase = baseUrl.replace(/\/+$/, '');
      for (const t of tables) {
        const target = `${cleanBase}/?meja=${encodeURIComponent(t.code)}&k=${encodeURIComponent(t.qr_token || '')}`;
        next[t.code] = await QRCode.toDataURL(target, {
          width: 320,
          margin: 2,
          color: {dark: '#1C1917', light: '#FFFFFF'},
        });
      }
      if (active) setQrMap(next);
    };
    if (tables.length > 0) buildQrs();
    return () => {
      active = false;
    };
  }, [tables, baseUrl]);

  const openNewMenuForm = () => {
    setEditingMenuId(null);
    setFormCategoryId(categories[0]?.id || 1);
    setFormName('');
    setFormDesc('');
    setFormIng('');
    setFormCalories(350);
    setFormPrep(10);
    setFormPrice(45000);
    setFormImage(PRESET_IMAGES[0].url);
    setFormOptions([
      {group_label: 'Sajian', option_name: 'Reguler', extra_price: 0, is_default: true},
    ]);
    setShowForm(true);
  };

  const openEditMenuForm = (m: MenuItem) => {
    setEditingMenuId(m.id);
    setFormCategoryId(m.category_id);
    setFormName(m.name);
    setFormDesc(m.description);
    setFormIng(m.ingredients);
    setFormCalories(m.calories);
    setFormPrep(m.prep_minutes);
    setFormPrice(m.base_price);
    setFormImage(m.image_url);
    setFormOptions(
      m.options.length > 0
        ? m.options.map((o) => ({
            group_label: o.group_label,
            option_name: o.option_name,
            extra_price: o.extra_price,
            is_default: o.is_default,
          }))
        : [{group_label: 'Sajian', option_name: 'Reguler', extra_price: 0, is_default: true}]
    );
    setShowForm(true);
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{url: string}>(
          '/api/staff/upload-image',
          {method: 'POST', body: JSON.stringify({dataUrl: reader.result})},
          true
        );
        setFormImage(res.url);
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Gagal unggah foto.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveMenu = async (e: FormEvent) => {
    e.preventDefault();
    setSavingMenu(true);
    try {
      const payload = {
        category_id: formCategoryId,
        name: formName,
        description: formDesc,
        ingredients: formIng,
        calories: formCalories,
        prep_minutes: formPrep,
        base_price: formPrice,
        image_url: formImage,
        options: formOptions.filter((o) => o.option_name.trim()),
      };
      if (editingMenuId) {
        await apiFetch(`/api/staff/menus/${editingMenuId}`, {method: 'PUT', body: JSON.stringify(payload)}, true);
      } else {
        await apiFetch('/api/staff/menus', {method: 'POST', body: JSON.stringify(payload)}, true);
      }
      setShowForm(false);
      await loadAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan menu.');
    } finally {
      setSavingMenu(false);
    }
  };

  const toggleAvailability = async (menu: MenuItem) => {
    const res = await apiFetch<{menus: MenuItem[]}>(
      `/api/staff/menus/${menu.id}/availability`,
      {method: 'PATCH', body: JSON.stringify({is_available: !menu.is_available})},
      true
    );
    setMenus(res.menus);
  };

  const deleteMenu = async (menu: MenuItem) => {
    if (!window.confirm(`Hapus menu "${menu.name}" secara permanen?`)) return;
    const res = await apiFetch<{menus: MenuItem[]}>(
      `/api/staff/menus/${menu.id}`,
      {method: 'DELETE'},
      true
    );
    setMenus(res.menus);
  };

  const handleAddTable = async (e: FormEvent) => {
    e.preventDefault();
    if (!newTableCode.trim()) return;
    try {
      const res = await apiFetch<{tables: CafeTable[]}>(
        '/api/staff/tables',
        {method: 'POST', body: JSON.stringify({code: newTableCode.trim(), label: newTableLabel.trim()})},
        true
      );
      setTables(res.tables);
      setNewTableCode('');
      setNewTableLabel('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menambah meja.');
    }
  };

  const handleRotateQr = async (code: string) => {
    if (!window.confirm(`Reset token QR untuk Meja ${code}? Stiker QR lama tidak akan berlaku lagi.`)) {
      return;
    }
    const res = await apiFetch<{tables: CafeTable[]}>(
      `/api/staff/tables/${encodeURIComponent(code)}/rotate-qr`,
      {method: 'POST'},
      true
    );
    setTables(res.tables);
  };

  const handleUploadBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await apiFetch<{url: string}>(
          '/api/staff/upload-image',
          {method: 'POST', body: JSON.stringify({dataUrl: reader.result})},
          true
        );
        setBackgroundInput(res.url);
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Gagal unggah background.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{settings: CafeSettings}>(
        '/api/staff/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            cafe_name: cafeNameInput,
            tax_percent: taxInput,
            service_percent: serviceInput,
            menu_background_url: backgroundInput || undefined,
            pin_kitchen: pinKitchenInput || undefined,
            pin_cashier: pinCashierInput || undefined,
            pin_admin: pinAdminInput || undefined,
          }),
        },
        true
      );
      setSettings(res.settings);
      setPinKitchenInput('');
      setPinCashierInput('');
      setPinAdminInput('');
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    }
  };

  const resetIngredientForm = () => {
    setEditingIngredientId(null);
    setIngName('');
    setIngUnit('pcs');
    setIngStock(0);
    setIngMin(1);
  };

  const handleEditIngredient = (ing: Ingredient) => {
    setEditingIngredientId(ing.id);
    setIngName(ing.name);
    setIngUnit(ing.unit);
    setIngStock(ing.stock_qty);
    setIngMin(ing.min_qty);
  };

  const handleSaveIngredient = async (e: FormEvent) => {
    e.preventDefault();
    setSavingIngredient(true);
    try {
      const payload = {
        name: ingName,
        unit: ingUnit,
        stock_qty: ingStock,
        min_qty: ingMin,
      };
      const res = editingIngredientId
        ? await apiFetch<{ingredients: Ingredient[]}>(
            `/api/staff/ingredients/${editingIngredientId}`,
            {method: 'PUT', body: JSON.stringify(payload)},
            true
          )
        : await apiFetch<{ingredients: Ingredient[]}>(
            '/api/staff/ingredients',
            {method: 'POST', body: JSON.stringify(payload)},
            true
          );
      setIngredients(res.ingredients);
      resetIngredientForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menyimpan bahan baku.');
    } finally {
      setSavingIngredient(false);
    }
  };

  const handleDeleteIngredient = async (ing: Ingredient) => {
    if (!window.confirm(`Hapus bahan baku "${ing.name}"?`)) return;
    try {
      const res = await apiFetch<{ingredients: Ingredient[]}>(
        `/api/staff/ingredients/${ing.id}`,
        {method: 'DELETE'},
        true
      );
      setIngredients(res.ingredients);
      if (editingIngredientId === ing.id) resetIngredientForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Gagal menghapus bahan baku.');
    }
  };

  return (
    <div className="min-h-screen bg-[#EFEAE1] text-stone-900">
      <header className="no-print sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-stone-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#9A3412] text-white grid place-items-center">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif-display text-lg font-bold leading-tight">
              Admin {settings.cafe_name}
            </h1>
            <p className="text-xs text-stone-500">Kelola Menu, Stok Habis, QR Meja &amp; Pajak</p>
          </div>
        </div>

        <nav className="flex items-center gap-2 text-xs font-semibold">
          <a href="/kitchen" className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200">
            Dapur
          </a>
          <a href="/kasir" className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200">
            Kasir
          </a>
          <a href="/admin" className="px-3 py-1.5 rounded-lg bg-stone-900 text-white">
            Admin
          </a>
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

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        {loadError && (
          <div className="rounded-2xl bg-red-50 border border-red-200 p-4 flex items-center justify-between text-xs text-red-800">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={loadAll}
              className="px-3 py-1.5 rounded-lg bg-red-700 text-white font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        <div className="no-print flex flex-wrap gap-2">
          {[
            {id: 'menus' as const, label: 'Menu & Stok', icon: UtensilsCrossed},
            {id: 'categories' as const, label: 'Kategori', icon: UtensilsCrossed},
            {id: 'ingredients' as const, label: 'Bahan Baku', icon: Package},
            {id: 'qr' as const, label: 'QR Code Meja', icon: QrCode},
            {id: 'settings' as const, label: 'Pengaturan', icon: Settings},
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`h-10 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer ${
                  tab === t.id ? 'bg-stone-900 text-white' : 'bg-white border border-stone-200 text-stone-700'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === 'categories' && (
          <section className="space-y-4">
            <h2 className="font-serif-display text-lg font-bold">Kategori ({categories.length})</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {categories.map((c) => (
                <div key={c.id} className="bg-white rounded-2xl border border-stone-200 p-4 flex items-center justify-between">
                  <div>
                    <div className="font-bold">{c.name}</div>
                    <div className="text-xs text-stone-500">Urutan: {c.sort_order}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Hapus kategori ini?')) return;
                      try {
                        const res = await apiFetch<{categories: Category[]}>('/api/staff/categories/' + c.id, {method:'DELETE'}, true);
                        setCategories(res.categories);
                      } catch (err) { alert(err instanceof Error ? err.message : 'Gagal'); }
                    }}
                    className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-red-100 grid place-items-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const name = prompt('Nama kategori baru?');
                if (!name) return;
                try {
                  const res = await apiFetch<{categories: Category[]}>('/api/staff/categories', {method:'POST', body: JSON.stringify({name, sort_order: categories.length + 1})}, true);
                  setCategories(res.categories);
                } catch (err) { alert(err instanceof Error ? err.message : 'Gagal'); }
              }}
              className="pt-2"
            >
              <button type="submit" className="h-10 px-4 rounded-xl bg-[#9A3412] text-white text-xs font-bold cursor-pointer">
                + Tambah Kategori
              </button>
            </form>
          </section>
        )}

        {tab === 'menus' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif-display text-lg font-bold">Daftar Menu ({menus.length})</h2>
              <button
                type="button"
                onClick={openNewMenuForm}
                className="h-10 px-4 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tambah Menu
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {menus.map((m) => (
                <div
                  key={m.id}
                  className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col justify-between gap-3 shadow-xs"
                >
                  <div className="flex gap-3">
                    <div
                      className={`w-16 h-16 rounded-full shrink-0 bg-no-repeat bg-stone-100 shadow ${
                        !m.is_available ? 'grayscale opacity-50' : ''
                      }`}
                      style={{
                        backgroundImage: `url("${m.image_url}")`,
                        backgroundSize: m.crop_size || '125% 125%',
                        backgroundPosition: m.crop_pos || '50% 50%',
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <span className="text-[10.5px] font-bold uppercase text-[#9A3412]">
                        {m.category_name}
                      </span>
                      <h3 className="font-serif-display font-bold text-base truncate">{m.name}</h3>
                      <p className="text-xs font-bold text-stone-700 tabular-nums">{fmtRp(m.base_price)}</p>
                      <p className="text-[11px] text-stone-500 truncate mt-0.5">
                        {m.options.map((o) => o.option_name).join(' · ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => toggleAvailability(m)}
                      className={`h-8 px-3 rounded-lg text-xs font-bold cursor-pointer ${
                        m.is_available
                          ? 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
                          : 'bg-red-100 text-red-800 hover:bg-red-200'
                      }`}
                    >
                      {m.is_available ? 'Tersedia' : 'Stok Habis'}
                    </button>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditMenuForm(m)}
                        className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-stone-200 grid place-items-center cursor-pointer"
                        title="Edit menu"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMenu(m)}
                        className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-red-100 text-stone-600 hover:text-red-700 grid place-items-center cursor-pointer"
                        title="Hapus menu"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'qr' && (
          <section className="space-y-5">
            <div className="no-print bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-serif-display text-base font-bold">Generator QR Meja (Wi-Fi Lokal)</h2>
                  <p className="text-xs text-stone-500">
                    Setiap meja memiliki token QR unik agar tamu tidak bisa memesan atas nama meja lain.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-9 px-4 rounded-xl bg-stone-900 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Cetak Semua QR
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    URL Dasar untuk QR Code
                  </label>
                  <input
                    type="text"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-stone-300 text-xs"
                  />
                  {lanUrls.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {lanUrls.map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setBaseUrl(u)}
                          className="text-[11px] px-2 py-0.5 rounded bg-stone-100 hover:bg-stone-200 font-medium cursor-pointer"
                        >
                          Pakai {u}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <form onSubmit={handleAddTable} className="flex items-end gap-2">
                  <div className="w-24">
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Kode</label>
                    <input
                      type="text"
                      value={newTableCode}
                      onChange={(e) => setNewTableCode(e.target.value)}
                      placeholder="09"
                      className="w-full h-9 px-3 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold text-stone-600 mb-1">Nama Meja</label>
                    <input
                      type="text"
                      value={newTableLabel}
                      onChange={(e) => setNewTableLabel(e.target.value)}
                      placeholder="Meja 09 (Teras)"
                      className="w-full h-9 px-3 rounded-lg border border-stone-300 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-9 px-3.5 rounded-lg bg-[#9A3412] text-white text-xs font-bold cursor-pointer"
                  >
                    + Meja
                  </button>
                </form>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {tables.map((t) => {
                const pathWithToken = `/?meja=${encodeURIComponent(t.code)}&k=${encodeURIComponent(t.qr_token || '')}`;
                const targetUrl = `${baseUrl.replace(/\/+$/, '')}${pathWithToken}`;
                const qrData = qrMap[t.code];
                return (
                  <div
                    key={t.id}
                    className="bg-white rounded-2xl border border-stone-200 p-4 text-center space-y-2 break-inside-avoid"
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A3412]">
                      {settings.cafe_name}
                    </div>
                    <div className="font-serif-display text-lg font-bold">{t.label}</div>
                    {qrData && (
                      <img
                        src={qrData}
                        alt={`QR ${t.label}`}
                        className="w-40 h-40 mx-auto rounded-lg border border-stone-100"
                      />
                    )}
                    <p className="text-[10px] text-stone-500 break-all">{targetUrl}</p>
                    <div className="no-print flex justify-center gap-1.5 pt-1">
                      {qrData && (
                        <a
                          href={qrData}
                          download={`QR-${t.code}-${settings.cafe_name}.png`}
                          className="h-8 px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          PNG
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRotateQr(t.code)}
                        title="Reset token QR"
                        className="h-8 px-2 rounded-lg bg-stone-100 hover:bg-stone-200 text-[11px] font-semibold inline-flex items-center cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                      <a
                        href={pathWithToken}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-2.5 rounded-lg bg-stone-900 text-white text-[11px] font-semibold inline-flex items-center"
                      >
                        Buka
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === 'ingredients' && (
          <section className="space-y-4">
            <div className="bg-white rounded-2xl border border-stone-200 p-5">
              <div className="flex items-center gap-2 mb-4">
                <Package className="w-5 h-5 text-[#9A3412]" />
                <h2 className="font-serif-display text-lg font-bold">Bahan Baku</h2>
              </div>
              <form onSubmit={handleSaveIngredient} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Nama Bahan</label>
                    <input
                      type="text"
                      value={ingName}
                      onChange={(e) => setIngName(e.target.value)}
                      placeholder="Contoh: Beras"
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Satuan</label>
                    <input
                      type="text"
                      value={ingUnit}
                      onChange={(e) => setIngUnit(e.target.value)}
                      placeholder="kg / liter / pcs"
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Stok Saat Ini</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={ingStock}
                      onChange={(e) => setIngStock(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 mb-1">Stok Minimum</label>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={ingMin}
                      onChange={(e) => setIngMin(Number(e.target.value))}
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={savingIngredient || !ingName.trim()}
                    className="h-10 px-5 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    {editingIngredientId ? 'Simpan Perubahan' : 'Tambah Bahan'}
                  </button>
                  {editingIngredientId && (
                    <button
                      type="button"
                      onClick={resetIngredientForm}
                      className="h-10 px-4 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
              {ingredients.length === 0 ? (
                <div className="py-14 text-center space-y-1">
                  <Package className="w-8 h-8 mx-auto text-stone-400" />
                  <p className="font-serif-display text-lg font-semibold">Belum ada bahan baku</p>
                  <p className="text-xs text-stone-500">Tambahkan bahan di form atas agar bisa dipantau dari Dapur.</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-stone-50 text-left text-xs text-stone-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Nama</th>
                        <th className="px-4 py-3 font-semibold">Stok</th>
                        <th className="px-4 py-3 font-semibold">Minimum</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ingredients.map((ing) => {
                        const isOut = ing.stock_qty <= 0;
                        const isLow = ing.stock_qty <= ing.min_qty;
                        return (
                          <tr key={ing.id} className="border-t border-stone-100">
                            <td className="px-4 py-3 font-semibold text-stone-900">{ing.name}</td>
                            <td className="px-4 py-3">
                              {ing.stock_qty} <span className="text-xs text-stone-500">{ing.unit}</span>
                            </td>
                            <td className="px-4 py-3 text-stone-600">
                              {ing.min_qty} {ing.unit}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  isOut
                                    ? 'bg-red-100 text-red-800'
                                    : isLow
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {isOut ? 'Habis' : isLow ? 'Menipis' : 'Aman'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleEditIngredient(ing)}
                                  className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-stone-200 grid place-items-center cursor-pointer"
                                  title="Edit"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteIngredient(ing)}
                                  className="h-8 w-8 rounded-lg bg-stone-100 hover:bg-red-100 text-stone-700 hover:text-red-700 grid place-items-center cursor-pointer"
                                  title="Hapus"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {tab === 'settings' && (
          <section className="max-w-lg bg-white rounded-2xl border border-stone-200 p-5">
            <h2 className="font-serif-display text-lg font-bold mb-4">Pengaturan Kafe &amp; Pajak</h2>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Nama Kafe / Restoran</label>
                <input
                  type="text"
                  value={cafeNameInput}
                  onChange={(e) => setCafeNameInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Pajak PB1 (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={taxInput}
                    onChange={(e) => setTaxInput(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">Service Charge (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={serviceInput}
                    onChange={(e) => setServiceInput(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                  />
                </div>
              </div>
              <div className="space-y-2 rounded-2xl border border-stone-200 bg-stone-50 p-3">
                <label className="block text-xs font-semibold text-stone-600">
                  Background Halaman Menu Tamu
                </label>
                <div
                  className="h-28 rounded-xl bg-stone-200 bg-cover bg-center border border-stone-300"
                  style={{backgroundImage: `url(${backgroundInput})`}}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={backgroundInput}
                    onChange={(e) => setBackgroundInput(e.target.value)}
                    placeholder="URL gambar atau unggah file"
                    className="flex-1 min-w-[180px] h-10 px-3 rounded-xl border border-stone-300 text-xs bg-white"
                  />
                  <label className="h-10 px-3 rounded-xl bg-stone-900 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <ImageUp className="w-4 h-4" />
                    Unggah
                    <input type="file" accept="image/*" onChange={handleUploadBackground} className="hidden" />
                  </label>
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-stone-200 bg-stone-50 p-3">
                <p className="text-xs font-semibold text-stone-600">PIN Staf (kosongkan jika tidak diubah)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-500 mb-1">Dapur</label>
                    <input
                      type="password"
                      value={pinKitchenInput}
                      onChange={(e) => setPinKitchenInput(e.target.value)}
                      placeholder="PIN Dapur"
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-500 mb-1">Kasir</label>
                    <input
                      type="password"
                      value={pinCashierInput}
                      onChange={(e) => setPinCashierInput(e.target.value)}
                      placeholder="PIN Kasir"
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-500 mb-1">Admin</label>
                    <input
                      type="password"
                      value={pinAdminInput}
                      onChange={(e) => setPinAdminInput(e.target.value)}
                      placeholder="PIN Admin"
                      className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm bg-white"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-stone-500">
                  Minimal 4 karakter. Mengubah PIN akan mengakhiri sesi staf lain.
                </p>
              </div>

              {settingsSaved && (
                <p className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                  Pengaturan berhasil disimpan!
                </p>
              )}

              <button
                type="submit"
                className="h-10 px-5 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan Pengaturan
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Menu Add/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-stone-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMenu}
            className="bg-white rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-serif-display text-xl font-bold">
              {editingMenuId ? 'Edit Menu' : 'Tambah Menu Baru'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Nama Hidangan</label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Kategori</label>
                <select
                  value={formCategoryId}
                  onChange={(e) => setFormCategoryId(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Harga (Rp)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={formPrice}
                  onChange={(e) => setFormPrice(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Kalori (kkal)</label>
                <input
                  type="number"
                  min={0}
                  value={formCalories}
                  onChange={(e) => setFormCalories(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">Estimasi (mnt)</label>
                <input
                  type="number"
                  min={1}
                  value={formPrep}
                  onChange={(e) => setFormPrep(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">Deskripsi</label>
              <textarea
                rows={2}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full p-3 rounded-xl border border-stone-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">Komposisi / Bahan</label>
              <input
                type="text"
                value={formIng}
                onChange={(e) => setFormIng(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-stone-300 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-stone-600">Foto Hidangan</label>
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  value={formImage}
                  onChange={(e) => setFormImage(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg border border-stone-300 text-xs"
                />
                <label className="h-9 px-3 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Unggah
                  <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_IMAGES.map((p) => (
                  <button
                    key={p.url}
                    type="button"
                    onClick={() => setFormImage(p.url)}
                    className="text-[11px] px-2 py-0.5 rounded bg-stone-100 hover:bg-stone-200 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-stone-200">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-700">Varian / Opsi Menu</label>
                <button
                  type="button"
                  onClick={() =>
                    setFormOptions((prev) => [
                      ...prev,
                      {
                        group_label: prev[0]?.group_label || 'Sajian',
                        option_name: '',
                        extra_price: 0,
                        is_default: false,
                      },
                    ])
                  }
                  className="text-xs font-bold text-[#9A3412] cursor-pointer"
                >
                  + Tambah Varian
                </button>
              </div>
              {formOptions.map((opt, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    type="text"
                    placeholder="Grup"
                    value={opt.group_label}
                    onChange={(e) =>
                      setFormOptions((prev) =>
                        prev.map((o, i) => (i === idx ? {...o, group_label: e.target.value} : o))
                      )
                    }
                    className="col-span-4 h-9 px-2.5 rounded-lg border border-stone-300 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Nama opsi"
                    value={opt.option_name}
                    onChange={(e) =>
                      setFormOptions((prev) =>
                        prev.map((o, i) => (i === idx ? {...o, option_name: e.target.value} : o))
                      )
                    }
                    className="col-span-4 h-9 px-2.5 rounded-lg border border-stone-300 text-xs"
                  />
                  <input
                    type="number"
                    placeholder="+Rp"
                    min={0}
                    value={opt.extra_price}
                    onChange={(e) =>
                      setFormOptions((prev) =>
                        prev.map((o, i) => (i === idx ? {...o, extra_price: Number(e.target.value)} : o))
                      )
                    }
                    className="col-span-3 h-9 px-2.5 rounded-lg border border-stone-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setFormOptions((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 h-9 text-stone-400 hover:text-red-600 grid place-items-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="h-10 px-4 rounded-xl bg-stone-100 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingMenu}
                className="h-10 px-5 rounded-xl bg-[#9A3412] text-white text-xs font-bold cursor-pointer"
              >
                {savingMenu ? 'Menyimpan...' : 'Simpan Menu'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export function AdminPage() {
  return (
    <StaffPinGate title="Admin & QR Meja" role="admin">
      {({onLogout}) => <AdminDashboard onLogout={onLogout} />}
    </StaffPinGate>
  );
}
