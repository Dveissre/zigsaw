import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import trialRuleDataJson from "../public/data/trial-rules.json";
import { GameData, type GameSettings } from "../src/game/data";
import { GameSession } from "../src/game/session";
import { buildTrialShareText } from "../src/game/share";
import {
  TRIAL_CHEQUY_DIRECTIONS,
  TRIAL_NORMAL_SECONDS,
  TrialSession,
  calculateTrialCrisReward,
  type TrialCard,
  type TrialSessionEvent,
} from "../src/game/trial";
import {
  IMPLEMENTED_TRIAL_KALPAS,
  TRIAL_KALPA_DEFINITIONS,
  chooseTrialKalpas,
  getTrialKalpa,
  isRuleAllowedByKalpas,
  kalpaExpandsToLevel3,
  kalpaHidesTimer,
  kalpaSampleTimeMultiplier,
  kalpaSynergyNotesForRule,
  sampleFlattenedUnit,
  type TrialKalpaId,
} from "../src/game/trial-kalpas";
import {
  chooseTrialStageRuleIds,
  type TrialRulesData,
} from "../src/game/trial-rules";

const trialRulesData =
  trialRuleDataJson as unknown as TrialRulesData;

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function createSyntheticData(): GameData {
  const symbols: Record<string, string> = {};
  for (let index = 0; index < 48; index += 1) {
    symbols[String(index + 1)] = String.fromCodePoint(
      0x4e00 + index,
    );
  }
  const chars: Record<string, number[][]> = {};
  const level1: string[] = [];
  let charCode = 0x6000;
  for (let length = 2; length <= 8; length += 1) {
    for (let index = 0; index < 24; index += 1) {
      const char = String.fromCodePoint(charCode++);
      const way = Array.from(
        { length },
        (_, offset) => ((index * 7 + offset * 5) % 48) + 1,
      );
      chars[char] = [way];
      level1.push(char);
    }
  }
  return new GameData(
    { symbols, chars },
    {
      levels: {
        一级: level1,
        二级: [],
        三级: [],
      },
    },
  );
}

function trialSettings(advancement: number): GameSettings {
  return {
    levels: [1, 2],
    partsLow: 2,
    partsHigh: 18,
    mode: "trial",
    count: 10,
    seconds: TRIAL_NORMAL_SECONDS,
    stageQuestions: 8,
    stageSize: 1500,
    stageShift: 300,
    exEnabled: true,
    includeSupplementaryChars: true,
    difficulty: "standard",
    trialAdvancement: advancement,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("trial kalpa registry", () => {
  it("registers all twelve kalpas with approved names and existing SVG assets", () => {
    const iconRoot = resolve(
      process.cwd(),
      "public/assets/trial-kalpas",
    );
    expect(TRIAL_KALPA_DEFINITIONS.map((k) => [k.id, k.name, k.english, k.icon])).toEqual([
      ["paragon", "完璧", "Paragon", "paragon.svg"],
      ["ablation", "烧蚀", "Ablation", "ablation.svg"],
      ["bis", "再演", "Bis", "bis.svg"],
      ["rubato", "散板", "Rubato", "rubato.svg"],
      ["chequy", "栅格", "Chequy", "chequy.svg"],
      ["scotoma", "暗点", "Scotoma", "scotoma.svg"],
      ["inland-water", "此境：鲸涛", "Inland: Spate", "inland-water.svg"],
      ["inland-herb", "此境：繁柯", "Inland: Bosque", "inland-herb.svg"],
      ["inland-mount", "此境：厚壤", "Inland: Glebe", "inland-mount.svg"],
      ["inland-people", "此境：众生", "Inland: Ruck", "inland-people.svg"],
      ["inland-speech", "此境：杂喧", "Inland: Bruit", "inland-speech.svg"],
      ["profundity", "渊深", "Profundity", "profundity.svg"],
    ]);
    for (const kalpa of TRIAL_KALPA_DEFINITIONS) {
      expect(existsSync(resolve(iconRoot, kalpa.icon))).toBe(true);
    }
    const implementedIds: TrialKalpaId[] = [
      "paragon",
      "ablation",
      "bis",
      "rubato",
      "chequy",
      "scotoma",
      "inland-water",
      "inland-herb",
      "inland-mount",
      "inland-people",
      "inland-speech",
      "profundity",
    ];
    expect(IMPLEMENTED_TRIAL_KALPAS.map((k) => k.id)).toEqual(
      implementedIds,
    );
    const groupCounts = new Map<string, number>();
    const inlandVariantCounts = new Map<string, number>();
    const rng = seededRandom(707);
    const draws = 8_000;
    for (let i = 0; i < draws; i += 1) {
      const picked = chooseTrialKalpas(1, rng);
      expect(picked).toHaveLength(1);
      expect(implementedIds).toContain(picked[0]);
      const groupKey = picked[0].startsWith("inland-")
        ? "inland"
        : picked[0];
      groupCounts.set(groupKey, (groupCounts.get(groupKey) ?? 0) + 1);
      if (picked[0].startsWith("inland-")) {
        inlandVariantCounts.set(
          picked[0],
          (inlandVariantCounts.get(picked[0]) ?? 0) + 1,
        );
      }
    }
    // 8 equal-weight groups (7 singletons + 1 inland family) => ~1/8 (12.5%) each.
    expect([...groupCounts.keys()].sort()).toEqual([
      "ablation",
      "bis",
      "chequy",
      "inland",
      "paragon",
      "profundity",
      "rubato",
      "scotoma",
    ]);
    for (const count of groupCounts.values()) {
      expect(count / draws).toBeGreaterThan(0.1);
      expect(count / draws).toBeLessThan(0.155);
    }
    expect(inlandVariantCounts.size).toBe(5);
  });

  it("applies family deduplication, rule exclusions, and paragon synergy notes", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const drawn = chooseTrialKalpas(3, seededRandom(seed), {
        includeUnimplemented: true,
      });
      expect(new Set(drawn).size).toBe(3);
      const inlandCount = drawn.filter((id) => id.startsWith("inland-")).length;
      expect(inlandCount).toBeLessThanOrEqual(1);
    }

    expect(
      isRuleAllowedByKalpas(["scotoma"], trialRulesData.rules.myopia),
    ).toBe(false);
    expect(
      isRuleAllowedByKalpas(["scotoma"], trialRulesData.rules.aphantasia),
    ).toBe(false);
    expect(
      isRuleAllowedByKalpas(["scotoma"], trialRulesData.rules.zoetrope),
    ).toBe(false);
    expect(
      isRuleAllowedByKalpas(["scotoma"], trialRulesData.rules.presto),
    ).toBe(true);

    expect(
      isRuleAllowedByKalpas(["chequy"], trialRulesData.rules.myopia),
    ).toBe(false);
    expect(
      isRuleAllowedByKalpas(["chequy"], trialRulesData.rules.aphantasia),
    ).toBe(false);
    expect(
      isRuleAllowedByKalpas(["chequy"], trialRulesData.rules.zoetrope),
    ).toBe(false);
    expect(
      isRuleAllowedByKalpas(["chequy"], trialRulesData.rules.presto),
    ).toBe(true);

    for (const element of ["water", "herb", "mount", "people", "speech"] as const) {
      const inlandId = `inland-${element}` as TrialKalpaId;
      expect(
        isRuleAllowedByKalpas([inlandId], trialRulesData.rules[`byland-${element}`]),
      ).toBe(false);
      expect(
        isRuleAllowedByKalpas([inlandId], trialRulesData.rules[`outland-${element}`]),
      ).toBe(false);
      const other = element === "water" ? "herb" : "water";
      expect(
        isRuleAllowedByKalpas([inlandId], trialRulesData.rules[`byland-${other}`]),
      ).toBe(true);
      expect(
        isRuleAllowedByKalpas([inlandId], trialRulesData.rules[`outland-${other}`]),
      ).toBe(true);
      expect(
        isRuleAllowedByKalpas([inlandId], trialRulesData.rules.reschedule),
      ).toBe(true);
    }

    expect(
      kalpaSynergyNotesForRule(["paragon"], trialRulesData.rules.reschedule),
    ).toEqual(["受劫灰「完璧」影响：暂停扣除 30 秒。"]);
    expect(
      kalpaSynergyNotesForRule(["paragon"], trialRulesData.rules.unrestricted),
    ).toEqual([]);
    expect(
      kalpaSynergyNotesForRule(["ablation"], trialRulesData.rules.reschedule),
    ).toEqual([]);
    expect(
      kalpaSynergyNotesForRule(["rubato"], trialRulesData.rules.reschedule),
    ).toEqual([]);
    expect(
      isRuleAllowedByKalpas(["profundity"], trialRulesData.rules.selcouth),
    ).toBe(false);
    expect(
      kalpaSynergyNotesForRule(["profundity"], trialRulesData.rules.gestalt),
    ).toEqual(["本制限不受劫灰「渊深」影响。"]);
    expect(
      kalpaSynergyNotesForRule(["profundity"], trialRulesData.rules.hallraum),
    ).toEqual(["本制限不受劫灰「渊深」影响。"]);
    expect(
      kalpaSynergyNotesForRule(["profundity"], trialRulesData.rules.composition),
    ).toEqual([]);
    expect(
      kalpaSynergyNotesForRule(["profundity"], trialRulesData.rules.wildcard),
    ).toEqual([]);
  });
});

describe("trial kalpa lifecycle and paragon mechanics", () => {
  it("enters kalpa-intro on advancement 5 in preview mode, supports debug override, and respects rule exclusions", () => {
    const data = createSyntheticData();
    const events: TrialSessionEvent[] = [];
    const previewSession = new TrialSession(
      data,
      trialSettings(5),
      (_state, event) => events.push(event),
      seededRandom(11),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true },
    );
    expect(previewSession.state.phase).toBe("kalpa-intro");
    expect(previewSession.state.kalpaIds).toHaveLength(1);
    const drawnKalpa = previewSession.state.kalpaIds[0];
    expect([
      "paragon",
      "ablation",
      "bis",
      "rubato",
      "chequy",
      "scotoma",
      "inland-water",
      "inland-herb",
      "inland-mount",
      "inland-people",
      "inland-speech",
      "profundity",
    ]).toContain(drawnKalpa);
    expect(previewSession.state.forcedKalpaId).toBeNull();

    const overrideTarget: TrialKalpaId =
      drawnKalpa === "profundity" ? "paragon" : "profundity";
    previewSession.setKalpaOverride(overrideTarget);
    expect(previewSession.state.kalpaIds).toEqual([overrideTarget]);
    expect(previewSession.state.forcedKalpaId).toBe(overrideTarget);
    expect(events.at(-1)).toBe("kalpa");

    previewSession.setKalpaOverride(null);
    expect(previewSession.state.kalpaIds).toEqual([drawnKalpa]);
    expect(previewSession.state.forcedKalpaId).toBeNull();

    previewSession.proceedFromKalpaIntro();
    expect(previewSession.state.phase).toBe("stage-intro");
    expect(previewSession.state.stage).toBe(1);

    const releaseSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(11),
      true,
      () => {},
      null,
      trialRulesData,
    );
    expect(releaseSession.state.phase).toBe("stage-intro");
    expect(releaseSession.state.kalpaIds).toEqual([]);

    const levelFourPreview = new TrialSession(
      data,
      trialSettings(4),
      () => {},
      seededRandom(11),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true },
    );
    expect(levelFourPreview.state.phase).toBe("stage-intro");
    expect(levelFourPreview.state.kalpaIds).toEqual([]);
    expect(
      calculateTrialCrisReward({
        advancement: 5,
        clearedStages: 7,
        cleared: true,
        perfect: false,
      }),
    ).toBe(320);
    expect(
      calculateTrialCrisReward({
        advancement: 5,
        clearedStages: 7,
        cleared: true,
        perfect: true,
      }),
    ).toBe(384);
  });

  it("deducts 3 seconds per wrong answer on normal and boss questions and triggers miss when exhausted", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(19),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["paragon"] as TrialKalpaId[] },
    );
    session.proceedFromKalpaIntro();
    session.beginStage();
    expect(session.state.remaining).toBe(30);
    expect(session.state.wrongPenaltySerial).toBe(0);

    session.setDraft("错");
    session.submit();
    expect(session.state.feedback).toBe("wrong");
    expect(session.state.remaining).toBe(27);
    expect(session.state.wrongPenaltySerial).toBe(1);
    expect(session.state.revealing).toBe(false);

    vi.advanceTimersByTime(25_000);
    expect(session.state.remaining).toBe(2);
    session.setDraft("错");
    session.submit();
    expect(session.state.remaining).toBe(0);
    expect(session.state.revealing).toBe(true);
    expect(session.state.feedback).toBe("wrong");
    expect(session.state.wrongPenaltySerial).toBe(2);
    expect(session.state.history.length).toBe(1);
    expect(session.state.history[0].ok).toBe(false);

    // Advance through remaining normal questions to verify boss wrong penalty.
    session.continueAfterMiss();
    while (session.state.phase === "playing") {
      const answer = session.state.current!.char;
      session.setDraft(answer);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(session.state.phase).toBe("boss");
    const bossBefore = session.state.remaining;
    const serialBefore = session.state.wrongPenaltySerial;
    session.setDraft("错");
    session.submit();
    expect(session.state.feedback).toBe("wrong");
    expect(session.state.remaining).toBe(bossBefore - 3);
    expect(session.state.wrongPenaltySerial).toBe(serialBefore + 1);
    session.destroy();
  });

  it("cuts three quarters on normal pause and deducts 30 seconds on reschedule pause", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(23),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["paragon"] as TrialKalpaId[] },
    );
    session.proceedFromKalpaIntro();
    session.beginStage();
    expect(session.state.remaining).toBe(30);

    session.togglePause();
    expect(session.state.paused).toBe(true);
    expect(session.state.remaining).toBe(8);
    session.togglePause();
    expect(session.state.paused).toBe(false);
    session.destroy();

    const rescheduleSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(29),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["paragon"] as TrialKalpaId[] },
    );
    rescheduleSession.proceedFromKalpaIntro();
    rescheduleSession.setRuleOverride("reschedule");
    rescheduleSession.beginStage();
    const initialBudget = rescheduleSession.state.remaining;
    expect(initialBudget).toBe(77);

    rescheduleSession.togglePause();
    expect(rescheduleSession.state.paused).toBe(true);
    expect(rescheduleSession.state.remaining).toBe(initialBudget - 30);

    rescheduleSession.togglePause();
    rescheduleSession.setDraft("错");
    rescheduleSession.submit();
    expect(rescheduleSession.state.remaining).toBe(initialBudget - 33);

    // Answering correctly adds +5s to the penalized shared budget and carries over to Q2.
    const answer = rescheduleSession.state.current!.char;
    rescheduleSession.setDraft(answer);
    rescheduleSession.submit();
    vi.advanceTimersByTime(1_000);
    expect(rescheduleSession.state.questionInStage).toBe(2);
    expect(rescheduleSession.state.remaining).toBe(initialBudget - 28);
    rescheduleSession.destroy();
  });
});

describe("rubato kalpa mechanics", () => {
  it("uses a symmetric flattened -30%..0% distribution with -15% mean and hides the timer", () => {
    expect(kalpaHidesTimer(["rubato"])).toBe(true);
    expect(kalpaHidesTimer(["paragon"])).toBe(false);
    expect(kalpaHidesTimer(["ablation"])).toBe(false);

    expect(sampleFlattenedUnit(0)).toBeCloseTo(0, 12);
    expect(sampleFlattenedUnit(0.5)).toBeCloseTo(0.5, 12);
    expect(sampleFlattenedUnit(1)).toBeCloseTo(1, 12);
    for (const u of [0.05, 0.2, 0.37, 0.49]) {
      expect(sampleFlattenedUnit(u) + sampleFlattenedUnit(1 - u)).toBeCloseTo(
        1,
        12,
      );
    }

    const rng = seededRandom(2026);
    const samples = 20_000;
    let sum = 0;
    let sumSqUnit = 0;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < samples; i += 1) {
      const mult = kalpaSampleTimeMultiplier(["rubato"], rng);
      min = Math.min(min, mult);
      max = Math.max(max, mult);
      sum += mult;
      const unit = (mult - 0.7) / 0.3;
      sumSqUnit += (unit - 0.5) ** 2;
    }
    const mean = sum / samples;
    const unitStd = Math.sqrt(sumSqUnit / samples);
    expect(min).toBeGreaterThanOrEqual(0.7);
    expect(max).toBeLessThanOrEqual(1);
    expect(mean).toBeCloseTo(0.85, 2);
    // Theoretical SD of the flattened distribution is 0.25 (wider than truncated normal ~0.167).
    expect(unitStd).toBeGreaterThan(0.235);
    expect(unitStd).toBeLessThan(0.265);
  });

  it("multiplies Rubato fluctuation with 1-star advancement time reduction and rolls Reschedule once per stage", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();

    const lowSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      () => 0,
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["rubato"] as TrialKalpaId[] },
    );
    lowSession.proceedFromKalpaIntro();
    lowSession.beginStage();
    // Stage 1 unrestricted (0-star -> advancement 1.0) * Rubato 0.70 = 21s.
    expect(lowSession.state.timeLimit).toBe(21);
    expect(lowSession.state.remaining).toBe(21);
    lowSession.destroy();

    const midSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      () => 0.5,
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["rubato"] as TrialKalpaId[] },
    );
    midSession.proceedFromKalpaIntro();
    // 1-star rule: advancement 0.85 * Rubato 0.85 -> 30 * 0.7225 = 21.675 -> 22s.
    midSession.setRuleOverride("presto");
    midSession.beginStage();
    expect(midSession.state.timeLimit).toBe(
      Math.round(30 * trialRulesData.rules.presto.timing.normalMultiplier * 0.85 * 0.85),
    );
    midSession.destroy();

    // Reschedule: rolls once per stage (should stay stable across Q1 -> Q2 even with varying RNG).
    const rescheduleSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(91),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["rubato"] as TrialKalpaId[] },
    );
    rescheduleSession.proceedFromKalpaIntro();
    rescheduleSession.setRuleOverride("reschedule");
    rescheduleSession.beginStage();
    const rolledBudget = rescheduleSession.state.timeLimit;
    expect(rolledBudget).toBeGreaterThanOrEqual(Math.round(90 * 0.85 * 0.7));
    expect(rolledBudget).toBeLessThanOrEqual(Math.round(90 * 0.85 * 1));

    vi.advanceTimersByTime(10_000);
    const answer = rescheduleSession.state.current!.char;
    rescheduleSession.setDraft(answer);
    rescheduleSession.submit();
    vi.advanceTimersByTime(1_000);
    expect(rescheduleSession.state.questionInStage).toBe(2);
    expect(rescheduleSession.state.timeLimit).toBe(rolledBudget);
    expect(rescheduleSession.state.remaining).toBe(
      Math.min(rolledBudget, rolledBudget - 10 + 5),
    );
    rescheduleSession.destroy();
  });
});

describe("ablation kalpa mechanics", () => {
  it("reduces all subsequent normal and boss question times by 5s per skip with a 5s floor", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(37),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["ablation"] as TrialKalpaId[] },
    );
    session.state.skipsRemaining = 8;
    session.proceedFromKalpaIntro();
    session.beginStage();
    expect(session.state.timeLimit).toBe(30);

    session.skipQuestion();
    expect(session.state.skipsUsed).toBe(1);
    expect(session.state.timeLimit).toBe(25);
    expect(session.state.remaining).toBe(25);

    session.skipQuestion();
    expect(session.state.timeLimit).toBe(20);

    // Revive with skip also counts toward Ablation.
    session.surrender();
    expect(session.state.revealing).toBe(true);
    session.reviveWithSkip();
    expect(session.state.skipsUsed).toBe(3);
    expect(session.state.timeLimit).toBe(15);

    // Skipping past 5s floor clamps at 5s.
    session.skipQuestion(); // 4 skips -> 10s
    session.skipQuestion(); // 5 skips -> 5s
    expect(session.state.timeLimit).toBe(5);
    session.skipQuestion(); // 6 skips -> still 5s floor
    expect(session.state.timeLimit).toBe(5);
    expect(session.state.remaining).toBe(5);

    // Boss question also inherits cumulative skip penalty (90 - 6*5 = 60s).
    while (session.state.phase === "playing") {
      const answer = session.state.current!.char;
      session.setDraft(answer);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(session.state.phase).toBe("boss");
    expect(session.state.timeLimit).toBe(60);
    expect(session.state.remaining).toBe(60);
    session.destroy();
  });

  it("deducts 5s immediately on Reschedule skip, lowers its cap, affects later stages, and respects the 5s floor", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(41),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["ablation"] as TrialKalpaId[] },
    );
    session.state.skipsRemaining = 6;
    session.proceedFromKalpaIntro();
    session.setRuleOverride("reschedule");
    session.beginStage();
    expect(session.state.timeLimit).toBe(77);
    expect(session.state.remaining).toBe(77);

    // Spend 10s (67s left), then skip -> on-the-spot -5s => 62s left, cap drops to 72s.
    vi.advanceTimersByTime(10_000);
    session.skipQuestion();
    expect(session.state.timeLimit).toBe(72);
    expect(session.state.remaining).toBe(62);

    // Floor check near 5s: advance until 7s left, skip -> floors at 5s.
    vi.advanceTimersByTime(55_000);
    expect(session.state.remaining).toBe(7);
    session.skipQuestion();
    expect(session.state.timeLimit).toBe(67);
    expect(session.state.remaining).toBe(5);

    // Already below 5s (3s left): skip must not heal back up to 5s or insta-kill.
    vi.advanceTimersByTime(2_000);
    expect(session.state.remaining).toBe(3);
    session.skipQuestion();
    expect(session.state.timeLimit).toBe(62);
    expect(session.state.remaining).toBe(3);

    // Verify skipping carries over to subsequent stages.
    const nextStageSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(43),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["ablation"] as TrialKalpaId[] },
    );
    nextStageSession.proceedFromKalpaIntro();
    nextStageSession.setRuleOverride("reschedule");
    nextStageSession.beginStage();
    nextStageSession.skipQuestion(); // 1 skip used -> 72s cap & remaining
    expect(nextStageSession.state.timeLimit).toBe(72);
    expect(nextStageSession.state.remaining).toBe(72);

    // Clear stage 1 to enter stage 2.
    while (nextStageSession.state.phase === "playing") {
      const answer = nextStageSession.state.current!.char;
      nextStageSession.setDraft(answer);
      nextStageSession.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(nextStageSession.state.phase).toBe("boss");
    for (const answer of nextStageSession.state.boss!.expectedAnswers) {
      nextStageSession.setDraft(answer);
      nextStageSession.submit();
    }
    vi.advanceTimersByTime(2_000);
    expect(nextStageSession.state.phase).toBe("stage-intro");
    expect(nextStageSession.state.stage).toBe(2);
    nextStageSession.setRuleOverride("unrestricted");
    nextStageSession.beginStage();
    expect(nextStageSession.state.timeLimit).toBe(25);
    expect(nextStageSession.state.remaining).toBe(25);

    session.destroy();
    nextStageSession.destroy();
  });
});

describe("scotoma and chequy kalpa mechanics", () => {
  it("obscures 1 card after 3s of active time on normal and boss questions and exempts wildcard and inherited cards", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(53),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["scotoma"] as TrialKalpaId[] },
    );
    for (let seed = 1; seed <= 30; seed += 1) {
      const stageIds = chooseTrialStageRuleIds(
        trialRulesData,
        seededRandom(seed),
        {
          testPreview: true,
          allowRule: (rule) =>
            isRuleAllowedByKalpas(["scotoma"], rule),
        },
      );
      expect(stageIds).not.toContain("myopia");
      expect(stageIds).not.toContain("aphantasia");
      expect(stageIds).not.toContain("zoetrope");
    }

    session.proceedFromKalpaIntro();
    session.beginStage();
    const normalScheduled = session.state.current!.displayCards.filter(
      (card) => card.obscuredAtMs === 3000,
    );
    expect(normalScheduled).toHaveLength(1);
    expect(normalScheduled[0].obscured).toBe(false);

    vi.advanceTimersByTime(2_600);
    expect(normalScheduled[0].obscured).toBe(false);

    // Pause freezes active elapsed time; 5s paused must not obscure.
    session.togglePause();
    vi.advanceTimersByTime(5_000);
    expect(normalScheduled[0].obscured).toBe(false);

    session.togglePause();
    vi.advanceTimersByTime(600);
    expect(normalScheduled[0].obscured).toBe(true);

    // Clear normal questions and verify BOSS also obscures only 1 card after 3s.
    while (session.state.phase === "playing") {
      const answer = session.state.current!.char;
      session.setDraft(answer);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(session.state.phase).toBe("boss");
    const bossScheduled = session.state.boss!.initialCards.filter(
      (card) => card.obscuredAtMs === 3000,
    );
    expect(bossScheduled).toHaveLength(1);
    expect(bossScheduled[0].obscured).toBe(false);
    vi.advanceTimersByTime(3_200);
    expect(
      session.state.boss!.initialCards.filter((card) => card.obscured),
    ).toHaveLength(1);

    // Wildcard exemption check across multiple skips.
    const wildcardSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(59),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["scotoma"] as TrialKalpaId[] },
    );
    wildcardSession.state.skipsRemaining = 10;
    wildcardSession.proceedFromKalpaIntro();
    wildcardSession.setRuleOverride("wildcard");
    wildcardSession.beginStage();
    for (let step = 0; step < 6; step += 1) {
      const cards = wildcardSession.state.current!.displayCards;
      const targets = cards.filter((card) => card.obscuredAtMs === 3000);
      expect(targets).toHaveLength(1);
      expect(targets[0].source).not.toBe("wildcard");
      expect(targets[0].displayMode).not.toBe("wildcard");
      wildcardSession.skipQuestion();
    }

    // Inherited card exemption check (using scheduleObscuration helper via Hallraum-like cards).
    const mockInheritedCards: TrialCard[] = [
      { uid: 1, symbolId: 1, source: "inherited", obscured: true, displayMode: "obscured" },
      { uid: 2, symbolId: 2, source: "wildcard", displayMode: "wildcard" },
      { uid: 3, symbolId: 3, source: "answer" },
    ];
    (
      session as unknown as {
        scheduleObscuration: (kind: "normal" | "boss", cards: TrialCard[]) => void;
      }
    ).scheduleObscuration("normal", mockInheritedCards);
    expect(mockInheritedCards[0].obscuredAtMs).toBeUndefined();
    expect(mockInheritedCards[1].obscuredAtMs).toBeUndefined();
    expect(mockInheritedCards[2].obscuredAtMs).toBe(3000);

    session.destroy();
    wildcardSession.destroy();
  });

  it("masks exactly 1 non-special card per normal and boss question with an 8-way moving chequy direction", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const seenDirections = new Set<string>();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(67),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["chequy"] as TrialKalpaId[] },
    );
    for (let seed = 1; seed <= 30; seed += 1) {
      const stageIds = chooseTrialStageRuleIds(
        trialRulesData,
        seededRandom(seed),
        {
          testPreview: true,
          allowRule: (rule) =>
            isRuleAllowedByKalpas(["chequy"], rule),
        },
      );
      expect(stageIds).not.toContain("myopia");
      expect(stageIds).not.toContain("aphantasia");
      expect(stageIds).not.toContain("zoetrope");
    }

    session.state.skipsRemaining = 40;
    session.proceedFromKalpaIntro();
    session.beginStage();
    for (let step = 0; step < 32; step += 1) {
      const masked = session.state.current!.displayCards.filter(
        (card) => card.chequyDirection !== undefined,
      );
      expect(masked).toHaveLength(1);
      expect(TRIAL_CHEQUY_DIRECTIONS).toContain(masked[0].chequyDirection);
      seenDirections.add(masked[0].chequyDirection!);
      session.skipQuestion();
    }
    expect(seenDirections.size).toBeGreaterThanOrEqual(6);

    while (session.state.phase === "playing") {
      const answer = session.state.current!.char;
      session.setDraft(answer);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(session.state.phase).toBe("boss");
    const bossMasked = session.state.boss!.initialCards.filter(
      (card) => card.chequyDirection !== undefined,
    );
    expect(bossMasked).toHaveLength(1);
    expect(TRIAL_CHEQUY_DIRECTIONS).toContain(bossMasked[0].chequyDirection);

    // Wildcard & inherited exemption check.
    const wildcardSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(73),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["chequy"] as TrialKalpaId[] },
    );
    wildcardSession.state.skipsRemaining = 10;
    wildcardSession.proceedFromKalpaIntro();
    wildcardSession.setRuleOverride("wildcard");
    wildcardSession.beginStage();
    for (let step = 0; step < 6; step += 1) {
      const masked = wildcardSession.state.current!.displayCards.filter(
        (card) => card.chequyDirection !== undefined,
      );
      expect(masked).toHaveLength(1);
      expect(masked[0].source).not.toBe("wildcard");
      expect(masked[0].displayMode).not.toBe("wildcard");
      wildcardSession.skipQuestion();
    }

    const mockMixedCards: TrialCard[] = [
      { uid: 1, symbolId: 1, source: "inherited", obscured: true, displayMode: "obscured" },
      { uid: 2, symbolId: 2, source: "wildcard", displayMode: "wildcard" },
      { uid: 3, symbolId: 3, source: "answer" },
    ];
    (
      session as unknown as {
        scheduleObscuration: (kind: "normal" | "boss", cards: TrialCard[]) => void;
      }
    ).scheduleObscuration("normal", mockMixedCards);
    expect(mockMixedCards[0].chequyDirection).toBeUndefined();
    expect(mockMixedCards[1].chequyDirection).toBeUndefined();
    expect(TRIAL_CHEQUY_DIRECTIONS).toContain(mockMixedCards[2].chequyDirection);

    session.destroy();
    wildcardSession.destroy();
  });
});

function createInlandTestData(): GameData {
  // Symbol 1 = "氵", Symbol 31 = "雨" (both in water category ["水", "氵", "冫", "雨"]).
  // Symbol 2 = "木" (attachable -> "沐" = [1, 2]), Symbol 32 = "相" (attachable -> "霜" = [31, 32]).
  // Symbol 33 = "隶" (a component itself, decomposed as [1, 34]) must NEVER be chosen as an attached composite!
  // Symbols 3..30 are neutral non-attachable components.
  const symbols: Record<string, string> = {
    "1": "氵",
    "2": "木",
    "31": "雨",
    "32": "相",
    "33": "隶",
    "34": "彐",
  };
  for (let id = 3; id <= 30; id += 1) {
    symbols[String(id)] = String.fromCodePoint(0x4e10 + id);
  }
  const chars: Record<string, number[][]> = {
    沐: [[1, 2]],
    霜: [[31, 32]],
    隶: [[1, 34]],
  };
  const level1: string[] = [];
  let charCode = 0x6400;
  // Create 20 attachable 3-part chars containing symbol 2 ("木") and never symbol 1 ("氵").
  for (let index = 0; index < 20; index += 1) {
    const char = String.fromCodePoint(charCode++);
    chars[char] = [[2, 3 + (index % 10), 14 + (index % 10)]];
    level1.push(char);
  }
  // Create 10 4-part chars containing symbol 2 ("木") for boss combinations (6-8 total parts).
  for (let index = 0; index < 10; index += 1) {
    const char = String.fromCodePoint(charCode++);
    chars[char] = [[2, 4 + (index % 8), 13 + (index % 8), 22 + (index % 8)]];
    level1.push(char);
  }
  return new GameData(
    { symbols, chars },
    {
      levels: {
        一级: level1,
        二级: [],
        三级: [],
      },
    },
  );
}

describe("inland kalpa family mechanics", () => {
  it("attaches once on attachable normal stages at ~50% rate, 100% on attachable boss, skips stages containing the interference component, and targets ordinary cards only", () => {
    vi.useFakeTimers();
    const data = createInlandTestData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(909),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["inland-water"] as TrialKalpaId[] },
    );
    session.state.skipsRemaining = 40;
    session.proceedFromKalpaIntro();
    session.beginStage();

    // Verify normal live session questions never attach > 1 card and submitting original answer works.
    let sawAttached = false;
    for (let i = 0; i < 16; i += 1) {
      const cards = session.state.current!.displayCards;
      const attachedCards = cards.filter(
        (card) => card.displayMode === "attached",
      );
      expect(attachedCards.length).toBeLessThanOrEqual(1);
      if (attachedCards.length === 1) {
        sawAttached = true;
        expect(attachedCards[0].displayGlyph).toBe("沐");
        expect(attachedCards[0].symbolId).toBe(2);
        expect(attachedCards[0].attachedComponents).toEqual([1]);
        const answerWithAttached = session.state.current!.char;
        session.setDraft(answerWithAttached);
        session.submit();
        expect(session.state.feedback).toBe("correct");
        vi.advanceTimersByTime(1_000);
        break;
      }
      session.skipQuestion();
    }
    expect(sawAttached).toBe(true);

    // Advance to BOSS and verify 100% attachment across 10 boss skips.
    while (session.state.phase === "playing") {
      session.setDraft(session.state.current!.char);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(session.state.phase).toBe("boss");
    for (let i = 0; i < 10; i += 1) {
      const bossAttached = session.state.boss!.initialCards.filter(
        (card) => card.displayMode === "attached",
      );
      expect(bossAttached).toHaveLength(1);
      expect(bossAttached[0].displayGlyph).toBe("沐");
      expect(bossAttached[0].symbolId).toBe(2);
      expect(bossAttached[0].attachedComponents).toEqual([1]);
      session.skipQuestion();
    }

    const applyInland = (
      session as unknown as {
        applyKalpaAttachments: (
          kind: "normal" | "boss",
          cards: TrialCard[],
          answerWays: readonly (readonly number[])[],
        ) => void;
      }
    ).applyKalpaAttachments.bind(session);

    // Empirical 60% rate check on attachable normal stages, across multiple category members.
    let attachedNormalCount = 0;
    const seenGlyphs = new Set<string>();
    const normalTrials = 400;
    for (let i = 0; i < normalTrials; i += 1) {
      const cards: TrialCard[] = [
        { uid: 1, symbolId: 2, source: "answer" },
        { uid: 2, symbolId: 32, source: "answer" },
        { uid: 3, symbolId: 6, source: "answer" },
      ];
      applyInland("normal", cards, [[2, 32, 6]]);
      const attached = cards.filter((c) => c.displayMode === "attached");
      expect(attached.length).toBeLessThanOrEqual(1);
      if (attached.length === 1) {
        attachedNormalCount += 1;
        seenGlyphs.add(attached[0].displayGlyph!);
        expect(["沐", "霜"]).toContain(attached[0].displayGlyph);
      }
    }
    const normalRate = attachedNormalCount / normalTrials;
    expect(normalRate).toBeGreaterThan(0.5);
    expect(normalRate).toBeLessThan(0.7);
    expect([...seenGlyphs].sort()).toEqual(["沐", "霜"]);

    // Must NOT attach if the stage already contains ANY member of the interference category (e.g. "氵" or "雨").
    const cardsWithWater: TrialCard[] = [
      { uid: 1, symbolId: 1, source: "answer" },
      { uid: 2, symbolId: 2, source: "answer" },
      { uid: 3, symbolId: 5, source: "answer" },
    ];
    applyInland("boss", cardsWithWater, [[1, 2, 5]]);
    expect(
      cardsWithWater.some((card) => card.displayMode === "attached"),
    ).toBe(false);

    const cardsWithRain: TrialCard[] = [
      { uid: 1, symbolId: 31, source: "answer" },
      { uid: 2, symbolId: 2, source: "answer" },
      { uid: 3, symbolId: 5, source: "answer" },
    ];
    applyInland("boss", cardsWithRain, [[31, 2, 5]]);
    expect(
      cardsWithRain.some((card) => card.displayMode === "attached"),
    ).toBe(false);

    // Must NOT form a composite glyph that is itself a component (e.g. "彐" + "氵" = "隶", where "隶" is a component).
    const cardsWithComponentCompositeOnly: TrialCard[] = [
      { uid: 1, symbolId: 34, source: "answer" },
      { uid: 2, symbolId: 5, source: "answer" },
      { uid: 3, symbolId: 6, source: "answer" },
    ];
    applyInland("boss", cardsWithComponentCompositeOnly, [[34, 5, 6]]);
    expect(
      cardsWithComponentCompositeOnly.some(
        (card) => card.displayMode === "attached",
      ),
    ).toBe(false);

    // Must ONLY target ordinary component cards (exempt wildcard, inherited, decoy, compound, negative, quantity, already-attached).
    const specialOnlyCards: TrialCard[] = [
      { uid: 10, symbolId: 2, source: "wildcard", displayMode: "wildcard" },
      { uid: 11, symbolId: 2, source: "inherited", obscured: true, displayMode: "obscured" },
      { uid: 12, symbolId: 2, source: "decoy", mustIgnore: true },
      { uid: 13, symbolId: 2, source: "answer", displayMode: "compound", displayGlyph: "林", components: [2, 2] },
      { uid: 14, symbolId: 2, source: "answer", displayMode: "negative" },
      { uid: 15, symbolId: 2, source: "answer", displayMode: "quantity", quantity: 2, remainingQuantity: 2 },
      { uid: 16, symbolId: 2, source: "answer", displayMode: "attached", displayGlyph: "林", attachedComponents: [2] },
    ];
    applyInland("boss", specialOnlyCards, [[2, 5, 6]]);
    expect(specialOnlyCards[0].displayGlyph).toBeUndefined();
    expect(specialOnlyCards[1].displayGlyph).toBeUndefined();
    expect(specialOnlyCards[2].displayGlyph).toBeUndefined();
    expect(specialOnlyCards[3].displayMode).toBe("compound");
    expect(specialOnlyCards[4].displayMode).toBe("negative");
    expect(specialOnlyCards[5].displayMode).toBe("quantity");
    expect(specialOnlyCards[6].displayGlyph).toBe("林");

    // Adding one ordinary attachable card alongside special cards attaches ONLY to that ordinary card.
    const mixedCards: TrialCard[] = [
      ...specialOnlyCards.map((card) => ({ ...card })),
      { uid: 17, symbolId: 2, source: "answer" },
    ];
    applyInland("boss", mixedCards, [[2, 5, 6]]);
    expect(mixedCards[7].displayMode).toBe("attached");
    expect(mixedCards[7].displayGlyph).toBe("沐");
    expect(mixedCards[7].attachedComponents).toEqual([1]);

    // Same-source exclusion check in chooseTrialStageRuleIds for all 5 Inland variants.
    for (const element of ["water", "herb", "mount", "people", "speech"] as const) {
      const inlandId = `inland-${element}` as TrialKalpaId;
      for (let seed = 1; seed <= 25; seed += 1) {
        const stageIds = chooseTrialStageRuleIds(
          trialRulesData,
          seededRandom(seed),
          {
            testPreview: true,
            allowRule: (rule) => isRuleAllowedByKalpas([inlandId], rule),
          },
        );
        expect(stageIds).not.toContain(`byland-${element}`);
        expect(stageIds).not.toContain(`outland-${element}`);
      }
    }

    session.destroy();
  });
});

describe("bis kalpa mechanics", () => {
  it("runs two consecutive bosses per stage, preserves Reschedule total budget, and supports skip/revive on each boss", () => {
    vi.useFakeTimers();
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(131),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["bis"] as TrialKalpaId[] },
    );
    expect(session.state.bossesPerStage).toBe(2);
    session.state.skipsRemaining = 4;
    session.proceedFromKalpaIntro();
    session.beginStage();

    // Clear all 8 normal questions.
    while (session.state.phase === "playing") {
      session.setDraft(session.state.current!.char);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(session.state.phase).toBe("boss");
    expect(session.state.bossIndexInStage).toBe(1);
    expect(session.state.questionInStage).toBe(9);

    // Skipping on BOSS #1 keeps bossIndexInStage === 1.
    session.skipQuestion();
    expect(session.state.phase).toBe("boss");
    expect(session.state.bossIndexInStage).toBe(1);
    expect(session.state.questionInStage).toBe(9);

    // Clear BOSS #1 -> advances to BOSS #2 (not Stage 2 yet!).
    for (const answer of session.state.boss!.expectedAnswers) {
      session.setDraft(answer);
      session.submit();
    }
    vi.advanceTimersByTime(1_500);
    expect(session.state.phase).toBe("boss");
    expect(session.state.stage).toBe(1);
    expect(session.state.bossIndexInStage).toBe(2);
    expect(session.state.questionInStage).toBe(10);

    // Revive with skip on BOSS #2 pops slot 10 and stays at BOSS #2.
    session.surrender();
    expect(session.state.revealing).toBe(true);
    expect(session.state.history.at(-1)?.slot).toBe(10);
    session.reviveWithSkip();
    expect(session.state.phase).toBe("boss");
    expect(session.state.bossIndexInStage).toBe(2);
    expect(session.state.questionInStage).toBe(10);

    // Clear BOSS #2 -> advances to Stage 2 intro!
    for (const answer of session.state.boss!.expectedAnswers) {
      session.setDraft(answer);
      session.submit();
    }
    vi.advanceTimersByTime(1_500);
    expect(session.state.phase).toBe("stage-intro");
    expect(session.state.stage).toBe(2);
    expect(session.state.bossIndexInStage).toBe(0);
    const stage1BossHistory = session.state.history.filter(
      (item) => item.stage === 1 && item.kind === "boss",
    );
    expect(stage1BossHistory.map((item) => item.slot)).toEqual([9, 10]);

    // Verify share text includes two purple boss squares for the cleared Bis stage.
    const shareText = buildTrialShareText({
      advancement: 5,
      title: "雾径得津",
      correctCount: 10,
      reachedStage: 1,
      stageName: "第一幕",
      ruleName: "无制限",
      kalpaNames: ["再演"],
      history: session.state.history.map((item) => ({
        ok: item.ok,
        kind: item.kind,
        stage: item.stage,
        level: 1,
      })),
    });
    expect(shareText).toContain("🌑 劫灰「再演」");
    expect(shareText).toContain("🟪🟪");

    // Reschedule + Bis: total shared budget stays 77s (unchanged) across both bosses.
    const rescheduleSession = new TrialSession(
      data,
      trialSettings(5),
      () => {},
      seededRandom(137),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["bis"] as TrialKalpaId[] },
    );
    rescheduleSession.proceedFromKalpaIntro();
    rescheduleSession.setRuleOverride("reschedule");
    rescheduleSession.beginStage();
    expect(rescheduleSession.state.timeLimit).toBe(77);
    expect(rescheduleSession.state.remaining).toBe(77);

    while (rescheduleSession.state.phase === "playing") {
      vi.advanceTimersByTime(2_000);
      rescheduleSession.setDraft(rescheduleSession.state.current!.char);
      rescheduleSession.submit();
      vi.advanceTimersByTime(1_000);
    }
    expect(rescheduleSession.state.phase).toBe("boss");
    expect(rescheduleSession.state.bossIndexInStage).toBe(1);
    expect(rescheduleSession.state.timeLimit).toBe(77);

    // Spend 12s on BOSS #1, then clear -> gets +5s (net -7s), carried into BOSS #2 with cap still 77s.
    const boss1StartRemaining = rescheduleSession.state.remaining;
    vi.advanceTimersByTime(12_000);
    for (const answer of rescheduleSession.state.boss!.expectedAnswers) {
      rescheduleSession.setDraft(answer);
      rescheduleSession.submit();
    }
    vi.advanceTimersByTime(1_500);
    expect(rescheduleSession.state.phase).toBe("boss");
    expect(rescheduleSession.state.bossIndexInStage).toBe(2);
    expect(rescheduleSession.state.timeLimit).toBe(77);
    expect(rescheduleSession.state.remaining).toBe(
      Math.min(77, boss1StartRemaining - 12 + 5),
    );

    session.destroy();
    rescheduleSession.destroy();
  });

  it("extends Hallraum chain so BOSS #2 inherits two distinct cards from BOSS #1 and clears cleanly", () => {
    vi.useFakeTimers();
    const symData = JSON.parse(
      readFileSync(resolve(process.cwd(), "public/data/char_sym.json"), "utf8"),
    );
    const levelsData = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "public/data/tongyong_hanzi.json"),
        "utf8",
      ),
    );
    const realData = new GameData(symData, levelsData);
    const session = new TrialSession(
      realData,
      trialSettings(5),
      () => {},
      seededRandom(149),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["bis"] as TrialKalpaId[] },
    );
    session.proceedFromKalpaIntro();
    session.setRuleOverride("hallraum");
    session.beginStage();

    // Solve all 8 normal questions of Hallraum.
    const allStageChars = new Set<string>();
    while (session.state.phase === "playing") {
      const answer = session.state.current!.char;
      expect(allStageChars.has(answer)).toBe(false);
      allStageChars.add(answer);
      session.setDraft(answer);
      session.submit();
      vi.advanceTimersByTime(1_000);
    }

    // BOSS #1 inherits 2 cards from Q8.
    expect(session.state.phase).toBe("boss");
    expect(session.state.bossIndexInStage).toBe(1);
    const boss1 = session.state.boss!;
    const boss1AllComponents = boss1.expectedWays.flat();
    expect(
      boss1.initialCards.filter((card) => card.source === "inherited"),
    ).toHaveLength(2);
    for (const answer of boss1.expectedAnswers) {
      expect(allStageChars.has(answer)).toBe(false);
      allStageChars.add(answer);
      session.setDraft(answer);
      session.submit();
    }
    vi.advanceTimersByTime(1_500);

    // BOSS #2 inherits 2 distinct cards from BOSS #1's combined components.
    expect(session.state.phase).toBe("boss");
    expect(session.state.bossIndexInStage).toBe(2);
    const boss2 = session.state.boss!;
    expect(boss2.inheritedSources).toEqual(boss1AllComponents);
    const boss2InheritedCards = boss2.initialCards.filter(
      (card) => card.source === "inherited",
    );
    expect(boss2InheritedCards).toHaveLength(2);
    // Verify BOSS #2's 2 inherited cards exist as two distinct instances in BOSS #1's components.
    const remainingPool = [...boss1AllComponents];
    for (const inheritedCard of boss2InheritedCards) {
      const matchIndex = remainingPool.indexOf(inheritedCard.symbolId);
      expect(matchIndex).toBeGreaterThanOrEqual(0);
      remainingPool.splice(matchIndex, 1);
    }
    for (const answer of boss2.expectedAnswers) {
      expect(allStageChars.has(answer)).toBe(false);
      allStageChars.add(answer);
      session.setDraft(answer);
      session.submit();
    }
    vi.advanceTimersByTime(1_500);
    expect(session.state.phase).toBe("stage-intro");
    expect(session.state.stage).toBe(2);
    session.destroy();
  });
});

describe("profundity kalpa mechanics", () => {
  it("expands standard, wildcard, polydactyly, pinyin, and traditional pools to level 3 while exempting gestalt/hallraum and excluding selcouth", () => {
    vi.useFakeTimers();
    const symData = JSON.parse(
      readFileSync(resolve(process.cwd(), "public/data/char_sym.json"), "utf8"),
    );
    const levelsData = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "public/data/tongyong_hanzi.json"),
        "utf8",
      ),
    );
    const pinyinFull = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "public/data/hanzi_pinyin_tongyong.json"),
        "utf8",
      ),
    );
    const tradFull = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "public/data/tongyong_trad.json"),
        "utf8",
      ),
    );
    const realData = new GameData(symData, levelsData);

    // Exempt rules & selcouth exclusion.
    expect(
      kalpaExpandsToLevel3(["profundity"], trialRulesData.rules.unrestricted),
    ).toBe(true);
    expect(
      kalpaExpandsToLevel3(["profundity"], trialRulesData.rules.wildcard),
    ).toBe(true);
    expect(
      kalpaExpandsToLevel3(["profundity"], trialRulesData.rules.polydactyly),
    ).toBe(true);
    expect(
      kalpaExpandsToLevel3(["profundity"], trialRulesData.rules.gestalt),
    ).toBe(false);
    expect(
      kalpaExpandsToLevel3(["profundity"], trialRulesData.rules.hallraum),
    ).toBe(false);
    for (let seed = 1; seed <= 30; seed += 1) {
      const stageIds = chooseTrialStageRuleIds(
        trialRulesData,
        seededRandom(seed),
        {
          testPreview: true,
          allowRule: (rule) => isRuleAllowedByKalpas(["profundity"], rule),
        },
      );
      expect(stageIds).not.toContain("selcouth");
    }

    const baseSession = new TrialSession(
      realData,
      trialSettings(4),
      () => {},
      seededRandom(211),
      true,
      () => {},
      null,
      trialRulesData,
      pinyinFull,
      tradFull,
      null,
      null,
      null,
      null,
      { testPreview: true },
    );
    const profSession = new TrialSession(
      realData,
      trialSettings(5),
      () => {},
      seededRandom(211),
      true,
      () => {},
      null,
      trialRulesData,
      pinyinFull,
      tradFull,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["profundity"] as TrialKalpaId[] },
    );
    profSession.proceedFromKalpaIntro();

    // Standard pool expands by > 1000 Level 3 characters.
    const basePool = baseSession.inspectStagePool();
    const profPool = profSession.inspectStagePool();
    expect(profPool.normal.chars - basePool.normal.chars).toBeGreaterThan(1000);

    // Traditional (abscission) pool also expands with Level 3 pairs.
    baseSession.setRuleOverride("abscission");
    profSession.setRuleOverride("abscission");
    const baseTradPool = baseSession.inspectStagePool();
    const profTradPool = profSession.inspectStagePool();
    expect(
      profTradPool.normal.chars - baseTradPool.normal.chars,
    ).toBeGreaterThan(300);

    // Wildcard generates valid Level 3 questions with unique answers.
    const wildcardSession = new TrialSession(
      realData,
      trialSettings(5),
      () => {},
      seededRandom(223),
      true,
      () => {},
      null,
      trialRulesData,
      pinyinFull,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["profundity"] as TrialKalpaId[] },
    );
    wildcardSession.state.skipsRemaining = 60;
    wildcardSession.proceedFromKalpaIntro();
    wildcardSession.setRuleOverride("wildcard");
    wildcardSession.beginStage();
    let wildcardLevel3Count = 0;
    for (let i = 0; i < 40; i += 1) {
      const char = wildcardSession.state.current!.char;
      if (realData.levels.get(char) === 3) {
        wildcardLevel3Count += 1;
      }
      wildcardSession.skipQuestion();
    }
    expect(wildcardLevel3Count).toBeGreaterThan(0);

    // Polydactyly generates valid Level 3 questions with safe decoy cards.
    const polySession = new TrialSession(
      realData,
      trialSettings(5),
      () => {},
      seededRandom(227),
      true,
      () => {},
      null,
      trialRulesData,
      pinyinFull,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["profundity"] as TrialKalpaId[] },
    );
    polySession.state.skipsRemaining = 60;
    polySession.proceedFromKalpaIntro();
    polySession.setRuleOverride("polydactyly");
    polySession.beginStage();
    let polyLevel3Count = 0;
    for (let i = 0; i < 40; i += 1) {
      const char = polySession.state.current!.char;
      if (realData.levels.get(char) === 3) {
        polyLevel3Count += 1;
        expect(
          polySession.state.current!.displayCards.filter(
            (card) => card.source === "decoy",
          ),
        ).toHaveLength(1);
      }
      polySession.skipQuestion();
    }
    expect(polyLevel3Count).toBeGreaterThan(0);

    // Nuncupation accepts Level 3 pinyin cleanly.
    const pinyinSession = new TrialSession(
      realData,
      trialSettings(5),
      () => {},
      seededRandom(229),
      true,
      () => {},
      null,
      trialRulesData,
      pinyinFull,
      null,
      null,
      null,
      null,
      null,
      { testPreview: true, initialKalpaIds: ["profundity"] as TrialKalpaId[] },
    );
    pinyinSession.state.skipsRemaining = 60;
    pinyinSession.proceedFromKalpaIntro();
    pinyinSession.setRuleOverride("nuncupation");
    pinyinSession.beginStage();
    let solvedLevel3Pinyin = false;
    for (let i = 0; i < 40; i += 1) {
      const char = pinyinSession.state.current!.char;
      if (realData.levels.get(char) === 3) {
        const reading = pinyinFull.chars[char]?.[0]?.plain;
        expect(reading).toBeTruthy();
        pinyinSession.setDraft(reading);
        pinyinSession.submit();
        expect(pinyinSession.state.feedback).toBe("correct");
        solvedLevel3Pinyin = true;
        break;
      }
      pinyinSession.skipQuestion();
    }
    expect(solvedLevel3Pinyin).toBe(true);

    baseSession.destroy();
    profSession.destroy();
    wildcardSession.destroy();
    polySession.destroy();
    pinyinSession.destroy();
  });
});

describe("advancement 6-8 progression and multi-answer collection recording", () => {
  it("shifts all seven stages forward by one star tier on advancement 6 (1, 1, 2, 2, 2, 3, 3)", () => {
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(6),
      () => {},
      seededRandom(601),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: false, kalpaEnabled: true },
    );

    expect(session.state.phase).toBe("kalpa-intro");
    expect(session.state.kalpaIds).toHaveLength(1);
    const stageRuleIds = (
      session as unknown as { stageRuleIds: string[] }
    ).stageRuleIds;
    const stageStars = stageRuleIds.map(
      (ruleId) => trialRulesData.rules[ruleId].stars,
    );
    expect(stageStars).toEqual([1, 1, 2, 2, 2, 3, 3]);
    expect(
      calculateTrialCrisReward({
        advancement: 6,
        clearedStages: 7,
        cleared: true,
        perfect: false,
      }),
    ).toBe(360);
    session.destroy();
  });

  it("reduces all 1-3 star timings by an additive 15% on advancement 7 (0.70 low-star, 0.85 three-star)", () => {
    const data = createSyntheticData();
    const session = new TrialSession(
      data,
      trialSettings(7),
      () => {},
      seededRandom(701),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      {
        testPreview: false,
        kalpaEnabled: true,
        initialKalpaIds: ["paragon"],
      },
    );
    expect(session.state.kalpaIds).toHaveLength(1);
    session.proceedFromKalpaIntro();
    // 1-star rule (tetrarchy): 30 * 0.70 = 21s
    session.setRuleOverride("tetrarchy");
    session.beginStage();
    expect(session.state.timeLimit).toBe(21);

    // 3-star rule (aphantasia): 30 * 0.85 = 25.5 -> 26s
    const session3 = new TrialSession(
      data,
      trialSettings(7),
      () => {},
      seededRandom(702),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      {
        testPreview: false,
        kalpaEnabled: true,
        initialKalpaIds: ["paragon"],
      },
    );
    session3.proceedFromKalpaIntro();
    session3.setRuleOverride("aphantasia");
    session3.beginStage();
    expect(session3.state.timeLimit).toBe(26);
    expect(
      calculateTrialCrisReward({
        advancement: 7,
        clearedStages: 7,
        cleared: true,
        perfect: false,
      }),
    ).toBe(400);
    session.destroy();
    session3.destroy();
  });

  it("draws two distinct kalpas on advancement 8 with a guaranteed primary kalpa first and steps through two intro screens", () => {
    const primaryIds = new Set<TrialKalpaId>([
      "paragon",
      "ablation",
      "rubato",
    ]);
    const seenFirst = new Set<TrialKalpaId>();
    const seenSecond = new Set<TrialKalpaId>();
    for (let seed = 1; seed <= 120; seed += 1) {
      const drawn = chooseTrialKalpas(2, seededRandom(seed * 17));
      expect(drawn).toHaveLength(2);
      expect(primaryIds.has(drawn[0])).toBe(true);
      expect(drawn[1]).not.toBe(drawn[0]);
      const fam0 = getTrialKalpa(drawn[0]).family?.id;
      const fam1 = getTrialKalpa(drawn[1]).family?.id;
      if (fam0 && fam1) {
        expect(fam1).not.toBe(fam0);
      }
      seenFirst.add(drawn[0]);
      seenSecond.add(drawn[1]);
    }
    expect(seenFirst).toEqual(primaryIds);
    expect(seenSecond.size).toBeGreaterThanOrEqual(6);

    const data = createSyntheticData();
    const events: TrialSessionEvent[] = [];
    const session = new TrialSession(
      data,
      trialSettings(8),
      (_state, event) => {
        events.push(event);
      },
      seededRandom(707),
      true,
      () => {},
      null,
      trialRulesData,
      null,
      null,
      null,
      null,
      null,
      null,
      { testPreview: false, kalpaEnabled: true },
    );

    expect(session.state.phase).toBe("kalpa-intro");
    expect(session.state.kalpaIds).toHaveLength(2);
    expect(primaryIds.has(session.state.kalpaIds[0])).toBe(true);
    expect(session.state.kalpaIntroIndex).toBe(0);

    // First continue advances to the second kalpa intro page.
    session.proceedFromKalpaIntro();
    expect(session.state.phase).toBe("kalpa-intro");
    expect(session.state.kalpaIntroIndex).toBe(1);
    expect(events[events.length - 1]).toBe("kalpa");

    // Per-slot debug override works independently on slot 1 and slot 0.
    session.setKalpaOverride("profundity", 1);
    expect(session.state.kalpaIds[1]).toBe("profundity");
    expect(session.state.forcedKalpaIds[1]).toBe("profundity");
    session.setKalpaOverride("bis", 0);
    expect(session.state.kalpaIds).toEqual(["bis", "profundity"]);
    expect(session.state.bossesPerStage).toBe(2);

    // Second continue enters stage 1 (1★, shifted by advancement 6+ rule).
    session.proceedFromKalpaIntro();
    expect(session.state.phase).toBe("stage-intro");
    expect(trialRulesData.rules[session.state.ruleId].stars).toBe(1);

    // Clearing all overrides restores the initially drawn pair.
    session.setKalpaOverride(null);
    expect(session.state.kalpaIds).toHaveLength(2);
    expect(primaryIds.has(session.state.kalpaIds[0])).toBe(true);
    expect(session.state.forcedKalpaIds.every((id) => id === null)).toBe(true);
    expect(
      calculateTrialCrisReward({
        advancement: 8,
        clearedStages: 7,
        cleared: true,
        perfect: false,
      }),
    ).toBe(450);
    session.destroy();
  });

  it("records only the actual submitted answer in collection on multi-answer questions in Challenge and Trial", () => {
    const symbols: Record<string, string> = {};
    for (let i = 1; i <= 30; i += 1) {
      symbols[String(i)] = String.fromCodePoint(0x4e00 + i);
    }
    const chars: Record<string, number[][]> = {
      明: [[1, 2]],
      朙: [[1, 2]],
    };
    const level1: string[] = ["明", "朙"];
    let code = 0x6200;
    for (let i = 0; i < 12; i += 1) {
      const c2 = String.fromCodePoint(code++);
      chars[c2] = [[3 + (i % 10), 13 + (i % 10)]];
      level1.push(c2);
      const c3 = String.fromCodePoint(code++);
      chars[c3] = [[3 + (i % 10), 13 + (i % 10), 23 + (i % 7)]];
      level1.push(c3);
      const c4 = String.fromCodePoint(code++);
      chars[c4] = [[3 + (i % 10), 13 + (i % 10), 23 + (i % 7), 1 + (i % 2)]];
      level1.push(c4);
    }
    const data = new GameData(
      { chars, symbols },
      {
        levels: {
          一级: level1,
          二级: [],
          三级: [],
        },
      },
    );

    // Challenge mode: must not record expected answer on question start; only record actual submitted alternate answer.
    const challengeEncountered: string[] = [];
    const memoryRecords = {
      load: () => 0,
      save: () => {},
    };
    const challenge = new GameSession(
      data,
      {
        levels: [1],
        partsLow: 2,
        partsHigh: 2,
        mode: "challenge",
        difficulty: "standard",
        trialAdvancement: 0,
        count: 10,
        seconds: 40,
        stageQuestions: 5,
        stageSize: 1500,
        stageShift: 300,
        exEnabled: false,
        includeSupplementaryChars: true,
      },
      memoryRecords,
      () => {},
      () => 0,
      null,
      true,
      (char) => {
        challengeEncountered.push(char);
      },
    );
    expect(challengeEncountered).toEqual([]);
    const expectedChallenge = challenge.state.current!.char;
    const altChallenge = challenge.state.current!.accepted.find(
      (candidate) => candidate !== expectedChallenge,
    );
    expect(altChallenge).toBeTruthy();
    challenge.setDraft(altChallenge!);
    challenge.submit();
    expect(challenge.state.feedback).toBe("correct");
    expect(challengeEncountered).toEqual([altChallenge]);
    expect(challengeEncountered).not.toContain(expectedChallenge);
    challenge.destroy();

    // Trial mode: same guarantee — no premature recording, only actual submitted answer recorded.
    const trialEncountered: string[] = [];
    const trial = new TrialSession(
      data,
      trialSettings(0),
      () => {},
      () => 0,
      true,
      (char) => {
        trialEncountered.push(char);
      },
      null,
      trialRulesData,
    );
    trial.beginStage();
    trial.state.skipsRemaining = 50;
    for (
      let i = 0;
      i < 40 && (trial.state.current?.accepted.length ?? 0) < 2;
      i += 1
    ) {
      trial.skipQuestion();
    }
    expect(trialEncountered).toEqual([]);
    const expectedTrial = trial.state.current!.char;
    const altTrial = trial.state.current!.accepted.find(
      (candidate) => candidate !== expectedTrial,
    );
    expect(altTrial).toBeTruthy();
    trial.setDraft(altTrial!);
    trial.submit();
    expect(trial.state.feedback).toBe("correct");
    expect(trialEncountered).toEqual([altTrial]);
    expect(trialEncountered).not.toContain(expectedTrial);
    trial.destroy();
  });
});
