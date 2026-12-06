import { USER_PROFILE_CONTEXT } from "./default-plan.js";
import { clone, pushPlanVersion, savePlan } from "./db.js";

export const PLAN_PATCH_SCHEMA = {
  type: "object",
  properties: {
    assessment: {
      type: "object",
      properties: {
        summary: { type: "string", description: "Concise physique & training assessment." },
        strengths: { type: "array", items: { type: "string" } },
        focusAreas: { type: "array", items: { type: "string" } },
        safetyNotes: { type: "string" }
      },
      required: ["summary", "strengths", "focusAreas", "safetyNotes"]
    },
    proposedChanges: {
      type: "array",
      items: {
        type: "object",
        properties: {
          dayIndex: { type: "integer", description: "0 for Day 1, 1 for Day 2, 2 for Day 3" },
          exerciseId: { type: "string", description: "Exact exercise id from current plan (e.g. d1_c1)" },
          action: { type: "string", enum: ["replace", "adjust_sets_reps", "update_note"] },
          reason: { type: "string", description: "Why this adjustment helps based on photos/logs." },
          newExercise: {
            type: "object",
            properties: {
              name: { type: "string" },
              target: { type: "string" },
              equip: { type: "string" },
              safety: { type: "string", enum: ["vertical", "floor"] },
              rest: { type: "integer" },
              nextHint: { type: "string" },
              note: { type: "string" },
              sets: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    weight: { type: "number" },
                    reps: { type: "integer" }
                  },
                  required: ["weight", "reps"]
                }
              }
            },
            required: ["name", "target", "equip", "safety", "rest", "note", "sets"]
          }
        },
        required: ["dayIndex", "exerciseId", "action", "reason"]
      }
    }
  },
  required: ["assessment", "proposedChanges"]
};

function summarizePlanForPrompt(plan) {
  return plan.map((day, idx) => ({
    dayIndex: idx,
    title: day.title,
    exercises: day.exercises.map((ex) => ({
      id: ex.id,
      block: ex.block,
      name: ex.name,
      target: ex.target,
      equip: ex.equip,
      safety: ex.safety,
      rest: ex.rest,
      sets: ex.sets.map((s) => ({ weight: s.weight, reps: s.reps }))
    }))
  }));
}

function summarizeHistoryForPrompt(history) {
  return (history || []).slice(0, 6).map((h) => ({
    date: h.dateIso,
    dayTitle: h.dayTitle,
    completedSets: h.completedSets,
    totalSets: h.totalSets,
    totalVolumeKg: h.totalVolumeKg
  }));
}

function summarizeMetricsForPrompt(metrics) {
  return (metrics || []).slice(0, 6).map((m) => ({
    date: m.dateIso,
    weightKg: m.weightKg,
    armCm: m.armCm,
    waistCm: m.waistCm
  }));
}

function buildSystemInstruction() {
  return [
    "You are an elite strength, calisthenics, and hypertrophy coach for FIT WITH AG.",
    "Analyze the user's progress photos, workout logs, and body metrics, and return a JSON plan patch matching the schema.",
    "STRICT SAFETY & EQUIPMENT CONSTRAINTS (NEVER VIOLATE):",
    ...USER_PROFILE_CONTEXT.equipment.map((e) => `- ${e}`),
    ...USER_PROFILE_CONTEXT.medicalSafetyConstraints.map((m) => `- ${m}`),
    "- NEVER suggest gymnastics rings, ring curls, ring rows, ring face pulls, or angled pulling away from the Power Tower.",
    "- Keep the 3-day antagonist superset structure, <= 60 min per session, RIR 1-2.",
    "- Allowed kettlebell weights: 10 kg sand KB, and VEVOR 20 kg adjustable KB (2, 5, 8, 11, 14, 17, 20 kg), plus 14 kg adjustable vest.",
    "- Only propose targeted, high-value changes (0 to 4 changes max). Use exact dayIndex (0, 1, 2) and exact exerciseId from the current plan."
  ].join("\n");
}

function buildUserContextText({ plan, recentHistory, recentMetrics, selectedPhotosMeta, userGoalNote }) {
  return [
    "### Athlete Goals & Context",
    `Goals: ${USER_PROFILE_CONTEXT.goals.join(" | ")}`,
    `Schedule: ${USER_PROFILE_CONTEXT.schedule}`,
    userGoalNote ? `User Request / Note: ${userGoalNote}` : "User Request / Note: General physique check-in & weak-point optimization.",
    "",
    "### Selected Progress Photos Metadata",
    JSON.stringify(selectedPhotosMeta || [], null, 2),
    "",
    "### Recent Body Metrics",
    JSON.stringify(summarizeMetricsForPrompt(recentMetrics), null, 2),
    "",
    "### Recent Workout History",
    JSON.stringify(summarizeHistoryForPrompt(recentHistory), null, 2),
    "",
    "### Current Active 3-Day Plan",
    JSON.stringify(summarizePlanForPrompt(plan), null, 2)
  ].join("\n");
}

export function buildOfflineCheckInPrompt({ plan, recentHistory, recentMetrics, selectedPhotosMeta, userGoalNote }) {
  const contextText = buildUserContextText({
    plan,
    recentHistory,
    recentMetrics,
    selectedPhotosMeta,
    userGoalNote
  });

  return [
    "Attach my progress photo(s) with this message and analyze them as my calisthenics & hypertrophy coach.",
    "",
    buildSystemInstruction(),
    "",
    contextText,
    "",
    "### Required Output Format",
    "Return ONLY valid JSON matching this schema (no markdown fences needed, or wrap in ```json```):",
    JSON.stringify(PLAN_PATCH_SCHEMA, null, 2)
  ].join("\n");
}

function extractBase64FromDataUrl(dataUrl) {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return dataUrl;
  return dataUrl.slice(commaIdx + 1);
}

function extractOutputTextFromInteraction(resp) {
  if (typeof resp?.output_text === "string" && resp.output_text.trim()) {
    return resp.output_text;
  }
  if (Array.isArray(resp?.steps)) {
    const texts = [];
    for (let i = resp.steps.length - 1; i >= 0; i--) {
      const step = resp.steps[i];
      if (step?.type === "model_output" && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === "text" && typeof block.text === "string") {
            texts.push(block.text);
          }
        }
        if (texts.length) break;
      }
    }
    if (texts.length) return texts.join("\n");
  }
  throw new Error("Unexpected response format from Gemini Interactions API.");
}

export async function analyzeWithGeminiApi({
  apiKey,
  model = "gemini-4-hydrogen",
  photos = [],
  plan,
  recentHistory,
  recentMetrics,
  userGoalNote
}) {
  const trimmedKey = (apiKey || "").trim();
  if (!trimmedKey) {
    throw new Error("Missing Gemini API key. Add your free Google AI Studio key in Settings.");
  }
  if (!photos.length) {
    throw new Error("Select 1 or 2 progress photos first.");
  }

  const selectedPhotosMeta = photos.map((p) => ({
    date: p.dateIso,
    pose: p.pose,
    weightKg: p.weightKg || null,
    armCm: p.armCm || null,
    note: p.note || ""
  }));

  const inputItems = [
    {
      type: "text",
      text: buildUserContextText({
        plan,
        recentHistory,
        recentMetrics,
        selectedPhotosMeta,
        userGoalNote
      })
    }
  ];

  for (const photo of photos.slice(0, 2)) {
    inputItems.push({
      type: "image",
      data: extractBase64FromDataUrl(photo.dataUrl),
      mime_type: "image/jpeg"
    });
  }

  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": trimmedKey,
      "Api-Revision": "2026-05-20"
    },
    body: JSON.stringify({
      model,
      store: false,
      system_instruction: buildSystemInstruction(),
      input: inputItems,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: PLAN_PATCH_SCHEMA
      }
    })
  });

  if (!res.ok) {
    let errDetail = "";
    try {
      const errJson = await res.json();
      errDetail = errJson?.error?.message || JSON.stringify(errJson);
    } catch {
      errDetail = await res.text().catch(() => "");
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(`API key rejected (${res.status}). Verify your Google AI Studio key. ${errDetail}`);
    }
    if (res.status === 429) {
      throw new Error(`Free-tier rate limit reached (429). Wait a minute or use Offline Check-In mode. ${errDetail}`);
    }
    throw new Error(`Gemini API error (${res.status}): ${errDetail || res.statusText}`);
  }

  const data = await res.json();
  const rawText = extractOutputTextFromInteraction(data);
  return validatePlanPatch(rawText, plan);
}

function stripJsonFences(rawText) {
  let s = String(rawText || "").trim();
  const fenceMatch = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) s = fenceMatch[1].trim();
  return s;
}

export function validatePlanPatch(rawTextOrObj, currentPlan) {
  const parsed =
    typeof rawTextOrObj === "string" ? JSON.parse(stripJsonFences(rawTextOrObj)) : rawTextOrObj;

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Plan patch must be a JSON object.");
  }
  if (!parsed.assessment || typeof parsed.assessment.summary !== "string") {
    throw new Error("Plan patch is missing assessment.summary.");
  }
  if (!Array.isArray(parsed.proposedChanges)) {
    throw new Error("Plan patch must include a proposedChanges array.");
  }

  const ringPattern = /\b(rings?|ringe|pelican)\b/i;
  const validatedChanges = [];

  for (const ch of parsed.proposedChanges) {
    if (!ch || typeof ch !== "object") {
      throw new Error("Each proposed change must be an object.");
    }
    const dayIdx = Number(ch.dayIndex);
    if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx >= currentPlan.length) {
      throw new Error(`Invalid dayIndex: ${ch.dayIndex}`);
    }
    const targetEx = currentPlan[dayIdx].exercises.find((e) => e.id === ch.exerciseId);
    if (!targetEx) {
      throw new Error(`Exercise ID "${ch.exerciseId}" not found on Day ${dayIdx + 1}.`);
    }
    if (!["replace", "adjust_sets_reps", "update_note"].includes(ch.action)) {
      throw new Error(`Unsupported action "${ch.action}" for ${ch.exerciseId}.`);
    }

    if (ch.action === "replace" || ch.action === "adjust_sets_reps") {
      if (!ch.newExercise || typeof ch.newExercise !== "object") {
        throw new Error(`Missing newExercise payload for ${ch.exerciseId}.`);
      }
      const ne = ch.newExercise;
      if (
        ringPattern.test(ne.name || "") ||
        ringPattern.test(ne.equip || "") ||
        ringPattern.test(ne.note || "")
      ) {
        throw new Error(`Rejected change for ${ch.exerciseId}: ring exercises are disabled for Power Tower safety.`);
      }
      if (!Array.isArray(ne.sets) || ne.sets.length === 0) {
        throw new Error(`newExercise.sets must be a non-empty array for ${ch.exerciseId}.`);
      }
      for (const s of ne.sets) {
        if (typeof s.weight !== "number" || s.weight < 0 || !Number.isFinite(s.weight)) {
          throw new Error(`Invalid set weight in ${ch.exerciseId}.`);
        }
        if (!Number.isInteger(Number(s.reps)) || Number(s.reps) <= 0) {
          throw new Error(`Invalid set reps in ${ch.exerciseId}.`);
        }
      }
    }

    validatedChanges.push({
      dayIndex: dayIdx,
      exerciseId: ch.exerciseId,
      existingName: targetEx.name,
      block: targetEx.block,
      action: ch.action,
      reason: String(ch.reason || ""),
      newExercise: ch.newExercise || null
    });
  }

  return {
    assessment: {
      summary: String(parsed.assessment.summary),
      strengths: Array.isArray(parsed.assessment.strengths) ? parsed.assessment.strengths.map(String) : [],
      focusAreas: Array.isArray(parsed.assessment.focusAreas) ? parsed.assessment.focusAreas.map(String) : [],
      safetyNotes: String(parsed.assessment.safetyNotes || "")
    },
    proposedChanges: validatedChanges
  };
}

export function applyPlanPatch(currentPlan, validatedPatch, selectedIndices, reasonLabel = "AI Photo Check-In") {
  const indices = new Set(selectedIndices);
  const selected = validatedPatch.proposedChanges.filter((_, idx) => indices.has(idx));
  if (!selected.length) {
    throw new Error("Select at least one proposed change to apply.");
  }

  pushPlanVersion(currentPlan, reasonLabel);
  const nextPlan = clone(currentPlan);

  for (const ch of selected) {
    const day = nextPlan[ch.dayIndex];
    const exIdx = day.exercises.findIndex((e) => e.id === ch.exerciseId);
    if (exIdx === -1) continue;
    const prev = day.exercises[exIdx];

    if (ch.action === "update_note" && ch.newExercise?.note) {
      prev.note = String(ch.newExercise.note);
      continue;
    }

    if ((ch.action === "replace" || ch.action === "adjust_sets_reps") && ch.newExercise) {
      const ne = ch.newExercise;
      day.exercises[exIdx] = {
        ...prev,
        name: String(ne.name || prev.name),
        target: String(ne.target || prev.target),
        equip: String(ne.equip || prev.equip),
        safety: ne.safety === "vertical" ? "vertical" : "floor",
        rest: Number.isInteger(Number(ne.rest)) && Number(ne.rest) >= 15 ? Number(ne.rest) : prev.rest,
        nextHint: String(ne.nextHint || prev.nextHint),
        note: String(ne.note || prev.note),
        sets: ne.sets.map((s) => ({
          weight: Number(s.weight),
          reps: Math.round(Number(s.reps)),
          done: false
        }))
      };
    }
  }

  savePlan(nextPlan);
  return nextPlan;
}
