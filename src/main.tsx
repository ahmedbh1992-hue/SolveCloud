import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initPWAInstallListeners} from './lib/usePWAInstall';
import {installVignetteBypassClickGuard} from './lib/monetagVignette';

installVignetteBypassClickGuard();
initPWAInstallListeners();

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', {scope: '/'}).catch(() => {
      // Ignore SW registration failures in restricted preview contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
