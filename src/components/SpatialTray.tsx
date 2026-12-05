import type {CartEntry, MenuItem} from '../types.ts';

interface SpatialTrayProps {
  menus: MenuItem[];
  cart: CartEntry[];
  focusedMenu: MenuItem | null;
  recentlyAddedMenuId: number | null;
  onDecrementMenu: (menuId: number) => void;
}

export function SpatialTray({
  menus,
  cart,
  focusedMenu,
  recentlyAddedMenuId,
  onDecrementMenu,
}: SpatialTrayProps) {
  const menuById = new Map(menus.map((m) => [m.id, m]));

  // Aggregate total qty per dish across variants/notes
  const grouped = new Map<number, {menu: MenuItem; qty: number}>();
  for (const entry of cart) {
    const menu = menuById.get(entry.menuId);
    if (!menu) continue;
    const prev = grouped.get(entry.menuId);
    if (prev) prev.qty += entry.qty;
    else grouped.set(entry.menuId, {menu, qty: entry.qty});
  }

  const placedDishes = Array.from(grouped.values());
  const usePresetSlots =
    placedDishes.length <= 5 &&
    placedDishes.every((d) => d.menu.tray_slot !== null);

  return (
    <div className="w-full flex justify-center" style={{perspective: '1100px'}}>
      <div
        className="oak-tray relative w-full max-w-[340px] lg:max-w-[460px] aspect-[4/3] rounded-[22px] overflow-hidden transition-transform duration-500"
        style={{
          transform: 'rotateX(10deg) rotateY(2deg)',
        }}
      >
        {placedDishes.length === 0 && (
          <div className="absolute inset-[13%] rounded-2xl border border-dashed border-stone-600/30 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
            <p className="font-serif-display text-sm sm:text-base font-semibold text-stone-900">
              Tatakan Masih Kosong
            </p>
            <p className="text-[11.5px] sm:text-xs text-stone-600 mt-1 max-w-[24ch] leading-relaxed">
              Pilih menu favorit Anda, lalu tambahkan ke tatakan saji.
            </p>
          </div>
        )}

        {/* Ghost preview halo for focused menu if it has a preset slot and isn't on the tray yet */}
        {usePresetSlots &&
          focusedMenu?.tray_slot &&
          !grouped.has(focusedMenu.id) && (
            <div
              className="absolute aspect-square rounded-full border-2 border-dashed border-[#9A3412]/45 bg-[#FFFDF9]/30 pointer-events-none transition-all duration-300"
              style={{
                left: focusedMenu.tray_slot.left,
                top: focusedMenu.tray_slot.top,
                width: focusedMenu.tray_slot.width,
              }}
            />
          )}

        {usePresetSlots ? (
          placedDishes.map(({menu, qty}) => {
            const slot = menu.tray_slot!;
            const isScanning = recentlyAddedMenuId === menu.id;
            return (
              <button
                key={menu.id}
                type="button"
                onClick={() => onDecrementMenu(menu.id)}
                title={`Kurangi ${menu.name}`}
                aria-label={`Kurangi ${menu.name} dari tatakan`}
                className="group absolute aspect-square rounded-full p-0 cursor-pointer transition-transform duration-200 hover:scale-105 active:scale-95"
                style={{
                  left: slot.left,
                  top: slot.top,
                  width: slot.width,
                }}
              >
                <div
                  className={`plate-disc-shadow relative w-full h-full rounded-full overflow-hidden ${
                    isScanning ? 'animate-plate-reveal' : ''
                  }`}
                >
                  <div
                    className="w-full h-full bg-no-repeat"
                    style={{
                      backgroundImage: `url("${menu.image_url}")`,
                      backgroundSize: menu.crop_size || '125% 125%',
                      backgroundPosition: menu.crop_pos || '50% 50%',
                    }}
                  />
                  {isScanning && (
                    <div className="animate-plate-scanline absolute -left-[10%] -right-[10%] h-[2px] bg-gradient-to-r from-transparent via-white to-transparent shadow-[0_0_12px_3px_rgba(255,255,255,0.85)] pointer-events-none" />
                  )}
                  <div className="absolute inset-0 rounded-full bg-stone-950/50 text-white text-[11px] font-semibold grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity">
                    Kurangi
                  </div>
                </div>
                {qty > 1 && (
                  <span className="absolute right-0 bottom-0 min-w-[24px] h-6 px-1.5 rounded-full bg-stone-900 text-[#FAF8F5] text-[11px] font-bold border-2 border-[#FAF8F5] grid place-items-center shadow">
                    ×{qty}
                  </span>
                )}
              </button>
            );
          })
        ) : (
          <div className="absolute inset-[10%] grid grid-cols-3 sm:grid-cols-4 gap-2.5 place-items-center content-center">
            {placedDishes.map(({menu, qty}) => {
              const isScanning = recentlyAddedMenuId === menu.id;
              return (
                <button
                  key={menu.id}
                  type="button"
                  onClick={() => onDecrementMenu(menu.id)}
                  title={`Kurangi ${menu.name}`}
                  className="group relative w-full max-w-[74px] aspect-square rounded-full cursor-pointer transition-transform hover:scale-105 active:scale-95"
                >
                  <div
                    className={`plate-disc-shadow relative w-full h-full rounded-full overflow-hidden ${
                      isScanning ? 'animate-plate-reveal' : ''
                    }`}
                  >
                    <div
                      className="w-full h-full bg-no-repeat"
                      style={{
                        backgroundImage: `url("${menu.image_url}")`,
                        backgroundSize: menu.crop_size || '125% 125%',
                        backgroundPosition: menu.crop_pos || '50% 50%',
                      }}
                    />
                    <div className="absolute inset-0 rounded-full bg-stone-950/50 text-white text-[10px] font-semibold grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity">
                      Kurangi
                    </div>
                  </div>
                  {qty > 1 && (
                    <span className="absolute -right-1 -bottom-1 min-w-[22px] h-[22px] px-1 rounded-full bg-stone-900 text-[#FAF8F5] text-[10px] font-bold border-2 border-[#FAF8F5] grid place-items-center shadow">
                      ×{qty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
