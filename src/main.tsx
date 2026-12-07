import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import './index.css';
import { App } from './App';

if (Capacitor.isNativePlatform()) {
  void CapApp.addListener('backButton', () => {
    const evt = new CustomEvent('rth:back-button', { cancelable: true });
    window.dispatchEvent(evt);
    // If no in-app drawer/modal handled the back press, stay in run rather than accidental exit
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
