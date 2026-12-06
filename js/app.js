import { DEFAULT_PLAN, VEVOR_KB_PRESETS } from "./default-plan.js";
import {
  clone,
  uid,
  loadPlan,
  savePlan,
  loadPlanVersions,
  pushPlanVersion,
  loadHistory,
  addHistorySession,
  deleteHistorySession,
  loadMetrics,
  addMetricEntry,
  deleteMetricEntry,
  loadSettings,
  saveSettings,
  getAllPhotos,
  savePhotoRecord,
  deletePhotoRecord,
  compressImageFile,
  exportAllData,
  importAllData
} from "./db.js";
import {
  startTimer,
  addTimerSeconds,
  stopTimer,
  getTimerState,
  toggleWakeLock,
  markWorkoutStarted,
  resetWorkoutStarted,
  getElapsedWorkoutMinutes
} from "./timer.js";
import {
  analyzeWithGeminiApi,
  buildOfflineCheckInPrompt,
  validatePlanPatch,
  applyPlanPatch
} from "./ai-coach.js";

const state = {
  view: "workout", // workout | history | metrics | photos
  currentDay: 0,
  plan: loadPlan(),
  history: loadHistory(),
  metrics: loadMetrics(),
  settings: loadSettings(),
  photos: [],
  openPresetFor: null, // "exIdx_setIdx"
  historyFilter: "all", // all | 0 | 1 | 2
  historyExerciseId: "d1_a1",
  expandedSessions: new Set(),
  photoPoseFilter: "all",
  compareIds: [],
  selectedAiPhotoIds: [],
  aiNote: "",
  aiLoading: false,
  pendingPatch: null,
  selectedPatchIndices: new Set(),
  showOfflineImport: false,
  offlinePatchInput: "",
  offlinePromptText: ""
};

state.currentDay = Number.isInteger(state.settings.activeDay) && state.settings.activeDay >= 0 && state.settings.activeDay < 3
  ? state.settings.activeDay
  : 0;

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatDateShort(iso) {
  if (!iso) return "";
  return iso.slice(0, 10);
}

let toastTimeout = null;
function showToast(message, isError = false) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = message;
  el.classList.toggle("error", isError);
  el.classList.remove("hidden");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    el.classList.add("hidden");
  }, 4000);
}

function syncTimerVisibility() {
  const bar = document.getElementById("timerBar");
  if (!bar) return;
  const { running } = getTimerState();
  const visible = state.view === "workout" || running;
  bar.classList.toggle("hidden", !visible);
}

function updateNavTabs() {
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === state.view);
  });
}

function getLastExerciseSummary(exId) {
  for (const sess of state.history) {
    const found = (sess.exercises || []).find((e) => e.id === exId);
    if (found && Array.isArray(found.sets) && found.sets.length) {
      const doneSets = found.sets.filter((s) => s.done);
      const useSets = doneSets.length ? doneSets : found.sets;
      const topWeight = Math.max(...useSets.map((s) => Number(s.weight) || 0));
      const repsStr = useSets.map((s) => s.reps).join("/");
      return `${topWeight} kg × ${repsStr}`;
    }
  }
  return null;
}

function renderSvgLineChart(points, unit, strokeColor = "#10b981") {
  if (!points || points.length === 0) {
    return `<div class="empty-state">Log at least 2 entries to see a trend chart.</div>`;
  }
  if (points.length === 1) {
    return `<div class="chart-wrap"><div class="chart-header"><span>Latest: <strong>${escapeHtml(points[0].val)} ${escapeHtml(unit)}</strong></span><span>${escapeHtml(points[0].label)}</span></div><div class="hint-text">Add one more entry to draw the trend line.</div></div>`;
  }

  const w = 320;
  const h = 110;
  const padX = 16;
  const padY = 16;
  const vals = points.map((p) => p.val);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = maxV - minV || 1;

  const coords = points.map((p, idx) => {
    const x = padX + (idx / (points.length - 1)) * (w - padX * 2);
    const y = h - padY - ((p.val - minV) / span) * (h - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const delta = Number((last.val - first.val).toFixed(1));
  const deltaLabel = delta > 0 ? `+${delta}` : `${delta}`;

  return `
    <div class="chart-wrap">
      <div class="chart-header">
        <span>Range: ${escapeHtml(minV)}–${escapeHtml(maxV)} ${escapeHtml(unit)}</span>
        <span>Change: <strong>${escapeHtml(deltaLabel)} ${escapeHtml(unit)}</strong></span>
      </div>
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <line x1="${padX}" y1="${h - padY}" x2="${w - padX}" y2="${h - padY}" stroke="#2b313c" stroke-width="1"/>
        <polyline fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linecap="square" stroke-linejoin="miter" points="${polyline}"/>
        ${coords.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="3.8" fill="${strokeColor}" stroke="#090a0c" stroke-width="1.5"/>`).join("")}
      </svg>
      <div class="chart-header" style="margin-top:4px; margin-bottom:0;">
        <span>${escapeHtml(first.label)}</span>
        <span>${escapeHtml(last.label)}</span>
      </div>
    </div>
  `;
}

// ---------- VIEW 1: WORKOUT ----------

function renderWorkoutView() {
  const day = state.plan[state.currentDay];
  let totalSets = 0;
  let doneSets = 0;
  day.exercises.forEach((ex) => {
    ex.sets.forEach((s) => {
      totalSets++;
      if (s.done) doneSets++;
    });
  });

  const elapsedMin = getElapsedWorkoutMinutes();
  const step = Number(state.settings.weightStep) || 1;
  const pct = totalSets ? Math.round((doneSets / totalSets) * 100) : 0;

  let html = `
    <div class="tabs">
      ${state.plan.map((d, idx) => `
        <button class="tab ${idx === state.currentDay ? "active" : ""}" data-action="select-day" data-day="${idx}" type="button">
          ${escapeHtml(d.shortTab || `DAY ${idx + 1}`)}
          <span>${escapeHtml(d.shortSub || "")}</span>
        </button>
      `).join("")}
    </div>

    <div class="day-banner">
      <div class="day-banner-top">
        <div class="day-banner-info">
          <h2>${escapeHtml(day.title)}</h2>
          <p>${escapeHtml(day.subtitle)}</p>
        </div>
        <div class="day-banner-right">
          <div class="progress-pill">${doneSets} / ${totalSets} SETS</div>
          <div style="display:flex; gap:6px; align-items:center;">
            ${elapsedMin ? `<span class="badge">${elapsedMin} MIN</span>` : ""}
            <button class="btn-small" data-action="reset-day" type="button">RESET DAY</button>
          </div>
        </div>
      </div>
      <div class="iron-progress-wrap">
        <div class="iron-progress-track">
          <div class="iron-progress-fill" style="width:${pct}%"></div>
        </div>
        <div class="iron-progress-pct">${pct}%</div>
      </div>
    </div>
  `;

  day.exercises.forEach((ex, exIdx) => {
    const blockLetter = (ex.block || "A").charAt(0);
    const safetyBadge =
      ex.safety === "vertical"
        ? `<span class="badge safe-vertical">TOWER VERTICAL</span>`
        : `<span class="badge safe-floor">FLOOR IRON</span>`;
    const lastSummary = getLastExerciseSummary(ex.id);

    html += `
      <div class="exercise-card card-block-${escapeHtml(blockLetter)}">
        <div class="ex-header">
          <div>
            <div class="ex-block-row">
              <span class="ex-block block-${escapeHtml(blockLetter)}">${escapeHtml(ex.block)} • REST ${ex.rest}S</span>
              ${lastSummary ? `<span class="last-pill">LAST: ${escapeHtml(lastSummary)}</span>` : ""}
            </div>
            <div class="ex-title">${escapeHtml(ex.name)}</div>
          </div>
        </div>
        <div class="badges">
          <span class="badge">TARGET: ${escapeHtml(ex.target)}</span>
          <span class="badge equip">LOAD: ${escapeHtml(ex.equip)}</span>
          ${safetyBadge}
        </div>
        <div class="ex-note">${escapeHtml(ex.note)}</div>
    `;

    ex.sets.forEach((set, setIdx) => {
      const presetKey = `${exIdx}_${setIdx}`;
      const isPresetOpen = state.openPresetFor === presetKey;
      html += `
        <div class="set-row ${set.done ? "done" : ""}">
          <div class="set-num">#${setIdx + 1}</div>
          <div class="stepper">
            <button class="step-btn" data-action="step-val" data-ex="${exIdx}" data-set="${setIdx}" data-field="weight" data-delta="${-step}" type="button">-</button>
            <button class="stepper-val-btn clickable" data-action="toggle-preset" data-ex="${exIdx}" data-set="${setIdx}" type="button" title="Tap for VEVOR KB & Vest weight presets">
              +${escapeHtml(set.weight)} kg<small>Load ▾</small>
            </button>
            <button class="step-btn" data-action="step-val" data-ex="${exIdx}" data-set="${setIdx}" data-field="weight" data-delta="${step}" type="button">+</button>
          </div>
          <div class="stepper">
            <button class="step-btn" data-action="step-val" data-ex="${exIdx}" data-set="${setIdx}" data-field="reps" data-delta="-1" type="button">-</button>
            <div class="stepper-val-btn">
              ${escapeHtml(set.reps)}<small>Reps</small>
            </div>
            <button class="step-btn" data-action="step-val" data-ex="${exIdx}" data-set="${setIdx}" data-field="reps" data-delta="1" type="button">+</button>
          </div>
          <button class="check-btn ${set.done ? "completed" : ""}" data-action="toggle-set" data-ex="${exIdx}" data-set="${setIdx}" type="button">
            ✓
          </button>
        </div>
      `;

      if (isPresetOpen) {
        html += `
          <div class="preset-tray">
            <div class="preset-tray-label">
              <span>Quick Load (BW, VEVOR 2–20 kg, Sand 10 kg, Vest 14 kg)</span>
              <button class="btn-tiny" data-action="close-preset" type="button">✕</button>
            </div>
            <div class="preset-pills">
              ${VEVOR_KB_PRESETS.map((w) => `
                <button class="preset-pill ${Number(set.weight) === w ? "active" : ""}" data-action="set-preset-weight" data-ex="${exIdx}" data-set="${setIdx}" data-weight="${w}" type="button">
                  ${w === 0 ? "0 kg (BW)" : `${w} kg`}
                </button>
              `).join("")}
            </div>
          </div>
        `;
      }
    });

    html += `
        <div class="ex-set-actions">
          <button class="btn-tiny" data-action="remove-set" data-ex="${exIdx}" type="button">− Set</button>
          <button class="btn-tiny" data-action="add-set" data-ex="${exIdx}" type="button">+ Set</button>
        </div>
      </div>
    `;
  });

  html += `
    <div class="footer-actions">
      <button class="btn-primary" data-action="complete-workout" type="button">COMPLETE &amp; LOG WORKOUT</button>
    </div>
  `;

  return html;
}

// ---------- VIEW 2: HISTORY ----------

function renderHistoryView() {
  const totalSessions = state.history.length;
  const totalVolume = state.history.reduce((acc, s) => acc + (Number(s.totalVolumeKg) || 0), 0);
  const weekCutoff = Date.now() - 7 * 86400000;
  const thisWeekCount = state.history.filter((s) => new Date(s.dateIso).getTime() >= weekCutoff).length;

  const allExercises = [];
  state.plan.forEach((day, dayIdx) => {
    day.exercises.forEach((ex) => {
      allExercises.push({ id: ex.id, label: `D${dayIdx + 1} ${ex.block}: ${ex.name}` });
    });
  });

  if (!allExercises.some((e) => e.id === state.historyExerciseId) && allExercises.length) {
    state.historyExerciseId = allExercises[0].id;
  }

  const progPoints = [...state.history]
    .reverse()
    .map((s) => {
      const ex = (s.exercises || []).find((e) => e.id === state.historyExerciseId);
      if (!ex || !ex.sets?.length) return null;
      const done = ex.sets.filter((st) => st.done);
      const use = done.length ? done : ex.sets;
      const topW = Math.max(...use.map((st) => Number(st.weight) || 0));
      return { label: formatDateShort(s.dateIso), val: topW };
    })
    .filter(Boolean);

  const filtered = state.history.filter((s) =>
    state.historyFilter === "all" ? true : String(s.dayIndex) === state.historyFilter
  );

  return `
    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-val">${totalSessions}</div>
        <div class="kpi-lbl">Workouts Logged</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-val">${thisWeekCount}</div>
        <div class="kpi-lbl">Last 7 Days</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-val">${Math.round(totalVolume).toLocaleString()} kg</div>
        <div class="kpi-lbl">Total Added Load</div>
      </div>
    </div>

    <div class="panel-card">
      <div class="section-title">EXERCISE TOP-LOAD PROGRESSION</div>
      <select class="input" id="historyExSelect">
        ${allExercises.map((e) => `
          <option value="${escapeHtml(e.id)}" ${e.id === state.historyExerciseId ? "selected" : ""}>${escapeHtml(e.label)}</option>
        `).join("")}
      </select>
      ${renderSvgLineChart(progPoints, "kg", "#ff5500")}
    </div>

    <div class="section-title">WORKOUT SESSIONS</div>
    <div class="filter-pills">
      ${[
        { key: "all", label: "All Days" },
        { key: "0", label: "Day 1" },
        { key: "1", label: "Day 2" },
        { key: "2", label: "Day 3" }
      ].map((f) => `
        <button class="filter-pill ${state.historyFilter === f.key ? "active" : ""}" data-action="history-filter" data-filter="${f.key}" type="button">${f.label}</button>
      `).join("")}
    </div>

    ${filtered.length === 0 ? `<div class="empty-state">No logged workouts yet. Finish a workout on the Workout tab to track progress!</div>` : ""}

    ${filtered.map((s) => {
      const expanded = state.expandedSessions.has(s.id);
      return `
        <div class="list-card">
          <div class="list-card-top">
            <div>
              <div class="list-card-title">${escapeHtml(s.dayTitle)}</div>
              <div class="list-card-sub">
                ${escapeHtml(formatDateShort(s.dateIso))} • ${s.completedSets}/${s.totalSets} sets • ${Math.round(s.totalVolumeKg || 0)} kg vol${s.durationMin ? ` • ${s.durationMin} min` : ""}
              </div>
            </div>
            <div style="display:flex; gap:6px;">
              <button class="btn-small" data-action="toggle-session" data-id="${escapeHtml(s.id)}" type="button">${expanded ? "Hide" : "Details"}</button>
              <button class="btn-small danger" data-action="delete-session" data-id="${escapeHtml(s.id)}" type="button">✕</button>
            </div>
          </div>
          ${expanded ? `
            <div class="session-details">
              ${(s.exercises || []).map((ex) => {
                const setsSummary = (ex.sets || [])
                  .map((st) => `${st.weight}kg×${st.reps}${st.done ? "✓" : ""}`)
                  .join(", ");
                return `
                  <div class="session-ex-row">
                    <span><strong>${escapeHtml(ex.block)}</strong> ${escapeHtml(ex.name)}</span>
                    <span style="text-align:right; color:#93c5fd;">${escapeHtml(setsSummary)}</span>
                  </div>
                `;
              }).join("")}
            </div>
          ` : ""}
        </div>
      `;
    }).join("")}
  `;
}

// ---------- VIEW 3: METRICS ----------

function renderMetricsView() {
  const latest = state.metrics[0] || null;
  const chrono = [...state.metrics].reverse();
  const weightPoints = chrono.filter((m) => m.weightKg > 0).map((m) => ({ label: formatDateShort(m.dateIso), val: Number(m.weightKg) }));
  const armPoints = chrono.filter((m) => m.armCm > 0).map((m) => ({ label: formatDateShort(m.dateIso), val: Number(m.armCm) }));

  return `
    <div class="panel-card">
      <div class="section-title">
        <span>LOG BODY METRICS</span>
        ${state.metrics.length === 0 ? `<button class="btn-small" data-action="load-baseline-metrics" type="button">LOAD BASELINE (78 KG / 37 CM)</button>` : ""}
      </div>
      <form id="metricsForm">
        <div class="form-grid">
          <div class="form-field">
            <label for="metricDate">Date</label>
            <input id="metricDate" class="input" type="date" value="${todayIso()}" required>
          </div>
          <div class="form-field">
            <label for="metricWeight">Bodyweight (kg)</label>
            <input id="metricWeight" class="input" type="number" step="0.1" min="30" max="250" placeholder="${latest?.weightKg ?? "78.0"}">
          </div>
          <div class="form-field">
            <label for="metricArm">Upper Arm (cm)</label>
            <input id="metricArm" class="input" type="number" step="0.1" min="15" max="80" placeholder="${latest?.armCm ?? "37.0"}">
          </div>
          <div class="form-field">
            <label for="metricWaist">Waist (cm)</label>
            <input id="metricWaist" class="input" type="number" step="0.1" min="40" max="200" placeholder="${latest?.waistCm ?? "80.0"}">
          </div>
          <div class="form-field full">
            <label for="metricNotes">Notes (optional)</label>
            <input id="metricNotes" class="input" type="text" placeholder="Morning fasted, pump, hydration, etc.">
          </div>
        </div>
        <button class="btn-primary" type="submit">Save Measurement</button>
      </form>
    </div>

    <div class="panel-card">
      <div class="section-title">BODYWEIGHT TREND (KG)</div>
      ${renderSvgLineChart(weightPoints, "kg", "#ff5500")}
    </div>

    <div class="panel-card">
      <div class="section-title">UPPER ARM CIRCUMFERENCE (CM)</div>
      ${renderSvgLineChart(armPoints, "cm", "#b8ff00")}
    </div>

    <div class="section-title">SAVED ENTRIES</div>
    ${state.metrics.length === 0 ? `<div class="empty-state">No measurements logged yet.</div>` : ""}
    ${state.metrics.map((m) => `
      <div class="list-card">
        <div class="list-card-top">
          <div>
            <div class="list-card-title">${escapeHtml(formatDateShort(m.dateIso))}</div>
            <div class="list-card-sub">
              ${m.weightKg ? `Weight: <strong>${escapeHtml(m.weightKg)} kg</strong>` : ""}
              ${m.armCm ? ` • Arm: <strong>${escapeHtml(m.armCm)} cm</strong>` : ""}
              ${m.waistCm ? ` • Waist: <strong>${escapeHtml(m.waistCm)} cm</strong>` : ""}
            </div>
            ${m.notes ? `<div class="list-card-sub" style="margin-top:4px;">${escapeHtml(m.notes)}</div>` : ""}
          </div>
          <button class="btn-small danger" data-action="delete-metric" data-id="${escapeHtml(m.id)}" type="button">✕</button>
        </div>
      </div>
    `).join("")}
  `;
}

// ---------- VIEW 4: PHOTOS & AI COACH ----------

function renderPhotosView() {
  const latestMetric = state.metrics[0] || {};
  const filteredPhotos = state.photos.filter((p) =>
    state.photoPoseFilter === "all" ? true : p.pose === state.photoPoseFilter
  );

  const comparePhotos = state.compareIds
    .map((id) => state.photos.find((p) => p.id === id))
    .filter(Boolean);

  const selectedAiPhotos = state.selectedAiPhotoIds
    .map((id) => state.photos.find((p) => p.id === id))
    .filter(Boolean);

  const versions = loadPlanVersions();

  return `
    <div class="panel-card">
      <div class="section-title">ADD PROGRESS PHOTO (ON-DEVICE)</div>
      <div class="form-grid">
        <div class="form-field">
          <label for="photoPose">Pose</label>
          <select id="photoPose" class="input">
            <option value="front">Front Relaxed / Flex</option>
            <option value="side">Side Profile</option>
            <option value="back">Back / V-Taper</option>
            <option value="abs">Abs / Sixpack Check</option>
          </select>
        </div>
        <div class="form-field">
          <label for="photoWeight">Weight (kg)</label>
          <input id="photoWeight" class="input" type="number" step="0.1" value="${escapeHtml(latestMetric.weightKg ?? "")}" placeholder="78.0">
        </div>
        <div class="form-field">
          <label for="photoArm">Arm (cm)</label>
          <input id="photoArm" class="input" type="number" step="0.1" value="${escapeHtml(latestMetric.armCm ?? "")}" placeholder="37.0">
        </div>
        <div class="form-field">
          <label for="photoNote">Note (lighting, fasted, pump)</label>
          <input id="photoNote" class="input" type="text" placeholder="Morning fasted">
        </div>
      </div>
      <div class="photo-upload-row">
        <label class="btn-blue" style="text-align:center; cursor:pointer;">
          TAKE PHOTO
          <input id="cameraPhotoInput" type="file" accept="image/*" capture="environment" style="display:none;">
        </label>
        <label class="btn-secondary" style="text-align:center; cursor:pointer;">
          CHOOSE GALLERY
          <input id="galleryPhotoInput" type="file" accept="image/*" style="display:none;">
        </label>
      </div>
      <p class="hint-text" style="margin-top:8px;">
        Photos are compressed locally in IndexedDB and never leave your phone unless you tap <strong>Analyze with Gemini AI</strong>.
      </p>
    </div>

    ${comparePhotos.length === 2 ? `
      <div class="panel-card">
        <div class="section-title">
          <span>SIDE-BY-SIDE COMPARISON</span>
          <button class="btn-small" data-action="clear-compare" type="button">CLEAR</button>
        </div>
        <div class="compare-grid">
          ${comparePhotos.map((p, i) => `
            <div class="compare-col">
              <img src="${p.dataUrl}" alt="Compare photo ${i + 1}">
              <p><strong>${escapeHtml(formatDateShort(p.dateIso))}</strong> (${escapeHtml(p.pose)})<br>${p.weightKg ? `${escapeHtml(p.weightKg)} kg` : ""} ${p.armCm ? `• ${escapeHtml(p.armCm)} cm` : ""}</p>
            </div>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="panel-card">
      <div class="section-title">
        <span>AI PHYSIQUE CHECK-IN &amp; PLAN ADJUSTER</span>
        <span class="badge">${selectedAiPhotos.length}/2 SELECTED</span>
      </div>
      <p class="hint-text" style="margin-bottom:8px;">
        Tap <strong>+ AI</strong> on 1–2 photos below, optionally add your focus note, and either analyze in-app via Gemini API ($0 free Google AI Studio key) or copy the Offline Check-In Prompt.
      </p>
      <div class="form-field" style="margin-bottom:8px;">
        <label for="aiGoalNoteInput">What do you want the coach to focus on?</label>
        <input id="aiGoalNoteInput" class="input" type="text" value="${escapeHtml(state.aiNote)}" placeholder="e.g. Bring up rear delts & upper chest, keep workouts <= 50 min">
      </div>
      <div style="display:grid; grid-template-columns:1fr; gap:8px;">
        <button class="btn-primary" data-action="run-gemini-ai" type="button" ${state.aiLoading ? "disabled" : ""}>
          ${state.aiLoading ? "ANALYZING PHOTOS WITH GEMINI..." : "ANALYZE SELECTED PHOTOS WITH GEMINI AI"}
        </button>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
          <button class="btn-secondary" data-action="copy-offline-prompt" type="button">COPY OFFLINE PROMPT</button>
          <button class="btn-secondary" data-action="toggle-offline-import" type="button">IMPORT PATCH JSON</button>
        </div>
      </div>

      ${state.offlinePromptText ? `
        <div style="margin-top:10px;">
          <div class="hint-text" style="margin-bottom:4px;">Offline Check-In Prompt (if clipboard failed, copy from below):</div>
          <textarea class="input" readonly>${escapeHtml(state.offlinePromptText)}</textarea>
        </div>
      ` : ""}

      ${state.showOfflineImport ? `
        <div style="margin-top:10px;">
          <label class="hint-text" for="offlinePatchTextarea">Paste Plan Patch JSON returned by Gemini or Antigravity:</label>
          <textarea id="offlinePatchTextarea" class="input" placeholder='{"assessment": ..., "proposedChanges": [...]}'>${escapeHtml(state.offlinePatchInput)}</textarea>
          <button class="btn-blue" style="margin-top:6px;" data-action="preview-offline-patch" type="button">Preview Plan Patch</button>
        </div>
      ` : ""}

      ${state.pendingPatch ? renderPendingPatchReview(state.pendingPatch) : ""}
    </div>

    <div class="section-title">
      <span>PHOTO GALLERY (${state.photos.length})</span>
      ${state.compareIds.length === 1 ? `<span class="badge equip">PICK 1 MORE TO COMPARE</span>` : ""}
    </div>
    <div class="filter-pills">
      ${["all", "front", "side", "back", "abs"].map((pose) => `
        <button class="filter-pill ${state.photoPoseFilter === pose ? "active" : ""}" data-action="photo-filter" data-pose="${pose}" type="button">
          ${pose === "all" ? "All Poses" : pose.toUpperCase()}
        </button>
      `).join("")}
    </div>

    ${filteredPhotos.length === 0 ? `<div class="empty-state">No progress photos yet. Take or choose your first check-in photo above!</div>` : `
      <div class="photo-grid">
        ${filteredPhotos.map((p) => {
          const isAiSel = state.selectedAiPhotoIds.includes(p.id);
          const isCmpSel = state.compareIds.includes(p.id);
          return `
            <div class="photo-tile ${isAiSel ? "selected" : ""}">
              <img src="${p.thumbDataUrl || p.dataUrl}" alt="${escapeHtml(p.pose)} check-in" data-action="toggle-ai-photo" data-id="${escapeHtml(p.id)}">
              <div class="photo-meta">
                <strong>${escapeHtml(formatDateShort(p.dateIso))} • ${escapeHtml(p.pose.toUpperCase())}</strong>
                <div>${p.weightKg ? `${escapeHtml(p.weightKg)} kg` : "—"} ${p.armCm ? `• ${escapeHtml(p.armCm)} cm` : ""}</div>
                ${p.note ? `<div>${escapeHtml(p.note)}</div>` : ""}
                <div class="photo-actions">
                  <button class="btn-tiny ${isAiSel ? "active" : ""}" style="${isAiSel ? "border-color:#b8ff00;color:#b8ff00;" : ""}" data-action="toggle-ai-photo" data-id="${escapeHtml(p.id)}" type="button">${isAiSel ? "✓ AI" : "+ AI"}</button>
                  <button class="btn-tiny" style="${isCmpSel ? "border-color:#ff5500;color:#ff5500;" : ""}" data-action="toggle-compare-photo" data-id="${escapeHtml(p.id)}" type="button">${isCmpSel ? "✓ Cmp" : "Cmp"}</button>
                  <button class="btn-tiny" style="color:#fca5a5;" data-action="delete-photo" data-id="${escapeHtml(p.id)}" type="button">✕</button>
                </div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `}

    ${versions.length ? `
      <div class="panel-card" style="margin-top:14px;">
        <div class="section-title">PLAN VERSION ROLLBACKS</div>
        ${versions.slice(0, 5).map((v) => `
          <div class="session-ex-row" style="align-items:center;">
            <div>
              <strong>${escapeHtml(v.reason)}</strong>
              <div class="hint-text">${escapeHtml(v.timestamp.slice(0, 16).replace("T", " "))}</div>
            </div>
            <button class="btn-small" data-action="rollback-plan" data-id="${escapeHtml(v.id)}" type="button">Restore</button>
          </div>
        `).join("")}
      </div>
    ` : ""}
  `;
}

function renderPendingPatchReview(patch) {
  const a = patch.assessment;
  return `
    <div style="margin-top:12px; padding-top:12px; border-top:1px solid var(--card-border);">
      <div class="section-title">COACH ASSESSMENT &amp; PROPOSED CHANGES</div>
      <div class="ex-note" style="margin-bottom:8px;">
        <strong>Summary:</strong> ${escapeHtml(a.summary)}<br>
        ${a.strengths?.length ? `<strong>Strengths:</strong> ${escapeHtml(a.strengths.join(", "))}<br>` : ""}
        ${a.focusAreas?.length ? `<strong>Focus Areas:</strong> ${escapeHtml(a.focusAreas.join(", "))}<br>` : ""}
        ${a.safetyNotes ? `<strong>Safety:</strong> ${escapeHtml(a.safetyNotes)}` : ""}
      </div>

      ${patch.proposedChanges.length === 0 ? `<div class="empty-state">No exercise changes needed right now — keep progressing your current plan!</div>` : `
        ${patch.proposedChanges.map((ch, idx) => {
          const checked = state.selectedPatchIndices.has(idx);
          const setsPreview = ch.newExercise?.sets
            ? ch.newExercise.sets.map((s) => `${s.weight}kg×${s.reps}`).join(", ")
            : "";
          return `
            <div class="ai-change-card">
              <label class="ai-change-header">
                <input type="checkbox" data-action="toggle-patch-idx" data-idx="${idx}" ${checked ? "checked" : ""}>
                <span>Day ${ch.dayIndex + 1} (${escapeHtml(ch.block)}): ${escapeHtml(ch.existingName)} → ${escapeHtml(ch.newExercise?.name || ch.action)}</span>
              </label>
              <div class="ai-change-body">
                <div><strong>Action:</strong> ${escapeHtml(ch.action)} • <strong>Reason:</strong> ${escapeHtml(ch.reason)}</div>
                ${ch.newExercise ? `<div style="margin-top:3px; color:#93c5fd;"><strong>New:</strong> ${escapeHtml(ch.newExercise.equip)} | ${escapeHtml(setsPreview)}</div>` : ""}
              </div>
            </div>
          `;
        }).join("")}
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:10px;">
          <button class="btn-secondary" data-action="discard-patch" type="button">Discard</button>
          <button class="btn-primary" data-action="apply-patch" type="button">Apply Selected Changes</button>
        </div>
      `}
    </div>
  `;
}

// ---------- MASTER RENDER ----------

function render() {
  updateNavTabs();
  syncTimerVisibility();
  const container = document.getElementById("app-content");
  if (!container) return;

  if (state.view === "workout") {
    container.innerHTML = renderWorkoutView();
  } else if (state.view === "history") {
    container.innerHTML = renderHistoryView();
  } else if (state.view === "metrics") {
    container.innerHTML = renderMetricsView();
  } else if (state.view === "photos") {
    container.innerHTML = renderPhotosView();
  }
}

// ---------- EVENT HANDLERS ----------

async function handlePhotoUpload(file) {
  if (!file) return;
  try {
    const pose = document.getElementById("photoPose")?.value || "front";
    const weightVal = parseFloat(document.getElementById("photoWeight")?.value || "");
    const armVal = parseFloat(document.getElementById("photoArm")?.value || "");
    const note = (document.getElementById("photoNote")?.value || "").trim();

    showToast("Compressing and saving photo...");
    const { dataUrl, thumbDataUrl } = await compressImageFile(file);
    const rec = {
      id: uid("photo"),
      dateIso: new Date().toISOString(),
      pose,
      weightKg: Number.isFinite(weightVal) ? weightVal : null,
      armCm: Number.isFinite(armVal) ? armVal : null,
      note,
      dataUrl,
      thumbDataUrl
    };
    await savePhotoRecord(rec);
    state.photos = await getAllPhotos();
    if (state.selectedAiPhotoIds.length < 2) {
      state.selectedAiPhotoIds.push(rec.id);
    }
    showToast("Progress photo saved on device.");
    render();
  } catch (err) {
    showToast(err.message || "Could not process photo.", true);
  }
}

document.addEventListener("click", async (e) => {
  const navBtn = e.target.closest(".nav-tab");
  if (navBtn) {
    state.view = navBtn.dataset.view;
    state.openPresetFor = null;
    render();
    return;
  }

  const target = e.target.closest("[data-action]");
  if (!target) return;

  const action = target.dataset.action;

  if (action === "select-day") {
    state.currentDay = Number(target.dataset.day);
    state.openPresetFor = null;
    state.settings = saveSettings({ activeDay: state.currentDay });
    render();
    return;
  }

  if (action === "step-val") {
    const exIdx = Number(target.dataset.ex);
    const setIdx = Number(target.dataset.set);
    const field = target.dataset.field;
    const delta = Number(target.dataset.delta);
    const set = state.plan[state.currentDay].exercises[exIdx].sets[setIdx];
    const nextVal = Math.max(0, Number((Number(set[field]) + delta).toFixed(1)));
    set[field] = field === "reps" ? Math.round(nextVal) : nextVal;
    markWorkoutStarted();
    savePlan(state.plan);
    render();
    return;
  }

  if (action === "toggle-preset") {
    const key = `${target.dataset.ex}_${target.dataset.set}`;
    state.openPresetFor = state.openPresetFor === key ? null : key;
    render();
    return;
  }

  if (action === "close-preset") {
    state.openPresetFor = null;
    render();
    return;
  }

  if (action === "set-preset-weight") {
    const exIdx = Number(target.dataset.ex);
    const setIdx = Number(target.dataset.set);
    const weight = Number(target.dataset.weight);
    state.plan[state.currentDay].exercises[exIdx].sets[setIdx].weight = weight;
    state.openPresetFor = null;
    markWorkoutStarted();
    savePlan(state.plan);
    render();
    return;
  }

  if (action === "toggle-set") {
    const exIdx = Number(target.dataset.ex);
    const setIdx = Number(target.dataset.set);
    const ex = state.plan[state.currentDay].exercises[exIdx];
    const set = ex.sets[setIdx];
    set.done = !set.done;
    markWorkoutStarted();
    savePlan(state.plan);
    render();
    if (set.done) {
      startTimer(ex.rest, ex.nextHint);
      syncTimerVisibility();
    }
    return;
  }

  if (action === "add-set") {
    const exIdx = Number(target.dataset.ex);
    const sets = state.plan[state.currentDay].exercises[exIdx].sets;
    const last = sets[sets.length - 1] || { weight: 0, reps: 10 };
    sets.push({ weight: last.weight, reps: last.reps, done: false });
    savePlan(state.plan);
    render();
    return;
  }

  if (action === "remove-set") {
    const exIdx = Number(target.dataset.ex);
    const sets = state.plan[state.currentDay].exercises[exIdx].sets;
    if (sets.length <= 1) {
      showToast("Each exercise needs at least 1 set.", true);
      return;
    }
    sets.pop();
    savePlan(state.plan);
    render();
    return;
  }

  if (action === "reset-day") {
    if (confirm(`Reset Day ${state.currentDay + 1} weights, reps, and checks to defaults?`)) {
      pushPlanVersion(state.plan, `Before Day ${state.currentDay + 1} Reset`);
      state.plan[state.currentDay] = clone(DEFAULT_PLAN[state.currentDay]);
      savePlan(state.plan);
      render();
      showToast(`Day ${state.currentDay + 1} reset to default.`);
    }
    return;
  }

  if (action === "complete-workout") {
    const day = state.plan[state.currentDay];
    let totalSets = 0;
    let completedSets = 0;
    let totalVolumeKg = 0;
    day.exercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        totalSets++;
        if (s.done) {
          completedSets++;
          totalVolumeKg += (Number(s.weight) || 0) * (Number(s.reps) || 0);
        }
      });
    });

    const session = {
      id: uid("sess"),
      dateIso: new Date().toISOString(),
      dayIndex: state.currentDay,
      dayTitle: day.title,
      durationMin: getElapsedWorkoutMinutes(),
      totalSets,
      completedSets,
      totalVolumeKg: Math.round(totalVolumeKg),
      exercises: day.exercises.map((ex) => ({
        id: ex.id,
        block: ex.block,
        name: ex.name,
        sets: clone(ex.sets)
      }))
    };

    state.history = addHistorySession(session);
    day.exercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        s.done = false;
      });
    });
    savePlan(state.plan);
    stopTimer();
    resetWorkoutStarted();
    render();
    showToast(`Logged ${completedSets}/${totalSets} sets (${session.totalVolumeKg} kg volume)!`);
    return;
  }

  if (action === "history-filter") {
    state.historyFilter = target.dataset.filter;
    render();
    return;
  }

  if (action === "toggle-session") {
    const id = target.dataset.id;
    if (state.expandedSessions.has(id)) state.expandedSessions.delete(id);
    else state.expandedSessions.add(id);
    render();
    return;
  }

  if (action === "delete-session") {
    if (confirm("Delete this logged workout session?")) {
      state.history = deleteHistorySession(target.dataset.id);
      render();
    }
    return;
  }

  if (action === "load-baseline-metrics") {
    state.metrics = addMetricEntry({
      id: uid("met"),
      dateIso: todayIso(),
      weightKg: 78.0,
      armCm: 37.0,
      waistCm: null,
      notes: "Imported Gemini baseline (78 kg / 37 cm upper arm)"
    });
    render();
    showToast("Gemini baseline added.");
    return;
  }

  if (action === "delete-metric") {
    state.metrics = deleteMetricEntry(target.dataset.id);
    render();
    return;
  }

  if (action === "photo-filter") {
    state.photoPoseFilter = target.dataset.pose;
    render();
    return;
  }

  if (action === "toggle-ai-photo") {
    const id = target.dataset.id;
    const idx = state.selectedAiPhotoIds.indexOf(id);
    if (idx >= 0) {
      state.selectedAiPhotoIds.splice(idx, 1);
    } else {
      if (state.selectedAiPhotoIds.length >= 2) {
        state.selectedAiPhotoIds.shift();
      }
      state.selectedAiPhotoIds.push(id);
    }
    render();
    return;
  }

  if (action === "toggle-compare-photo") {
    const id = target.dataset.id;
    const idx = state.compareIds.indexOf(id);
    if (idx >= 0) {
      state.compareIds.splice(idx, 1);
    } else {
      if (state.compareIds.length >= 2) {
        state.compareIds.shift();
      }
      state.compareIds.push(id);
    }
    render();
    return;
  }

  if (action === "clear-compare") {
    state.compareIds = [];
    render();
    return;
  }

  if (action === "delete-photo") {
    if (confirm("Delete this progress photo from device storage?")) {
      const id = target.dataset.id;
      await deletePhotoRecord(id);
      state.photos = await getAllPhotos();
      state.selectedAiPhotoIds = state.selectedAiPhotoIds.filter((x) => x !== id);
      state.compareIds = state.compareIds.filter((x) => x !== id);
      render();
    }
    return;
  }

  if (action === "run-gemini-ai") {
    const noteEl = document.getElementById("aiGoalNoteInput");
    if (noteEl) state.aiNote = noteEl.value.trim();

    if (!state.settings.geminiApiKey) {
      openSettingsModal();
      showToast("Add your free Google AI Studio key in Settings, or use Offline Prompt.", true);
      return;
    }

    const photos = state.selectedAiPhotoIds
      .map((id) => state.photos.find((p) => p.id === id))
      .filter(Boolean);

    if (!photos.length) {
      showToast("Tap + AI on 1 or 2 photos in your gallery first.", true);
      return;
    }

    state.aiLoading = true;
    render();
    try {
      const patch = await analyzeWithGeminiApi({
        apiKey: state.settings.geminiApiKey,
        model: state.settings.geminiModel,
        photos,
        plan: state.plan,
        recentHistory: state.history,
        recentMetrics: state.metrics,
        userGoalNote: state.aiNote
      });
      state.pendingPatch = patch;
      state.selectedPatchIndices = new Set(patch.proposedChanges.map((_, i) => i));
      showToast("AI analysis ready — review proposed changes below.");
    } catch (err) {
      showToast(err.message || "Gemini analysis failed.", true);
    } finally {
      state.aiLoading = false;
      render();
    }
    return;
  }

  if (action === "copy-offline-prompt") {
    const noteEl = document.getElementById("aiGoalNoteInput");
    if (noteEl) state.aiNote = noteEl.value.trim();
    const photosMeta = state.selectedAiPhotoIds
      .map((id) => state.photos.find((p) => p.id === id))
      .filter(Boolean)
      .map((p) => ({ date: p.dateIso, pose: p.pose, weightKg: p.weightKg, armCm: p.armCm, note: p.note }));

    const prompt = buildOfflineCheckInPrompt({
      plan: state.plan,
      recentHistory: state.history,
      recentMetrics: state.metrics,
      selectedPhotosMeta: photosMeta,
      userGoalNote: state.aiNote
    });
    state.offlinePromptText = prompt;
    try {
      await navigator.clipboard.writeText(prompt);
      showToast("Offline Check-In prompt copied! Paste it with your photo in Gemini/Antigravity.");
    } catch {
      showToast("Prompt generated below — select and copy it.");
    }
    render();
    return;
  }

  if (action === "toggle-offline-import") {
    state.showOfflineImport = !state.showOfflineImport;
    render();
    return;
  }

  if (action === "preview-offline-patch") {
    const raw = document.getElementById("offlinePatchTextarea")?.value || "";
    state.offlinePatchInput = raw;
    try {
      const patch = validatePlanPatch(raw, state.plan);
      state.pendingPatch = patch;
      state.selectedPatchIndices = new Set(patch.proposedChanges.map((_, i) => i));
      showToast("Plan Patch validated! Review and apply below.");
      render();
    } catch (err) {
      showToast(err.message || "Invalid Plan Patch JSON.", true);
    }
    return;
  }

  if (action === "toggle-patch-idx") {
    const idx = Number(target.dataset.idx);
    if (state.selectedPatchIndices.has(idx)) state.selectedPatchIndices.delete(idx);
    else state.selectedPatchIndices.add(idx);
    return;
  }

  if (action === "discard-patch") {
    state.pendingPatch = null;
    state.selectedPatchIndices = new Set();
    render();
    return;
  }

  if (action === "apply-patch") {
    try {
      state.plan = applyPlanPatch(
        state.plan,
        state.pendingPatch,
        [...state.selectedPatchIndices],
        "AI / Patch Plan Update"
      );
      state.pendingPatch = null;
      state.selectedPatchIndices = new Set();
      state.offlinePatchInput = "";
      state.showOfflineImport = false;
      render();
      showToast("Plan updated! Previous plan saved for 1-tap rollback.");
    } catch (err) {
      showToast(err.message || "Could not apply plan patch.", true);
    }
    return;
  }

  if (action === "rollback-plan") {
    const ver = loadPlanVersions().find((v) => v.id === target.dataset.id);
    if (!ver) return;
    if (confirm(`Restore plan snapshot "${ver.reason}"?`)) {
      pushPlanVersion(state.plan, "Before Rollback");
      state.plan = clone(ver.plan);
      savePlan(state.plan);
      render();
      showToast("Plan snapshot restored.");
    }
  }
});

document.addEventListener("change", (e) => {
  if (e.target.id === "historyExSelect") {
    state.historyExerciseId = e.target.value;
    render();
  } else if (e.target.id === "cameraPhotoInput" || e.target.id === "galleryPhotoInput") {
    const file = e.target.files?.[0];
    if (file) handlePhotoUpload(file);
    e.target.value = "";
  } else if (e.target.id === "aiGoalNoteInput") {
    state.aiNote = e.target.value;
  }
});

document.addEventListener("submit", (e) => {
  if (e.target.id === "metricsForm") {
    e.preventDefault();
    const dateIso = document.getElementById("metricDate").value || todayIso();
    const weightKg = parseFloat(document.getElementById("metricWeight").value);
    const armCm = parseFloat(document.getElementById("metricArm").value);
    const waistCm = parseFloat(document.getElementById("metricWaist").value);
    const notes = document.getElementById("metricNotes").value.trim();

    if (!Number.isFinite(weightKg) && !Number.isFinite(armCm) && !Number.isFinite(waistCm)) {
      showToast("Enter at least one measurement (weight, arm, or waist).", true);
      return;
    }

    state.metrics = addMetricEntry({
      id: uid("met"),
      dateIso,
      weightKg: Number.isFinite(weightKg) ? weightKg : null,
      armCm: Number.isFinite(armCm) ? armCm : null,
      waistCm: Number.isFinite(waistCm) ? waistCm : null,
      notes
    });
    render();
    showToast("Body measurement saved.");
  }
});

// ---------- TIMER & HEADER CONTROLS ----------

document.getElementById("wakeBtn").addEventListener("click", () => {
  toggleWakeLock((msg) => showToast(msg, true));
});

document.getElementById("timer45Btn").addEventListener("click", () => {
  startTimer(45, "Manual 45s rest running...");
  syncTimerVisibility();
});
document.getElementById("timer60Btn").addEventListener("click", () => {
  startTimer(60, "Manual 60s rest running...");
  syncTimerVisibility();
});
document.getElementById("timerAdd15Btn").addEventListener("click", () => {
  addTimerSeconds(15);
  syncTimerVisibility();
});
document.getElementById("timerStopBtn").addEventListener("click", () => {
  stopTimer();
  syncTimerVisibility();
});

// ---------- SETTINGS MODAL ----------

function openSettingsModal() {
  document.getElementById("weightStepSelect").value = String(state.settings.weightStep || 1);
  document.getElementById("geminiApiKeyInput").value = state.settings.geminiApiKey || "";
  document.getElementById("geminiModelSelect").value = state.settings.geminiModel || "gemini-4-hydrogen";
  document.getElementById("settingsModal").classList.remove("hidden");
}

function closeSettingsModal() {
  document.getElementById("settingsModal").classList.add("hidden");
}

document.getElementById("settingsBtn").addEventListener("click", openSettingsModal);
document.getElementById("closeSettingsBtn").addEventListener("click", closeSettingsModal);
document.getElementById("settingsModal").addEventListener("click", (e) => {
  if (e.target.id === "settingsModal") closeSettingsModal();
});

document.getElementById("saveSettingsBtn").addEventListener("click", () => {
  const weightStep = Number(document.getElementById("weightStepSelect").value) || 1;
  const geminiApiKey = document.getElementById("geminiApiKeyInput").value.trim();
  const geminiModel = document.getElementById("geminiModelSelect").value || "gemini-4-hydrogen";
  state.settings = saveSettings({ weightStep, geminiApiKey, geminiModel });
  closeSettingsModal();
  render();
  showToast("Settings saved on this device.");
});

document.getElementById("exportBackupBtn").addEventListener("click", async () => {
  try {
    const includePhotos = document.getElementById("includePhotosExport").checked;
    const payload = await exportAllData(includePhotos);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fit-with-ag-backup-${todayIso()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("Backup JSON downloaded.");
  } catch (err) {
    showToast(err.message || "Backup export failed.", true);
  }
});

document.getElementById("importBackupInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const text = await file.text();
    const res = await importAllData(text);
    state.plan = loadPlan();
    state.history = loadHistory();
    state.metrics = loadMetrics();
    state.settings = loadSettings();
    state.photos = await getAllPhotos();
    closeSettingsModal();
    render();
    showToast(`Restored ${res.historyCount} workouts, ${res.metricsCount} metrics, ${res.photosCount} photos.`);
  } catch (err) {
    showToast(err.message || "Backup import failed.", true);
  }
});

document.getElementById("resetAllPlanBtn").addEventListener("click", () => {
  if (confirm("Reset the full 3-day plan to default Power-Tower-safe + VEVOR 20 kg KB settings?")) {
    pushPlanVersion(state.plan, "Before Full Plan Reset");
    state.plan = clone(DEFAULT_PLAN);
    savePlan(state.plan);
    closeSettingsModal();
    render();
    showToast("Full plan reset to default.");
  }
});

// ---------- INIT ----------

(async function init() {
  state.photos = await getAllPhotos();
  render();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
