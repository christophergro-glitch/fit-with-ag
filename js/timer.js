let timerInterval = null;
let deadlineMs = 0;
let remainingSeconds = 0;
let currentHint = "CHECK SET TO ARM REST TIMER";
let audioCtx = null;
let wakeLock = null;
let wakeRequested = false;
let workoutStartMs = null;

function ensureAudioCtx() {
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!audioCtx) audioCtx = new AudioContextCtor();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function playBeep() {
  try {
    if (navigator.vibrate) navigator.vibrate([250, 100, 250]);
    const ctx = ensureAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    [0, 0.22].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.26, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.19);
    });
  } catch {
    // Ignore audio errors on restricted devices
  }
}

export function markWorkoutStarted() {
  if (!workoutStartMs) {
    workoutStartMs = Date.now();
  }
}

export function resetWorkoutStarted() {
  workoutStartMs = null;
}

export function getElapsedWorkoutMinutes() {
  if (!workoutStartMs) return 0;
  return Math.max(1, Math.round((Date.now() - workoutStartMs) / 60000));
}

export function getTimerState() {
  return {
    running: remainingSeconds > 0,
    remainingSeconds,
    hint: currentHint
  };
}

function updateTimerUI() {
  const disp = document.getElementById("timerDisplay");
  const nextEl = document.getElementById("timerNextText");
  const bar = document.getElementById("timerBar");
  if (!disp || !nextEl) return;

  const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
  const secs = String(remainingSeconds % 60).padStart(2, "0");
  disp.textContent = `${mins}:${secs}`;
  disp.classList.toggle("running", remainingSeconds > 0);
  nextEl.textContent = currentHint;
  if (bar) {
    bar.classList.toggle("timer-active", remainingSeconds > 0);
  }
}

export function startTimer(seconds, hintText) {
  ensureAudioCtx();
  markWorkoutStarted();
  clearInterval(timerInterval);
  const safeSec = Math.max(1, Math.round(seconds));
  deadlineMs = Date.now() + safeSec * 1000;
  remainingSeconds = safeSec;
  currentHint = hintText || "Superset rest running...";
  updateTimerUI();

  timerInterval = setInterval(() => {
    const left = Math.ceil((deadlineMs - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(timerInterval);
      timerInterval = null;
      remainingSeconds = 0;
      currentHint = "TIME UP — HIT NEXT SET";
      updateTimerUI();
      playBeep();
      return;
    }
    if (left !== remainingSeconds) {
      remainingSeconds = left;
      updateTimerUI();
    }
  }, 250);
}

export function addTimerSeconds(sec) {
  ensureAudioCtx();
  if (remainingSeconds <= 0 && sec > 0) {
    startTimer(sec, "Manual rest timer running...");
    return;
  }
  deadlineMs = Math.max(Date.now(), deadlineMs + sec * 1000);
  remainingSeconds = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
  if (remainingSeconds === 0) {
    stopTimer();
  } else {
    updateTimerUI();
  }
}

export function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  deadlineMs = 0;
  remainingSeconds = 0;
  currentHint = "CHECK SET TO ARM REST TIMER";
  updateTimerUI();
}

function setWakeBtnState(active) {
  const btn = document.getElementById("wakeBtn");
  if (!btn) return;
  btn.classList.toggle("active", active);
  btn.textContent = active ? "SCREEN ON" : "SCREEN";
}

async function acquireWakeLock() {
  if (!("wakeLock" in navigator)) return false;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    setWakeBtnState(true);
    wakeLock.addEventListener("release", () => {
      wakeLock = null;
      if (!wakeRequested || document.visibilityState === "visible") {
        setWakeBtnState(false);
      }
    });
    return true;
  } catch {
    setWakeBtnState(false);
    return false;
  }
}

export async function toggleWakeLock(onUnsupported) {
  if (!("wakeLock" in navigator)) {
    if (onUnsupported) onUnsupported("Screen Wake Lock is not supported in this browser.");
    return;
  }
  if (!wakeLock) {
    wakeRequested = true;
    const ok = await acquireWakeLock();
    if (!ok && onUnsupported) {
      wakeRequested = false;
      onUnsupported("Could not activate Screen Wake Lock.");
    }
  } else {
    wakeRequested = false;
    try {
      await wakeLock.release();
    } catch {
      // ignore
    }
    wakeLock = null;
    setWakeBtnState(false);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && wakeRequested && !wakeLock) {
    acquireWakeLock();
  }
});
