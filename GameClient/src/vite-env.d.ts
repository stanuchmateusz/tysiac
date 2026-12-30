/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BASE_PATH: string;
  readonly VITE_BACKEND_URL: string;
  readonly VITE_ASSETS_PATH: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
