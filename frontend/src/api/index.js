import axios from "axios";
import { API_BASE as BASE, DEMO_MODE } from "../config/demo";

// Sans API configuree (demo en ligne), chaque appel est servi dans le navigateur par ./demo,
// charge uniquement dans ce cas.
const demo = async (name, ...args) => (await import("./demo"))[name](...args);

const auth = (token) => ({ headers: { Authorization: `Bearer ${token}` } });

const isTouchAppleDevice = () => {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isModernIPad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return isIOS || isModernIPad;
};

export const loginUser = (identifier, password) => {
  if (DEMO_MODE) return demo("loginUser");
  const form = new URLSearchParams({ username: identifier, password });
  return axios.post(`${BASE}/auth/login`, form, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
};

export const getMe = (token) => {
  if (DEMO_MODE) return demo("getMe");
  return axios.get(`${BASE}/auth/me`, auth(token));
};

export const getDossiers = (token) => {
  if (DEMO_MODE) return demo("getDossiers");
  return axios.get(`${BASE}/dossiers/`, auth(token));
};
export const getDossier = (token, id) => {
  if (DEMO_MODE) return demo("getDossier", id);
  return axios.get(`${BASE}/dossiers/${id}`, auth(token));
};
export const updateDossier = (token, id, payload) => {
  if (DEMO_MODE) return demo("updateDossier", id, payload);
  return axios.patch(`${BASE}/dossiers/${id}`, payload, auth(token));
};
export const getPCM = (token, dossierId) => {
  if (DEMO_MODE) return demo("getPCM", dossierId);
  return axios.get(`${BASE}/dossiers/${dossierId}/pcm`, auth(token));
};
export const replacePCM = (token, dossierId, comptes) => {
  if (DEMO_MODE) return demo("replacePCM", dossierId, comptes);
  return axios.put(`${BASE}/dossiers/${dossierId}/pcm`, comptes, auth(token));
};
export const extractSocieteFromDoc = (token, file) => {
  if (DEMO_MODE) return demo("extractSocieteFromDoc", file);
  const form = new FormData();
  form.append("file", file);
  return axios.post(`${BASE}/dossiers/extract-societe`, form, {
    headers: { Authorization: `Bearer ${token}` },
  });
};

export const createDossier = (token, data) => {
  if (DEMO_MODE) return demo("createDossier", data);
  const params = { ...data };
  if (params.capital_social === "" || params.capital_social == null) delete params.capital_social;
  if (params.logo_hue == null) delete params.logo_hue;
  return axios.post(`${BASE}/dossiers/`, null, { ...auth(token), params });
};
export const deleteDossier = (token, id) => {
  if (DEMO_MODE) return demo("deleteDossier", id);
  return axios.delete(`${BASE}/dossiers/${id}`, auth(token));
};

export const getFactures = (token, dossierId) => {
  if (DEMO_MODE) return demo("getFactures", dossierId);
  return axios.get(`${BASE}/factures/${dossierId}`, auth(token));
};

export const updateFacture = (token, factureId, payload) => {
  if (DEMO_MODE) return demo("updateFacture", factureId, payload);
  return axios.patch(`${BASE}/factures/item/${factureId}`, payload, auth(token));
};

export const getFactureFile = (token, factureId) => {
  if (DEMO_MODE) return demo("getFactureFile", factureId);
  return axios.get(`${BASE}/factures/item/${factureId}/file`, {
    ...auth(token),
    responseType: "blob",
  });
};

export const uploadFactures = (token, dossierId, files, options = {}) => {
  if (DEMO_MODE) return demo("uploadFactures", dossierId, files, options);
  const form = new FormData();
  files.forEach((file) => form.append("files", file));
  return axios.post(`${BASE}/factures/${dossierId}/upload`, form, {
    headers: { Authorization: `Bearer ${token}` },
    onUploadProgress: options.onUploadProgress,
  });
};

export const getEcritures = (token, dossierId) => {
  if (DEMO_MODE) return demo("getEcritures", dossierId);
  return axios.get(`${BASE}/factures/${dossierId}/ecritures`, auth(token));
};

export const exportJournal = (token, dossierId) => {
  if (DEMO_MODE) return demo("exportJournal", dossierId);
  return axios.get(`${BASE}/factures/${dossierId}/export`, {
    ...auth(token),
    responseType: "blob",
  });
};

export const getReconciliation = (token, dossierId) => {
  if (DEMO_MODE) return demo("getReconciliation", dossierId);
  return axios.get(`${BASE}/reconciliation/${dossierId}`, auth(token));
};

export const uploadBankStatement = (token, dossierId, file) => {
  if (DEMO_MODE) return demo("uploadBankStatement", dossierId, file);
  const form = new FormData();
  form.append("file", file);
  return axios.post(`${BASE}/reconciliation/${dossierId}/upload`, form, {
    headers: { Authorization: `Bearer ${token}` },
  });
};

export async function sendChatMessage(token, payload, handlers = {}) {
  if (DEMO_MODE) return demo("sendChatMessage", payload, handlers);
  const sendPlain = async () => {
    const response = await fetch(`${BASE}/chat/answer`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) throw new Error("Chat indisponible");
    const data = await response.json();
    if (data.answer) handlers.onChunk?.(data.answer);
    handlers.onDone?.(data);
    return data;
  };

  if (isTouchAppleDevice()) {
    return sendPlain();
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 25000);

  const response = await fetch(`${BASE}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    signal: controller.signal,
  });

  if (!response.ok || !response.body) {
    window.clearTimeout(timeoutId);
    throw new Error("Chat indisponible");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const emitEvent = (rawBlock) => {
    const lines = rawBlock.split("\n").filter(Boolean);
    const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() || "message";
    const dataLine = lines.find((line) => line.startsWith("data:"))?.slice(5).trim() || "{}";
    let data = {};
    try {
      data = JSON.parse(dataLine);
    } catch {
      data = {};
    }
    if (event === "chunk" && data.text) handlers.onChunk?.(data.text);
    if (event === "done") handlers.onDone?.(data);
    if (event === "ready") handlers.onReady?.(data);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";
    blocks.forEach(emitEvent);
  }

  if (buffer.trim()) emitEvent(buffer);
  window.clearTimeout(timeoutId);
}

export async function generateMonthlyReport(token, dossierId, mois, annee, handlers = {}) {
  if (DEMO_MODE) return demo("generateMonthlyReport", dossierId, mois, annee, handlers);
  const response = await fetch(
    `${BASE}/factures/${dossierId}/rapport-mensuel?mois=${mois}&annee=${annee}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!response.ok || !response.body) throw new Error("Rapport indisponible");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const emitEvent = (rawBlock) => {
    const lines = rawBlock.split("\n").filter(Boolean);
    const event = lines.find((l) => l.startsWith("event:"))?.slice(6).trim() || "message";
    const dataLine = lines.find((l) => l.startsWith("data:"))?.slice(5).trim() || "{}";
    let data = {};
    try { data = JSON.parse(dataLine); } catch { data = {}; }
    if (event === "chunk" && data.text) handlers.onChunk?.(data.text);
    if (event === "done") handlers.onDone?.(data);
    if (event === "ready") handlers.onReady?.(data);
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";
    blocks.forEach(emitEvent);
  }
  if (buffer.trim()) emitEvent(buffer);
}

export const getTeamMessages = (token, dossierId) =>
  DEMO_MODE
    ? demo("getTeamMessages", dossierId)
    : axios.get(`${BASE}/chat/team/${dossierId}`, auth(token));

export const postTeamMessage = (token, dossierId, content) =>
  DEMO_MODE
    ? demo("postTeamMessage", dossierId, content)
    : axios.post(`${BASE}/chat/team/${dossierId}`, { content }, auth(token));

export const getPrivateChatContacts = (token, dossierId) =>
  DEMO_MODE
    ? demo("getPrivateChatContacts", dossierId)
    : axios.get(`${BASE}/chat/private/${dossierId}/contacts`, auth(token));

export const getPrivateMessages = (token, dossierId, otherUserId) =>
  DEMO_MODE
    ? demo("getPrivateMessages", dossierId, otherUserId)
    : axios.get(`${BASE}/chat/private/${dossierId}/${otherUserId}`, auth(token));

export const postPrivateMessage = (token, dossierId, otherUserId, content) =>
  DEMO_MODE
    ? demo("postPrivateMessage", dossierId, otherUserId, content)
    : axios.post(`${BASE}/chat/private/${dossierId}/${otherUserId}`, { content }, auth(token));

export const getAdminUsers = (token) => {
  if (DEMO_MODE) return demo("getAdminUsers");
  return axios.get(`${BASE}/admin/users`, auth(token));
};

export const createAdminUser = (token, payload) => {
  if (DEMO_MODE) return demo("createAdminUser", payload);
  return axios.post(`${BASE}/admin/users`, payload, auth(token));
};

export const updateAdminUser = (token, id, payload) => {
  if (DEMO_MODE) return demo("updateAdminUser", id, payload);
  return axios.patch(`${BASE}/admin/users/${id}`, payload, auth(token));
};

export const sendRelance = (token, payload) => {
  if (DEMO_MODE) return demo("sendRelance", payload);
  return axios.post(`${BASE}/relances/send`, payload, auth(token));
};

export const getRelances = (token, dossierId) => {
  if (DEMO_MODE) return demo("getRelances", dossierId);
  return axios.get(`${BASE}/relances/${dossierId}`, auth(token));
};

export const exportDgiTva = (token, dossierId, mois = 0, annee = 0) => {
  if (DEMO_MODE) return demo("exportDgiTva", dossierId, mois, annee);
  return axios.get(`${BASE}/factures/${dossierId}/export-dgi`, {
    ...auth(token),
    params: { mois, annee },
    responseType: "blob",
  });
};

export const recordCorrection = (token, payload) => {
  if (DEMO_MODE) return demo("recordCorrection", payload);
  return axios.post(`${BASE}/learning/correction`, payload, auth(token));
};

export const getCorrections = (token, dossierId) => {
  if (DEMO_MODE) return demo("getCorrections", dossierId);
  return axios.get(`${BASE}/learning/corrections/${dossierId}`, auth(token));
};

export const getRagStatus = (token) => {
  if (DEMO_MODE) return demo("getRagStatus");
  return axios.get(`${BASE}/learning/status`, auth(token));
};

export const getAuditLog = (token, limit = 200) => {
  if (DEMO_MODE) return demo("getAuditLog");
  return axios.get(`${BASE}/admin/audit`, { ...auth(token), params: { limit } });
};
