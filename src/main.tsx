import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './index.css';

// ลูกค้าที่สแกน QR โหลดเฉพาะหน้าสั่งอาหาร ไม่โหลดแอปของร้าน
const Root = window.location.pathname.startsWith('/t/')
  ? lazy(() => import('./customer/CustomerApp').then((m) => ({ default: m.CustomerApp })))
  : lazy(() => import('./App').then((m) => ({ default: m.App })));

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><Suspense><Root /></Suspense></ErrorBoundary></StrictMode>);
