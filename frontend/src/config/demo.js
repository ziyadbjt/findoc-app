// Identifiants du compte de demonstration (base backend/findoc.db).
// Ils ne sont affiches et pre-remplis qu'en developpement, ou si VITE_DEMO_LOGIN=true.
export const DEMO_IDENTIFIER = import.meta.env.VITE_DEMO_IDENTIFIER || "ziyad"
export const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || "password123"
export const SHOW_DEMO_LOGIN = import.meta.env.DEV || import.meta.env.VITE_DEMO_LOGIN === "true"
