/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the checkout and contact endpoints. Replaced by the Render server URL in Phase 3. */
  readonly VITE_FIREBASE_FUNCTIONS?: string
}

declare global {
  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
}
