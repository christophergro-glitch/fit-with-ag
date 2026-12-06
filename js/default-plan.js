export const USER_PROFILE_CONTEXT = {
  appName: "FIT WITH AG",
  goals: [
    "Sixpack & shredded look (~10-12% target body fat) with weighted/progressive ab work",
    "Lean muscle preservation / recomposition in a moderate ~300-400 kcal deficit",
    "Weak-point focus: arms from front view (biceps peak & stretch, long & lateral triceps heads, brachialis), lateral & rear delts, upper chest, and posterior chain"
  ],
  schedule: "3 days/week (Mon/Wed/Fri), <= 60 min (~45-50 min target), antagonist supersets, RIR 1-2",
  equipment: [
    "Power Tower (strictly vertical loads ONLY: pull-up bar, dip bars - NO rings, NO angled/horizontal pulling)",
    "Adjustable Weight Vest (14 kg)",
    "Sand Kettlebell (10 kg fixed)",
    "VEVOR Adjustable 20 kg Kettlebell (7 settings: 2, 5, 8, 11, 14, 17, 20 kg)",
    "Towel (for hammer curls & padding)"
  ],
  medicalSafetyConstraints: [
    "History of kidney stones (nephrolithiasis) & eGFR 69: avoid high-impact jumping/jarring exercises",
    "Keep hydration high (2.5-3 L/day + 0.75-1 L intra-workout) and follow physician protein/creatine guidance"
  ]
};

export const VEVOR_KB_PRESETS = [0, 2, 5, 8, 10, 11, 14, 17, 20, 24, 34];

export const DEFAULT_PLAN = [
  {
    shortTab: "DAY 1 (MON)",
    shortSub: "Heavy + Arms",
    title: "Day 1: HEAVY — Compound Strength & Arm Density",
    subtitle: "Vest: 14 kg | VEVOR KB: 2–20 kg | Sand KB: 10 kg | 100% Tower-Safe",
    exercises: [
      {
        id: "d1_a1",
        block: "A1",
        name: "Weighted Chin-Ups (Close Underhand Grip)",
        target: "Biceps & Lower Lats (RIR 1–2)",
        equip: "14 kg Vest",
        safety: "vertical",
        note: "Heaviest biceps compound. On the final set, drop the vest immediately and rep out bodyweight to RIR 1.",
        rest: 60,
        nextHint: "Next: A2 Decline Push-Ups",
        sets: [
          { weight: 14, reps: 7, done: false },
          { weight: 14, reps: 6, done: false },
          { weight: 14, reps: 6, done: false },
          { weight: 14, reps: 5, done: false }
        ]
      },
      {
        id: "d1_a2",
        block: "A2",
        name: "Decline Push-Ups (Feet Elevated)",
        target: "Upper Chest & Front Delts",
        equip: "14 kg Vest",
        safety: "floor",
        note: "Elevate feet on a sturdy step/bench to target the clavicular upper chest.",
        rest: 60,
        nextHint: "Back to A1: Weighted Chin-Ups",
        sets: [
          { weight: 14, reps: 10, done: false },
          { weight: 14, reps: 10, done: false },
          { weight: 14, reps: 9, done: false },
          { weight: 14, reps: 9, done: false }
        ]
      },
      {
        id: "d1_b1",
        block: "B1",
        name: "Single-Leg Squat / Split Squat",
        target: "Quads & Glutes (per leg)",
        equip: "14 kg Vest + KB (10–20 kg)",
        safety: "floor",
        note: "Vest + kettlebell in goblet or suitcase hold. Control the descent for maximal quad tension.",
        rest: 60,
        nextHint: "Next: B2 One-Arm KB Row",
        sets: [
          { weight: 24, reps: 8, done: false },
          { weight: 24, reps: 8, done: false },
          { weight: 24, reps: 8, done: false },
          { weight: 24, reps: 8, done: false }
        ]
      },
      {
        id: "d1_b2",
        block: "B2",
        name: "One-Arm Kettlebell Row (Lat Focus)",
        target: "Back Thickness & Lower Lats",
        equip: "VEVOR KB (14–20 kg) / 10 kg KB",
        safety: "floor",
        note: "Brace free hand on sturdy chair/bench/knee. Drive elbow close to hip with a 3s controlled eccentric.",
        rest: 60,
        nextHint: "Back to B1: Split Squat",
        sets: [
          { weight: 14, reps: 12, done: false },
          { weight: 14, reps: 12, done: false },
          { weight: 14, reps: 11, done: false },
          { weight: 14, reps: 10, done: false }
        ]
      },
      {
        id: "d1_c1",
        block: "C1",
        name: "One-Arm KB Concentration Curl",
        target: "Isolated Biceps Peak (per arm)",
        equip: "10 kg KB (or 8/11 kg VEVOR)",
        safety: "floor",
        note: "Seated, brace elbow firmly against inner thigh, zero body swing, hard squeeze at top + 3s eccentric.",
        rest: 45,
        nextHint: "Next: C2 Bodyweight Triceps Extensions",
        sets: [
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 11, done: false }
        ]
      },
      {
        id: "d1_c2",
        block: "C2",
        name: "Bodyweight Triceps Extensions (Dip Bar / Floor)",
        target: "Long Head of Triceps",
        equip: "Dip Bar / Floor",
        safety: "vertical",
        note: "Hands on dip bars (press downward into frame) or bodyweight skullcrushers on floor. Keep elbows narrow.",
        rest: 45,
        nextHint: "Next: C3 Hanging Leg Raises",
        sets: [
          { weight: 0, reps: 12, done: false },
          { weight: 0, reps: 12, done: false },
          { weight: 0, reps: 10, done: false }
        ]
      },
      {
        id: "d1_c3",
        block: "C3",
        name: "Hanging Straight Leg Raises",
        target: "Sixpack (Lower & Mid Abs)",
        equip: "Pull-Up Bar",
        safety: "vertical",
        note: "Actively curl pelvis upward toward sternum; zero momentum or swinging.",
        rest: 60,
        nextHint: "Back to C1: KB Concentration Curl",
        sets: [
          { weight: 0, reps: 10, done: false },
          { weight: 0, reps: 10, done: false },
          { weight: 0, reps: 9, done: false }
        ]
      }
    ]
  },
  {
    shortTab: "DAY 2 (WED)",
    shortSub: "Isolation & Core",
    title: "Day 2: ISOLATION — Arms, Shoulders & Core",
    subtitle: "Free-standing KB isolation + vertical Tower ab hypertrophy",
    exercises: [
      {
        id: "d2_a1",
        block: "A1",
        name: "One-Arm KB Preacher / Incline Curl",
        target: "Biceps in Maximum Stretch (per arm)",
        equip: "10 kg KB (or 8/11 kg VEVOR) + Towel",
        safety: "vertical",
        note: "Pad dip bar or sturdy chair back with towel for deep-stretch Preacher Curls (downward pressure only), or lean back on couch/bed edge for Incline Curls.",
        rest: 45,
        nextHint: "Next: A2 KB Overhead Triceps Extension",
        sets: [
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 10, done: false },
          { weight: 10, reps: 10, done: false }
        ]
      },
      {
        id: "d2_a2",
        block: "A2",
        name: "Kettlebell Overhead Triceps Extension",
        target: "Long Head Triceps (Overhead Stretch)",
        equip: "10 kg KB (or 11–14 kg VEVOR)",
        safety: "floor",
        note: "Standing, lower KB with both hands behind head for full stretch, elbows angled slightly forward, lock out strong.",
        rest: 45,
        nextHint: "Back to A1: KB Preacher / Incline Curl",
        sets: [
          { weight: 10, reps: 14, done: false },
          { weight: 10, reps: 14, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false }
        ]
      },
      {
        id: "d2_b1",
        block: "B1",
        name: "Flared KB Rear-Delt High Row",
        target: "Rear & Side Delts (per arm)",
        equip: "10 kg KB (or 8/11 kg VEVOR)",
        safety: "floor",
        note: "Hinged over with free hand braced on knee/chair, pull elbow high and wide (60–75 deg) with slight external rotation + 2s squeeze at top.",
        rest: 45,
        nextHint: "Next: B2 One-Arm KB Lateral Raise",
        sets: [
          { weight: 10, reps: 14, done: false },
          { weight: 10, reps: 14, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false }
        ]
      },
      {
        id: "d2_b2",
        block: "B2",
        name: "One-Arm KB Lateral Raise (Standing)",
        target: "Lateral Delts (V-Taper Width, per arm)",
        equip: "8 kg VEVOR KB (or 10 kg KB)",
        safety: "floor",
        note: "Free-standing (use 8 kg or 11 kg on VEVOR KB for strict form). Slight elbow bend, raise to shoulder height, 3s slow eccentric.",
        rest: 45,
        nextHint: "Back to B1: Flared Rear-Delt High Row",
        sets: [
          { weight: 8, reps: 12, done: false },
          { weight: 8, reps: 12, done: false },
          { weight: 8, reps: 10, done: false },
          { weight: 8, reps: 10, done: false }
        ]
      },
      {
        id: "d2_c1",
        block: "C1",
        name: "Single-Leg Romanian Deadlift (RDL)",
        target: "Hamstrings, Glutes & Lower Back (per leg)",
        equip: "14 kg Vest + KB (10–20 kg)",
        safety: "floor",
        note: "Push hips far back with soft standing knee; use free hand lightly on wall/chair for balance only.",
        rest: 45,
        nextHint: "Next: C2 Weighted Knee Raises",
        sets: [
          { weight: 24, reps: 11, done: false },
          { weight: 24, reps: 11, done: false },
          { weight: 24, reps: 10, done: false }
        ]
      },
      {
        id: "d2_c2",
        block: "C2",
        name: "Weighted Knee Raises (Dip Station)",
        target: "Sixpack Thickness (Ab Hypertrophy)",
        equip: "10 kg KB (or 8/11 kg VEVOR / Vest)",
        safety: "vertical",
        note: "Vertical load inside Power Tower: hook feet in KB handle or wear vest, curl pelvis tightly at the top.",
        rest: 60,
        nextHint: "Back to C1: Single-Leg RDL",
        sets: [
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 10, done: false },
          { weight: 10, reps: 10, done: false }
        ]
      }
    ]
  },
  {
    shortTab: "DAY 3 (FRI)",
    shortSub: "Upper Back & Arms",
    title: "Day 3: MEDIUM — Arm Width, Upper Back & Sixpack Finisher",
    subtitle: "Commando Pull-Ups for Brachialis + 20 kg Heavy KB Upper-Back Rows",
    exercises: [
      {
        id: "d3_a1",
        block: "A1",
        name: "Commando Pull-Ups (Neutral Grip)",
        target: "Brachialis (Arm Width) & Lats",
        equip: "14 kg Vest",
        safety: "vertical",
        note: "Stand sideways under bar, stagger hands front-to-back, pull alternating head left and right of the bar.",
        rest: 60,
        nextHint: "Next: A2 Weighted Triceps Dips",
        sets: [
          { weight: 14, reps: 8, done: false },
          { weight: 14, reps: 8, done: false },
          { weight: 14, reps: 7, done: false },
          { weight: 14, reps: 6, done: false }
        ]
      },
      {
        id: "d3_a2",
        block: "A2",
        name: "Weighted Triceps Dips (Upright)",
        target: "Triceps & Lower Chest",
        equip: "14 kg Vest",
        safety: "vertical",
        note: "Keep torso upright to load the triceps heavily; vertical load keeps the Power Tower rock-solid.",
        rest: 60,
        nextHint: "Back to A1: Commando Pull-Ups",
        sets: [
          { weight: 14, reps: 10, done: false },
          { weight: 14, reps: 10, done: false },
          { weight: 14, reps: 9, done: false },
          { weight: 14, reps: 8, done: false }
        ]
      },
      {
        id: "d3_b1",
        block: "B1",
        name: "Bulgarian Split Squats",
        target: "Quads & Glutes (per leg)",
        equip: "14 kg Vest + KB (10–20 kg)",
        safety: "floor",
        note: "Rear foot elevated, deep knee flexion, stop at RIR 1–2.",
        rest: 60,
        nextHint: "Next: B2 Heavy KB Upper-Back Row",
        sets: [
          { weight: 24, reps: 10, done: false },
          { weight: 24, reps: 10, done: false },
          { weight: 24, reps: 10, done: false },
          { weight: 24, reps: 9, done: false }
        ]
      },
      {
        id: "d3_b2",
        block: "B2",
        name: "Heavy One-Arm KB Upper-Back Row (45 deg Flare)",
        target: "Upper Back, Rhomboids & Biceps (per arm)",
        equip: "20 kg VEVOR KB (or 17 kg)",
        safety: "floor",
        note: "Brace free hand on sturdy bench/chair/knee, row heavy 20 kg KB toward lower chest with ~45 deg flared elbow to crush rhomboids, mid-traps & biceps.",
        rest: 60,
        nextHint: "Back to B1: Bulgarian Split Squats",
        sets: [
          { weight: 20, reps: 12, done: false },
          { weight: 20, reps: 12, done: false },
          { weight: 20, reps: 10, done: false },
          { weight: 20, reps: 10, done: false }
        ]
      },
      {
        id: "d3_c1",
        block: "C1",
        name: "Kettlebell Towel Hammer Curls",
        target: "Brachialis & Forearm Density",
        equip: "10 kg KB (or 11/14 kg VEVOR) + Towel",
        safety: "floor",
        note: "Thread towel through KB handle, strict neutral hammer grip, hold 2s squeeze at top.",
        rest: 45,
        nextHint: "Next: C2 Diamond Push-Ups",
        sets: [
          { weight: 10, reps: 14, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false }
        ]
      },
      {
        id: "d3_c2",
        block: "C2",
        name: "Diamond / Close-Grip Push-Ups",
        target: "Lateral Triceps Head (Horseshoe)",
        equip: "Bodyweight / Vest",
        safety: "floor",
        note: "Hands narrow under chest, elbows tucked close to ribs.",
        rest: 45,
        nextHint: "Next: C3 Hanging Oblique Raises",
        sets: [
          { weight: 0, reps: 15, done: false },
          { weight: 0, reps: 13, done: false },
          { weight: 0, reps: 12, done: false }
        ]
      },
      {
        id: "d3_c3",
        block: "C3",
        name: "Hanging Oblique Knee Raises",
        target: "Obliques & Serratus",
        equip: "Pull-Up Bar",
        safety: "vertical",
        note: "Controlled hang, lift knees alternately toward left and right shoulders.",
        rest: 60,
        nextHint: "Back to C1: Towel Hammer Curls",
        sets: [
          { weight: 0, reps: 10, done: false },
          { weight: 0, reps: 10, done: false },
          { weight: 0, reps: 10, done: false }
        ]
      }
    ]
  }
];
