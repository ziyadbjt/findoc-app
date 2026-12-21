// Etat de la demo, conserve dans le navigateur du visiteur.
import { buildSeed } from "./seed"

const KEY = "findoc:demo:v1"
const MAX_AGE = 7 * 86400000

let state = null
// Fichiers importes pendant la visite (non persistes : trop volumineux pour localStorage).
export const fichiers = new Map()

export function getState() {
  if (state) return state
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null")
    // Au-dela de quelques jours, les dates relatives ne sont plus actuelles : on repart a neuf.
    if (saved?.seededAt && Date.now() - saved.seededAt < MAX_AGE) state = saved
  } catch {
    state = null
  }
  if (!state) {
    state = buildSeed()
    save()
  }
  return state
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Stockage plein ou bloque : la demo continue en memoire.
  }
}

export function nextId() {
  const s = getState()
  s.nextId += 1
  return s.nextId
}

export function log(action, details, ressource = "dossier", ressource_id = null) {
  const s = getState()
  s.audit.unshift({
    id: nextId(), user_email: s.user.email, action, ressource, ressource_id, details, ip: null,
    created_at: new Date().toISOString(),
  })
  s.audit = s.audit.slice(0, 200)
  save()
}

export function resetState() {
  state = null
  fichiers.clear()
  // Efface aussi les preferences et caches crees par les pages pendant la visite.
  Object.keys(localStorage)
    .filter((key) => key !== "theme")
    .forEach((key) => localStorage.removeItem(key))
  sessionStorage.clear()
}
