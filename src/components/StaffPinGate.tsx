import {useEffect, useState, type FormEvent, type ReactNode} from 'react';
import {Lock, UtensilsCrossed} from 'lucide-react';
import type {StaffRole} from '../types.ts';
import {apiFetch} from '../utils/format.ts';

interface StaffPinGateProps {
  title: string;
  role: StaffRole;
  children: (props: {onLogout: () => void}) => ReactNode;
}

const ROLE_LABEL: Record<StaffRole, string> = {
  kitchen: 'Dapur',
  cashier: 'Kasir',
  admin: 'Admin',
};

export function StaffPinGate({title, role, children}: StaffPinGateProps) {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{authenticated: boolean; role: StaffRole | null}>('/api/staff/session')
      .then((res) => {
        // Admin may access every staff area; other roles only their own page.
        if (active) setAuthenticated(res.authenticated && (res.role === role || res.role === 'admin'));
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    const onUnauth = () => setAuthenticated(false);
    window.addEventListener('tokokita:staff-unauth', onUnauth);
    return () => {
      active = false;
      window.removeEventListener('tokokita:staff-unauth', onUnauth);
    };
  }, [role]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch<{ok: boolean}>('/api/staff/login', {
        method: 'POST',
        body: JSON.stringify({pin, role}),
      });
      setAuthenticated(true);
      setPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN salah.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/staff/logout', {method: 'POST'});
    } finally {
      setAuthenticated(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#EFEAE1] flex items-center justify-center p-4 text-xs text-stone-600">
        Memeriksa sesi staf...
      </div>
    );
  }

  if (authenticated) {
    return <>{children({onLogout: handleLogout})}</>;
  }

  return (
    <div className="min-h-screen bg-[#EFEAE1] flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white/90 border border-stone-200 shadow-xl p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-[#9A3412] text-white flex items-center justify-center shadow">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#9A3412]">
              TokoKita Staff · {ROLE_LABEL[role]}
            </p>
            <h1 className="font-serif-display text-xl font-bold text-stone-900">{title}</h1>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-stone-600 mb-1.5">
              Masukkan PIN {ROLE_LABEL[role]}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder={`PIN ${ROLE_LABEL[role]}`}
                autoFocus
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-stone-300 bg-stone-50 text-stone-900 font-semibold tracking-widest focus:outline-none focus:ring-2 focus:ring-[#9A3412]"
              />
            </div>
          </div>

          {error && <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}

          <button
            type="submit"
            disabled={loading || !pin.trim()}
            className="w-full h-11 rounded-xl bg-[#9A3412] hover:bg-[#7C2D12] disabled:opacity-45 text-white font-semibold text-sm transition cursor-pointer"
          >
            {loading ? 'Memverifikasi...' : 'Masuk'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-stone-200 flex items-center justify-between text-xs text-stone-500">
          <a href="/" className="hover:text-stone-900 underline">
            Kembali ke Menu Tamu
          </a>
          <span>PIN bisa diubah Admin</span>
        </div>
      </div>
    </div>
  );
}
