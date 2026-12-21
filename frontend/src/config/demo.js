// Identifiants du compte de demonstration (base backend/findoc.db).
// Ils ne sont affiches et pre-remplis qu'en developpement, ou si VITE_DEMO_LOGIN=true.
export const DEMO_IDENTIFIER = import.meta.env.VITE_DEMO_IDENTIFIER || "ziyad"
export const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || "password123"
export const SHOW_DEMO_LOGIN = import.meta.env.DEV || import.meta.env.VITE_DEMO_LOGIN === "true"

// Mode demo : l'application tourne sans API, avec des donnees fictives conservees dans le
// navigateur du visiteur. Actif quand aucune API n'est configuree hors de localhost, ou si
// VITE_DEMO_MODE=true.
const HOST = typeof window !== "undefined" && window.location.hostname ? window.location.hostname : "127.0.0.1"
const IS_LOCAL = HOST === "localhost" || HOST === "127.0.0.1"
const FORCE_DEMO = import.meta.env.VITE_DEMO_MODE === "true"

export const API_BASE = FORCE_DEMO
  ? null
  : import.meta.env.VITE_API_URL?.replace(/\/$/, "") || (IS_LOCAL ? "http://127.0.0.1:8000" : null)

export const DEMO_MODE = !API_BASE
