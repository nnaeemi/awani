/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the AWANI server (server/ folder, on Render): contact form and checkout. */
  readonly VITE_API_URL?: string
  /** Address shown when the contact form can't send. Optional. */
  readonly VITE_CONTACT_EMAIL?: string
}

declare global {
  interface ImportMeta {
    readonly env: ImportMetaEnv
  }
}
