import {useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import type {MenuItem} from '../types.ts';
import {fmtRp} from '../utils/format.ts';

interface MenuArcProps {
  menus: MenuItem[];
  focusedIndex: number;
  onFocusChange: (index: number) => void;
  onQuickAdd: (item: MenuItem) => void;
}

const mod = (n: number, m: number) => ((n % m) + m) % m;

export function MenuArc({menus, focusedIndex, onFocusChange, onQuickAdd}: MenuArcProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [stageWidth, setStageWidth] = useState(520);

  // Use at least 6 virtual slots when there are 2..5 items so the arc looks balanced
  const displayMenus =
    menus.length >= 2 && menus.length <= 5 ? [...menus, ...menus] : menus;
  const virtualCount = displayMenus.length;

  const posRef = useRef(0);
  const targetRef = useRef(0);
  const draggingRef = useRef(false);
  const focusedRef = useRef(focusedIndex);
  const menusRef = useRef(menus);
  menusRef.current = menus;
  focusedRef.current = focusedIndex;

  // Sync external focus change (e.g. category tab or reset) into targetRef smoothly
  useEffect(() => {
    if (virtualCount <= 1) {
      posRef.current = 0;
      targetRef.current = 0;
      return;
    }
    const currentIdx = mod(Math.round(targetRef.current), menus.length);
    if (currentIdx !== focusedIndex) {
      const half = virtualCount / 2;
      let bestDelta = focusedIndex - mod(Math.round(targetRef.current), menus.length);
      if (bestDelta > half) bestDelta -= virtualCount;
      if (bestDelta < -half) bestDelta += virtualCount;
      targetRef.current += bestDelta;
    }
  }, [focusedIndex, menus.length, virtualCount]);

  useEffect(() => {
    const updateSize = () => {
      if (stageRef.current) {
        setStageWidth(stageRef.current.clientWidth || 480);
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  useEffect(() => {
    if (virtualCount === 0) return;

    let rafId = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stacked = window.innerWidth <= 960;
    const cw = stacked
      ? Math.min(stageWidth * 0.42, 162)
      : Math.min(stageWidth * 0.29, window.innerHeight * 0.26, 184);
    const xs = (stacked ? [0, 0.37, 0.6, 0.74, 0.82, 0.88] : [0, 0.29, 0.48, 0.61, 0.7, 0.76]).map(
      (v) => v * stageWidth
    );

    const xAt = (a: number) => {
      if (a >= 5) return xs[5];
      const i = Math.floor(a);
      const f = a - i;
      return xs[i] + (xs[i + 1] - xs[i]) * f;
    };

    const frame = (now: number) => {
      const t = now * 0.001;
      if (reducedMotion) {
        if (!draggingRef.current) posRef.current = targetRef.current;
      } else if (!draggingRef.current) {
        posRef.current += (targetRef.current - posRef.current) * 0.14;
      }

      const len = virtualCount;
      const half = len / 2;

      for (let i = 0; i < len; i++) {
        const el = cardRefs.current[i];
        if (!el) continue;

        let u = 0;
        if (len > 1) {
          u = mod(i - posRef.current + half, len) - half;
        }
        const a = Math.abs(u);
        const sg = Math.sign(u);

        const x = sg * xAt(a);
        const s = 1 / (1 + 0.25 * Math.pow(a, 1.15));
        const z = -110 * a;
        const ry = -sg * (16 + 7 * Math.min(2, a));
        const blur = Math.max(0, a - 0.85) * 1.8;
        const op = a > 1.75 ? Math.max(0, 1 - (a - 1.75) / 0.75) : 1;
        const bob = reducedMotion ? 0 : Math.sin(t * 1.1 + i * 1.37) * 3.5 * Math.min(1, a + 0.25);
        const y = bob - (1 - s) * 12;

        el.style.width = `${cw}px`;
        el.style.height = `${cw * 1.35}px`;
        el.style.left = `${-cw * 0.5}px`;
        el.style.top = `${-cw * 0.675}px`;

        if (op < 0.02) {
          el.style.visibility = 'hidden';
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          el.style.visibility = 'visible';
          el.style.opacity = op.toFixed(3);
          el.style.pointerEvents = 'auto';
          el.style.zIndex = String(Math.round(100 - 15 * a));
          el.style.filter = blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : 'none';
          el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(
            1
          )}px) perspective(1100px) translateZ(${z.toFixed(1)}px) rotateY(${ry.toFixed(
            1
          )}deg) scale(${s.toFixed(3)})`;
        }

        if (a < 0.35) {
          el.setAttribute('data-center', 'true');
        } else {
          el.removeAttribute('data-center');
        }
      }

      if (menusRef.current.length > 0) {
        const nextIdx = mod(Math.round(posRef.current), menusRef.current.length);
        if (nextIdx !== focusedRef.current) {
          focusedRef.current = nextIdx;
          onFocusChange(nextIdx);
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [stageWidth, virtualCount, onFocusChange]);

  // Pointer drag / swipe handling
  const dragState = useRef<{
    ptrId: number | null;
    startX: number;
    startPos: number;
    moved: number;
    lastX: number;
    lastT: number;
    vel: number;
    cardIndex: number | null;
  }>({
    ptrId: null,
    startX: 0,
    startPos: 0,
    moved: 0,
    lastX: 0,
    lastT: 0,
    vel: 0,
    cardIndex: null,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragState.current.ptrId !== null) return;
    const cardEl = (e.target as HTMLElement).closest('[data-card-idx]') as HTMLElement | null;
    dragState.current = {
      ptrId: e.pointerId,
      startX: e.clientX,
      startPos: posRef.current,
      moved: 0,
      lastX: e.clientX,
      lastT: performance.now(),
      vel: 0,
      cardIndex: cardEl ? Number(cardEl.dataset.cardIdx) : null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragState.current;
    if (e.pointerId !== st.ptrId || virtualCount <= 1) return;
    const dx = e.clientX - st.startX;
    st.moved = Math.max(st.moved, Math.abs(dx));
    if (st.moved >= 6) {
      draggingRef.current = true;
    }
    const stepPx = Math.max(105, stageWidth * 0.28);
    posRef.current = st.startPos - dx / stepPx;

    const now = performance.now();
    const dt = now - st.lastT;
    if (dt > 0) {
      const instV = (e.clientX - st.lastX) / dt;
      st.vel = st.vel * 0.5 + instV * 0.5;
    }
    st.lastX = e.clientX;
    st.lastT = now;
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragState.current;
    if (e.pointerId !== st.ptrId) return;
    st.ptrId = null;

    if (virtualCount > 1 && st.moved >= 8) {
      const now = performance.now();
      const flick = now - st.lastT > 85 ? 0 : st.vel;
      targetRef.current = Math.round(posRef.current - flick * 2.5);
    }

    if (st.moved < 8 && st.cardIndex !== null) {
      const len = virtualCount;
      const half = len / 2;
      const u = len > 1 ? mod(st.cardIndex - posRef.current + half, len) - half : 0;
      if (Math.abs(u) < 0.35) {
        const it = displayMenus[st.cardIndex];
        if (it && it.is_available) onQuickAdd(it);
      } else {
        targetRef.current = Math.round(posRef.current + u);
      }
    }

    draggingRef.current = false;
  };

  if (menus.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center rounded-3xl glass px-6 text-center text-sm text-stone-600">
        Tidak ada menu yang cocok di kategori ini.
      </div>
    );
  }

  return (
    <div className="relative w-full h-[230px] sm:h-[255px] flex items-center justify-center select-none">
      {virtualCount > 1 && (
        <button
          type="button"
          onClick={() => {
            targetRef.current -= 1;
          }}
          aria-label="Menu sebelumnya"
          className="glass absolute left-1 sm:left-2 z-30 w-10 h-10 rounded-full grid place-items-center text-stone-900 hover:bg-white transition active:scale-90 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      )}

      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="relative w-full h-full overflow-hidden touch-pan-y cursor-grab active:cursor-grabbing"
        style={{
          WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)',
          maskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)',
        }}
      >
        <div className="absolute left-1/2 top-1/2 w-0 h-0">
          {displayMenus.map((item, idx) => (
            <div
              key={`${item.id}-${idx}`}
              ref={(el) => {
                cardRefs.current[idx] = el;
              }}
              data-card-idx={idx}
              className="glass absolute rounded-[22px] overflow-hidden transition-[box-shadow] duration-300 data-[center=true]:ring-2 data-[center=true]:ring-[#9A3412]/35"
            >
              <div className="relative w-full h-full p-2.5 flex flex-col items-center justify-between">
                <div className="relative w-[70%] aspect-square rounded-full overflow-hidden bg-[#F4EFE6] shadow-md mt-0.5 pointer-events-none">
                  <div
                    className={`w-full h-full bg-no-repeat ${!item.is_available ? 'grayscale opacity-55' : ''}`}
                    style={{
                      backgroundImage: `url("${item.image_url}")`,
                      backgroundSize: item.crop_size || '125% 125%',
                      backgroundPosition: item.crop_pos || '50% 50%',
                    }}
                  />
                  {!item.is_available && (
                    <span className="absolute inset-0 bg-stone-950/45 text-white text-[10px] font-bold uppercase tracking-wider grid place-items-center">
                      Habis
                    </span>
                  )}
                </div>

                <div className="w-full text-center px-1 pointer-events-none">
                  <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#9A3412] truncate">
                    {item.category_name}
                  </div>
                  <div className="font-serif-display text-[13px] sm:text-[14px] font-semibold text-stone-900 truncate leading-tight">
                    {item.name}
                  </div>
                  <div className="text-[11.5px] font-bold text-stone-600 tabular-nums mt-0.5">
                    {fmtRp(item.base_price)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {virtualCount > 1 && (
        <button
          type="button"
          onClick={() => {
            targetRef.current += 1;
          }}
          aria-label="Menu berikutnya"
          className="glass absolute right-1 sm:right-2 z-30 w-10 h-10 rounded-full grid place-items-center text-stone-900 hover:bg-white transition active:scale-90 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      )}
    </div>
  );
}
