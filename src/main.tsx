import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import AdminPanel from './components/AdminPanel';
import TransitHelp from './components/TransitHelp';
import LegalPage from './components/LegalPage';
import ParentConsentPage from './components/ParentConsentPage';
import AccountDeletionPage from './components/AccountDeletionPage';
import { localizeDocument, t } from './services/i18n';
import { registerAlertWorker } from './services/alerts';
import { NativeTurnstilePage } from './components/Auth/useTurnstile';
import './index.css';
import 'leaflet/dist/leaflet.css';

const VehicleHistory = React.lazy(() => import('./components/VehicleHistory'));

localizeDocument();
registerAlertWorker();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {window.location.pathname === '/auth/turnstile' ? <NativeTurnstilePage /> :
      window.location.pathname === '/admin' ? <AdminPanel /> : window.location.pathname === '/confirm-parent' ? <ParentConsentPage /> : window.location.pathname === '/delete-account' ? <AccountDeletionPage /> : ['/privacy', '/terms', '/cookies'].includes(window.location.pathname) ? <LegalPage /> : ['/status', '/feedback'].includes(window.location.pathname) ? <TransitHelp feedback={window.location.pathname === '/feedback'} /> : /^\/vehicle-history\/?$/.test(window.location.pathname) ? (
        <React.Suspense fallback={<p role="status" className="p-4 text-sm">{t("Učitavam povijest vozila…")}</p>}>
          <VehicleHistory />
        </React.Suspense>
      ) : <AuthProvider><App /></AuthProvider>}
  </React.StrictMode>
);
