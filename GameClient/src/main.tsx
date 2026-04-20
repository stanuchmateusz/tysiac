import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
// src/main.tsx
import { getBase } from './utils/GetBase';

getBase().then((base) => {
  // Dynamically set asset base for anything loaded after boot
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App basename={base} />
    </StrictMode>,
  );
});
