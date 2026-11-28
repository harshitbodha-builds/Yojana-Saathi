import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

registerSW({
  immediate: true,
  onOfflineReady() {
    // App shell and packs are cached for offline use
  },
});

createRoot(document.getElementById('root')!).render(<App />);
