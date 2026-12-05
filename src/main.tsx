import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/app.css';
import './engine';
import { App } from './App';

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

// Register offline service worker so bundled fonts and app shell are cached locally
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore registration failure in unsupported embedded contexts
    });
  });
}
