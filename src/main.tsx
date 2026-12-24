import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { TRACK_PATH } from './domain/delivery';
import { ErrorBoundary } from './ui/ErrorBoundary';
import './index.css';

// ลูกค้าโหลดเฉพาะหน้าของตัวเอง ไม่โหลดแอปของร้าน
const path = window.location.pathname;
const Root = path.startsWith(TRACK_PATH) ? lazy(() => import('./customer/TrackApp').then((m) => ({ default: m.TrackApp })))
  : path.startsWith('/t/') ? lazy(() => import('./customer/CustomerApp').then((m) => ({ default: m.CustomerApp })))
  : lazy(() => import('./App').then((m) => ({ default: m.App })));

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><Suspense><Root /></Suspense></ErrorBoundary></StrictMode>);
