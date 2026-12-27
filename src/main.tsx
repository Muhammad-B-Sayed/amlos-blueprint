import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/theme.css';
import App from './App';
import { services } from './services';
import { bindAssistant } from './state';

// The design tool talks to the assistant. The delivered apps (src/live.tsx) never bind it.
bindAssistant(services);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
