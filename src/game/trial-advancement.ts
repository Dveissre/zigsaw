import {
  TRIAL_ADVANCEMENT_AVAILABLE_MAX,
  TRIAL_ADVANCEMENT_MAX,
} from "./trial-progress";

export interface TrialAdvancementConfig {
  level: number;
  normalQuestionsPerStage: number;
  initialSkips: number;
  skipGrantEveryStages: number;
  threeStarTimeMultiplier: number;
  lowStarTimeMultiplier: number;
  kalpaCount: number;
  stageStarShift: number;
}

const LEVEL_FOUR_CONFIG: TrialAdvancementConfig = {
  level: 4,
  normalQuestionsPerStage: 8,
  initialSkips: 1,
  skipGrantEveryStages: 3,
  threeStarTimeMultiplier: 1,
  lowStarTimeMultiplier: 0.85,
  kalpaCount: 0,
  stageStarShift: 0,
};

const LEVEL_FIVE_CONFIG: TrialAdvancementConfig = {
  ...LEVEL_FOUR_CONFIG,
  level: 5,
  kalpaCount: 1,
};

const LEVEL_SIX_CONFIG: TrialAdvancementConfig = {
  ...LEVEL_FIVE_CONFIG,
  level: 6,
  stageStarShift: 1,
};

const LEVEL_SEVEN_CONFIG: TrialAdvancementConfig = {
  ...LEVEL_SIX_CONFIG,
  level: 7,
  threeStarTimeMultiplier: 0.85,
  lowStarTimeMultiplier: 0.7,
};

const LEVEL_EIGHT_CONFIG: TrialAdvancementConfig = {
  ...LEVEL_SEVEN_CONFIG,
  level: 8,
  kalpaCount: 2,
};

const LEVEL_NINE_CONFIG: TrialAdvancementConfig = {
  ...LEVEL_EIGHT_CONFIG,
  level: 9,
};

const ADVANCEMENT_CONFIGS = [
  {
    level: 0,
    normalQuestionsPerStage: 7,
    initialSkips: 3,
    skipGrantEveryStages: 2,
    threeStarTimeMultiplier: 1.3,
    lowStarTimeMultiplier: 1,
    kalpaCount: 0,
    stageStarShift: 0,
  },
  {
    level: 1,
    normalQuestionsPerStage: 8,
    initialSkips: 3,
    skipGrantEveryStages: 3,
    threeStarTimeMultiplier: 1.3,
    lowStarTimeMultiplier: 1,
    kalpaCount: 0,
    stageStarShift: 0,
  },
  {
    level: 2,
    normalQuestionsPerStage: 8,
    initialSkips: 3,
    skipGrantEveryStages: 3,
    threeStarTimeMultiplier: 1,
    lowStarTimeMultiplier: 1,
    kalpaCount: 0,
    stageStarShift: 0,
  },
  {
    level: 3,
    normalQuestionsPerStage: 8,
    initialSkips: 1,
    skipGrantEveryStages: 3,
    threeStarTimeMultiplier: 1,
    lowStarTimeMultiplier: 1,
    kalpaCount: 0,
    stageStarShift: 0,
  },
  LEVEL_FOUR_CONFIG,
  LEVEL_FIVE_CONFIG,
  LEVEL_SIX_CONFIG,
  LEVEL_SEVEN_CONFIG,
  LEVEL_EIGHT_CONFIG,
  LEVEL_NINE_CONFIG,
] satisfies readonly TrialAdvancementConfig[];

export function trialAdvancementConfig(
  level: number,
): TrialAdvancementConfig {
  const normalized = Number.isFinite(level)
    ? Math.min(
        TRIAL_ADVANCEMENT_MAX,
        Math.max(0, Math.round(level)),
      )
    : 0;
  return ADVANCEMENT_CONFIGS[normalized];
}

export function trialAdvancementStageStars(
  baseStageStars: readonly (readonly number[])[],
  config: TrialAdvancementConfig,
): number[][] {
  if (baseStageStars.length === 0) {
    return [];
  }
  const shift = Math.max(0, Math.floor(config.stageStarShift));
  const fallback = baseStageStars[baseStageStars.length - 1];
  return baseStageStars.map((_, index) => [
    ...(baseStageStars[index + shift] ?? fallback),
  ]);
}

export function trialAdvancementTimeMultiplier(
  ruleStars: number,
  config: TrialAdvancementConfig,
): number {
  if (ruleStars === 3) {
    return config.threeStarTimeMultiplier;
  }
  if (ruleStars === 1 || ruleStars === 2) {
    return config.lowStarTimeMultiplier;
  }
  return 1;
}

export function trialAdvancementUnlockedByFirstClear(
  level: number,
  wasCompleted: boolean,
  availableMax = TRIAL_ADVANCEMENT_AVAILABLE_MAX,
): number | null {
  if (
    wasCompleted ||
    !Number.isInteger(level) ||
    level < 0 ||
    level >= availableMax
  ) {
    return null;
  }
  return level + 1;
}

export function trialEffectiveMaxUnlocked(
  persistedMaxUnlocked: number,
  debugUnlocked: boolean,
  availableMax = TRIAL_ADVANCEMENT_AVAILABLE_MAX,
): number {
  return debugUnlocked
    ? availableMax
    : Math.min(availableMax, persistedMaxUnlocked);
}

export interface TrialChallengeGateRequirement {
  kind?: "challenge";
  difficulty: "standard" | "expert";
  difficultyLabel: string;
  target: number;
  label: string;
  shortLabel: string;
}

export interface TrialAnyPerfectGateRequirement {
  kind: "any-perfect";
  label: string;
  shortLabel: string;
}

export type TrialGateRequirement =
  | TrialChallengeGateRequirement
  | TrialAnyPerfectGateRequirement;

export const TRIAL_ENTRY_GATE: TrialChallengeGateRequirement = {
  kind: "challenge",
  difficulty: "standard",
  difficultyLabel: "普通",
  target: 50,
  label: "挑战模式 · 普通难度通过 50 题",
  shortLabel: "普通难度 50 题",
};

export const TRIAL_ADVANCEMENT_THRESHOLDS: Readonly<
  Record<number, TrialGateRequirement>
> = {
  0: TRIAL_ENTRY_GATE,
  1: {
    kind: "challenge",
    difficulty: "standard",
    difficultyLabel: "普通",
    target: 80,
    label: "挑战模式 · 普通难度通过 80 题",
    shortLabel: "普通难度 80 题",
  },
  2: {
    kind: "challenge",
    difficulty: "standard",
    difficultyLabel: "普通",
    target: 120,
    label: "挑战模式 · 普通难度通过 120 题",
    shortLabel: "普通难度 120 题",
  },
  3: {
    kind: "challenge",
    difficulty: "expert",
    difficultyLabel: "专家",
    target: 50,
    label: "挑战模式 · 专家难度通过 50 题",
    shortLabel: "专家难度 50 题",
  },
  4: {
    kind: "challenge",
    difficulty: "expert",
    difficultyLabel: "专家",
    target: 80,
    label: "挑战模式 · 专家难度通过 80 题",
    shortLabel: "专家难度 80 题",
  },
  5: {
    kind: "challenge",
    difficulty: "expert",
    difficultyLabel: "专家",
    target: 105,
    label: "挑战模式 · 专家难度通过 105 题",
    shortLabel: "专家难度 105 题",
  },
  6: {
    kind: "challenge",
    difficulty: "expert",
    difficultyLabel: "专家",
    target: 120,
    label: "挑战模式 · 专家难度通过 120 题",
    shortLabel: "专家难度 120 题",
  },
  7: {
    kind: "challenge",
    difficulty: "expert",
    difficultyLabel: "专家",
    target: 150,
    label: "挑战模式 · 专家难度通过 150 题",
    shortLabel: "专家难度 150 题",
  },
  8: {
    kind: "any-perfect",
    label: "完美通关一次任意进阶",
    shortLabel: "完美通关任意进阶",
  },
};

export const TRIAL_TICKET_COSTS: Readonly<
  Record<number, number>
> = {
  1: 60,
  2: 80,
  3: 100,
  4: 120,
  5: 140,
  6: 160,
  7: 180,
  8: 200,
};

export interface TrialChallengeBestScores {
  standard: number;
  expert: number;
}

export type TrialAdvancementAccessKind =
  | "unavailable"
  | "mode-locked"
  | "locked"
  | "ticket-only"
  | "playable";

export interface TrialAdvancementAccess {
  level: number;
  modeEntryUnlocked: boolean;
  progressionUnlocked: boolean;
  thresholdMet: boolean;
  thresholdMetByChallenge: boolean;
  thresholdMetByClear: boolean;
  requirement: TrialGateRequirement | null;
  currentBest: number;
  ticketCost: number | null;
  kind: TrialAdvancementAccessKind;
  canPlayNormally: boolean;
  canBuyTicket: boolean;
}

export function trialModeEntryUnlocked(
  scores: TrialChallengeBestScores,
  debugUnlocked: boolean,
): boolean {
  return debugUnlocked || scores.standard >= TRIAL_ENTRY_GATE.target;
}

export function trialAdvancementAccess({
  level,
  persistedMaxUnlocked,
  completed,
  scores,
  debugUnlocked,
  availableMax = TRIAL_ADVANCEMENT_AVAILABLE_MAX,
  hasAnyPerfect = false,
}: {
  level: number;
  persistedMaxUnlocked: number;
  completed: boolean;
  scores: TrialChallengeBestScores;
  debugUnlocked: boolean;
  availableMax?: number;
  hasAnyPerfect?: boolean;
}): TrialAdvancementAccess {
  const normalizedLevel = Number.isFinite(level)
    ? Math.min(TRIAL_ADVANCEMENT_MAX, Math.max(0, Math.round(level)))
    : 0;
  if (normalizedLevel > availableMax) {
    return {
      level: normalizedLevel,
      modeEntryUnlocked: trialModeEntryUnlocked(scores, debugUnlocked),
      progressionUnlocked: false,
      thresholdMet: false,
      thresholdMetByChallenge: false,
      thresholdMetByClear: false,
      requirement: null,
      currentBest: 0,
      ticketCost: null,
      kind: "unavailable",
      canPlayNormally: false,
      canBuyTicket: false,
    };
  }

  const modeEntryUnlocked = trialModeEntryUnlocked(
    scores,
    debugUnlocked,
  );
  if (!modeEntryUnlocked) {
    return {
      level: normalizedLevel,
      modeEntryUnlocked: false,
      progressionUnlocked: false,
      thresholdMet: false,
      thresholdMetByChallenge: false,
      thresholdMetByClear: false,
      requirement: TRIAL_ENTRY_GATE,
      currentBest: scores.standard,
      ticketCost: null,
      kind: "mode-locked",
      canPlayNormally: false,
      canBuyTicket: false,
    };
  }

  const requirement =
    TRIAL_ADVANCEMENT_THRESHOLDS[normalizedLevel] ?? null;
  const currentBest =
    requirement && requirement.kind !== "any-perfect"
      ? scores[requirement.difficulty]
      : hasAnyPerfect
        ? 1
        : 0;
  const thresholdMetByChallenge = requirement
    ? requirement.kind === "any-perfect"
      ? Boolean(hasAnyPerfect)
      : currentBest >= requirement.target
    : true;
  const thresholdMetByClear = normalizedLevel >= 1 && completed;
  const thresholdMet =
    thresholdMetByChallenge || thresholdMetByClear;
  const progressionUnlocked =
    debugUnlocked || normalizedLevel <= persistedMaxUnlocked;
  const ticketCost =
    normalizedLevel >= 1
      ? (TRIAL_TICKET_COSTS[normalizedLevel] ?? null)
      : null;

  let kind: TrialAdvancementAccessKind;
  if (!progressionUnlocked) {
    kind = "locked";
  } else if (debugUnlocked || thresholdMet) {
    kind = "playable";
  } else {
    kind = "ticket-only";
  }

  return {
    level: normalizedLevel,
    modeEntryUnlocked: true,
    progressionUnlocked,
    thresholdMet,
    thresholdMetByChallenge,
    thresholdMetByClear,
    requirement,
    currentBest,
    ticketCost,
    kind,
    canPlayNormally: kind === "playable",
    canBuyTicket: kind === "ticket-only" && ticketCost !== null,
  };
}
