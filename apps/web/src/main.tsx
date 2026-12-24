import '@fontsource/archivo/400.css';
import '@fontsource/archivo/500.css';
import '@fontsource/archivo/600.css';
import '@fontsource/archivo/800.css';
// Wordmark only: one weight, Latin subset (~20 KB).
import '@fontsource/plus-jakarta-sans/latin-800.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppProvider } from './lib/store';
import App from './App';
import './styles.css';
import { startUpdates } from './lib/update';
import { listenInstall } from './lib/install';
import { noCopy } from './lib/nocopy';

// before the app mounts: the browser's install offer can come early
listenInstall();
noCopy();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);

if (import.meta.env.PROD) {
  // updateViaCache 'none': the browser always asks the server for sw.js, so a new deploy is seen at once
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  startUpdates();
}
