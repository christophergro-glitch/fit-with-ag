import { DEFAULT_PLAN } from "./default-plan.js";

const KEYS = {
  plan: "fit_with_ag_v1_plan",
  planVersions: "fit_with_ag_v1_plan_versions",
  history: "fit_with_ag_v1_history",
  metrics: "fit_with_ag_v1_metrics",
  settings: "fit_with_ag_v1_settings"
};

const IDB_NAME = "fit_with_ag_media_v1";
const IDB_VERSION = 1;
const PHOTO_STORE = "photos";

export const DEFAULT_SETTINGS = {
  weightStep: 1,
  geminiApiKey: "",
  geminiModel: "gemini-4-hydrogen",
  activeDay: 0
};

export function clone(val) {
  return JSON.parse(JSON.stringify(val));
}

export function uid(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return clone(fallback);
    const parsed = JSON.parse(raw);
    return parsed ?? clone(fallback);
  } catch {
    return clone(fallback);
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function loadPlan() {
  const saved = readJson(KEYS.plan, null);
  if (Array.isArray(saved) && saved.length === 3 && saved.every((d) => Array.isArray(d.exercises))) {
    return saved;
  }
  const fresh = clone(DEFAULT_PLAN);
  writeJson(KEYS.plan, fresh);
  return fresh;
}

export function savePlan(plan) {
  writeJson(KEYS.plan, plan);
}

export function loadPlanVersions() {
  const list = readJson(KEYS.planVersions, []);
  return Array.isArray(list) ? list : [];
}

export function pushPlanVersion(plan, reason = "Snapshot") {
  const versions = loadPlanVersions();
  versions.unshift({
    id: uid("ver"),
    timestamp: new Date().toISOString(),
    reason,
    plan: clone(plan)
  });
  writeJson(KEYS.planVersions, versions.slice(0, 15));
}

export function loadHistory() {
  const list = readJson(KEYS.history, []);
  return Array.isArray(list) ? list : [];
}

export function saveHistory(history) {
  writeJson(KEYS.history, history);
}

export function addHistorySession(session) {
  const history = loadHistory();
  history.unshift(session);
  saveHistory(history);
  return history;
}

export function deleteHistorySession(id) {
  const next = loadHistory().filter((s) => s.id !== id);
  saveHistory(next);
  return next;
}

export function loadMetrics() {
  const list = readJson(KEYS.metrics, []);
  return Array.isArray(list) ? list : [];
}

export function saveMetrics(metrics) {
  const sorted = [...metrics].sort((a, b) => (b.dateIso || "").localeCompare(a.dateIso || ""));
  writeJson(KEYS.metrics, sorted);
  return sorted;
}

export function addMetricEntry(entry) {
  const list = loadMetrics();
  list.push(entry);
  return saveMetrics(list);
}

export function deleteMetricEntry(id) {
  const next = loadMetrics().filter((m) => m.id !== id);
  return saveMetrics(next);
}

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson(KEYS.settings, {}) };
}

export function saveSettings(partial) {
  const merged = { ...loadSettings(), ...partial };
  writeJson(KEYS.settings, merged);
  return merged;
}

// ---------- IndexedDB for Progress Photos ----------

function openMediaDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is not supported in this browser."));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTO_STORE)) {
        const store = db.createObjectStore(PHOTO_STORE, { keyPath: "id" });
        store.createIndex("dateIso", "dateIso", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB."));
  });
}

export async function getAllPhotos() {
  try {
    const db = await openMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PHOTO_STORE, "readonly");
      const store = tx.objectStore(PHOTO_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? req.result : [];
        rows.sort((a, b) => (b.dateIso || "").localeCompare(a.dateIso || ""));
        resolve(rows);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function savePhotoRecord(record) {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deletePhotoRecord(id) {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllPhotos() {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PHOTO_STORE, "readwrite");
    tx.objectStore(PHOTO_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not decode image file."));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function resizeToJpegDataUrl(img, maxDim, quality) {
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

export async function compressImageFile(file, maxDim = 1024, quality = 0.82) {
  const img = await loadImageFromFile(file);
  return {
    dataUrl: resizeToJpegDataUrl(img, maxDim, quality),
    thumbDataUrl: resizeToJpegDataUrl(img, 320, 0.72)
  };
}

// ---------- Full Backup Export / Import ----------

export async function exportAllData(includePhotos = true) {
  const settings = loadSettings();
  const safeSettings = { ...settings, geminiApiKey: "" };
  const payload = {
    app: "FIT WITH AG",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    plan: loadPlan(),
    planVersions: loadPlanVersions(),
    history: loadHistory(),
    metrics: loadMetrics(),
    settings: safeSettings
  };
  if (includePhotos) {
    payload.photos = await getAllPhotos();
  }
  return payload;
}

export async function importAllData(raw) {
  const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!obj || typeof obj !== "object" || obj.app !== "FIT WITH AG") {
    throw new Error("Invalid backup file (expected FIT WITH AG export).");
  }
  if (!Array.isArray(obj.plan) || obj.plan.length !== 3) {
    throw new Error("Backup is missing a valid 3-day workout plan.");
  }
  for (const day of obj.plan) {
    if (!day || !Array.isArray(day.exercises)) {
      throw new Error("Backup day format is invalid.");
    }
  }

  pushPlanVersion(loadPlan(), "Before JSON Backup Restore");
  savePlan(obj.plan);
  if (Array.isArray(obj.history)) saveHistory(obj.history);
  if (Array.isArray(obj.metrics)) saveMetrics(obj.metrics);
  if (Array.isArray(obj.planVersions)) writeJson(KEYS.planVersions, obj.planVersions.slice(0, 15));
  if (obj.settings && typeof obj.settings === "object") {
    const current = loadSettings();
    saveSettings({
      ...current,
      weightStep: Number(obj.settings.weightStep) > 0 ? Number(obj.settings.weightStep) : current.weightStep,
      geminiModel: obj.settings.geminiModel || current.geminiModel,
      activeDay: Number.isInteger(obj.settings.activeDay) ? obj.settings.activeDay : 0
    });
  }
  if (Array.isArray(obj.photos)) {
    await clearAllPhotos();
    for (const p of obj.photos) {
      if (p && p.id && p.dataUrl) {
        await savePhotoRecord(p);
      }
    }
  }
  return {
    historyCount: Array.isArray(obj.history) ? obj.history.length : 0,
    metricsCount: Array.isArray(obj.metrics) ? obj.metrics.length : 0,
    photosCount: Array.isArray(obj.photos) ? obj.photos.length : 0
  };
}
