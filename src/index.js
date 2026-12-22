import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import reportWebVitals from './reportWebVitals';
import { registrarServiceWorker } from './serviceWorkerRegistration';
import { TEMA_ACTUAL } from './config/theme';

// El tema (claro u oscuro) también cambia los componentes de la interfaz, no solo los colores en línea
document.documentElement.setAttribute('data-tema', TEMA_ACTUAL);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();

// App instalable: permite abrir TRIAGE360 sin señal (ver public/service-worker.js)
registrarServiceWorker();
