import {useEffect, useState} from 'react';
import {AdminPage} from './pages/AdminPage.tsx';
import {CashierPage} from './pages/CashierPage.tsx';
import {CustomerMenuPage} from './pages/CustomerMenuPage.tsx';
import {KitchenPage} from './pages/KitchenPage.tsx';

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname.toLowerCase());

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname.toLowerCase());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (pathname.startsWith('/kitchen')) {
    return <KitchenPage />;
  }
  if (pathname.startsWith('/kasir')) {
    return <CashierPage />;
  }
  if (pathname.startsWith('/admin')) {
    return <AdminPage />;
  }
  return <CustomerMenuPage />;
}
