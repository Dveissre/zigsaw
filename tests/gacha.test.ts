import { describe, expect, it } from "vitest";
import type { AtlasComponentSummary } from "../src/game/atlas";
import { GameData } from "../src/game/data";
import {
  GACHA_CHARACTER_CLASS_WEIGHTS,
  GACHA_HAND_SIZE,
  GACHA_RARITY_WEIGHTS,
  GachaDrawer,
  PRISM_FULL_ATLAS_RARITY_WEIGHTS,
  PRISM_GACHA_COST,
  componentDrawWeights,
  gachaWordReward,
  orderGachaSummaryCards,
  type GachaCard,
} from "../src/game/gacha";

function component(
  symbolId: number,
  name: string,
  rarity: AtlasComponentSummary["rarity"],
): AtlasComponentSummary {
  return {
    symbolId,
    name,
    rarity,
    count: 1,
    charCount: 1,
    progressCharCount: 1,
    exCharCount: 0,
    milestones: [],
  };
}

function createDrawer(): GachaDrawer {
  const data = new GameData(
    {
      symbols: {
        "1": "一",
        "2": "丨",
        "3": "丿",
        "4": "丶",
        "5": "乙",
      },
      chars: {
        一: [[1]],
        二: [[1, 2]],
        三: [[1, 1, 2]],
        川: [[1, 3, 4]],
        丁: [[1, 5]],
      },
    },
    {
      levels: {
        一级: ["二", "三", "川", "丁"],
        二级: [],
        三级: [],
      },
    },
    null,
    "https://example.com/",
  );
  return new GachaDrawer(
    data,
    [
      component(1, "一", "N"),
      component(2, "丨", "N"),
      component(3, "丿", "R"),
      component(4, "丶", "SR"),
      component(5, "乙", "UR"),
    ],
    () => 0,
  );
}

function createFullDecompositionDrawer(): GachaDrawer {
  const data = new GameData(
    {
      symbols: {
        "1": "一",
        "2": "丨",
        "3": "丿",
        "4": "丶",
        "5": "乙",
        "6": "亅",
      },
      chars: {
        甲: [[1, 2, 3, 4, 5]],
        乙: [[6, 2, 3, 4, 5]],
      },
    },
    {
      levels: {
        一级: ["甲", "乙"],
        二级: [],
        三级: [],
      },
    },
    null,
    "https://example.com/",
  );
  return new GachaDrawer(
    data,
    [
      component(1, "一", "N"),
      component(2, "丨", "N"),
      component(3, "丿", "N"),
      component(4, "丶", "N"),
      component(5, "乙", "N"),
      component(6, "亅", "R"),
    ],
    () => 0,
  );
}

describe("Gacha drawing", () => {
  it("uses the configured rarity and character-class weights", () => {
    expect(GACHA_RARITY_WEIGHTS).toEqual({
      N: 0.32,
      R: 0.45,
      SR: 0.17,
      SSR: 0.04,
      UR: 0.015,
      XR: 0.005,
    });
    expect(GACHA_CHARACTER_CLASS_WEIGHTS).toEqual({
      level1: 40,
      level2: 30,
      level3: 20,
      external: 4,
    });
  });

  it("caps the total EX component weight at twenty percent", () => {
    const components = [
      component(1, "一", "R"),
      component(2, "丨", "R"),
      component(3, "丿", "R"),
      ...[4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(
        (symbolId) =>
          ({
            ...component(symbolId, "件", "R"),
            isExclusive: true,
          }) as AtlasComponentSummary,
      ),
    ];
    const weights = componentDrawWeights(components, "R");
    const exTotal = weights
      .filter((_, index) => components[index].isExclusive)
      .reduce((sum, weight) => sum + weight, 0);
    const total = weights.reduce((sum, weight) => sum + weight, 0);

    expect(exTotal / total).toBeCloseTo(0.2);
  });

  it("rewards words by the number of parts used", () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(gachaWordReward)).toEqual([
      0,
      0,
      2,
      5,
      10,
      20,
      20,
    ]);
  });

  it("always fills ten cards and leaves a playable seed", () => {
    const drawer = createDrawer();
    const hand = drawer.draw();

    expect(hand).toHaveLength(GACHA_HAND_SIZE);
    expect(hand.some((card) => card.rarity === "R")).toBe(true);
    expect(
      hand.every(
        (card) => card.rarity === "N" || card.rarity === "R",
      ),
    ).toBe(true);
    expect(drawer.hasPossibleWord(hand)).toBe(true);
    expect(drawer.lastTrace?.decompositions.length).toBeGreaterThan(0);
    expect(drawer.lastTrace?.fillerCards.length).toBeGreaterThan(0);
  });

  it("redraws an all-N final decomposition with an R axis component", () => {
    const drawer = createFullDecompositionDrawer();
    const hand = drawer.draw();
    const trace = drawer.lastTrace;

    expect(trace?.decompositions).toHaveLength(2);
    expect(trace?.fillerCards).toEqual([]);
    expect(hand.some((card) => card.rarity === "R")).toBe(true);
    expect(trace?.decompositions[1].way).toContain(6);
    const available = new Map<number, number>();
    for (const card of hand) {
      available.set(
        card.symbolId,
        (available.get(card.symbolId) ?? 0) + 1,
      );
    }
    const required = new Map<number, number>();
    for (const decomposition of trace?.decompositions ?? []) {
      for (const symbolId of decomposition.way) {
        required.set(
          symbolId,
          (required.get(symbolId) ?? 0) + 1,
        );
      }
    }
    for (const [symbolId, count] of required) {
      expect(available.get(symbolId) ?? 0).toBeGreaterThanOrEqual(
        count,
      );
    }
  });

  it("consumes only the cards used by a submitted character", () => {
    const drawer = createDrawer();
    const cards: GachaCard[] = [
      { uid: 1, symbolId: 1, rarity: "N" },
      { uid: 2, symbolId: 2, rarity: "N" },
      { uid: 3, symbolId: 5, rarity: "UR" },
    ];

    const submission = drawer.findSubmission("二", cards);

    expect(submission?.way).toEqual([1, 2]);
    expect(submission?.remainingCards.map((card) => card.uid)).toEqual([
      3,
    ]);
  });

  it("allows a drawn component to form its single-part character", () => {
    const drawer = createDrawer();
    const cards: GachaCard[] = [
      { uid: 1, symbolId: 1, rarity: "N" },
    ];

    const submission = drawer.findSubmission("一", cards);

    expect(submission?.way).toEqual([1]);
    expect(submission?.remainingCards).toEqual([]);
    expect(drawer.hasPossibleWord(cards)).toBe(true);
  });

  it("guarantees an uncollected drawable component and its playable character in Prism draw", () => {
    expect(PRISM_GACHA_COST).toBe(5);
    const drawer = createDrawer();
    // Mark N/R/SR components (1, 2, 3, 4) as collected; only UR symbolId 5 ("乙", used in "丁" = [1, 5]) remains.
    const collected = new Set([1, 2, 3, 4]);
    expect(
      drawer
        .uncollectedDrawableComponents(collected)
        .map((item) => item.symbolId),
    ).toEqual([5]);

    const hand = drawer.drawGuaranteedNew(collected);
    expect(hand).toHaveLength(GACHA_HAND_SIZE);
    expect(hand.some((card) => card.symbolId === 5)).toBe(true);
    expect(drawer.lastTrace?.guaranteedNewSymbolId).toBe(5);
    const submission = drawer.findSubmission("丁", hand);
    expect(submission).not.toBeNull();
    expect(submission?.way).toContain(5);

    // When every component is already collected, drawGuaranteedNew switches to high-rarity SR+ draw.
    expect(PRISM_FULL_ATLAS_RARITY_WEIGHTS).toEqual({
      N: 0,
      R: 0,
      SR: 0.55,
      SSR: 0.27,
      UR: 0.13,
      XR: 0.05,
    });
    const allCollected = new Set([1, 2, 3, 4, 5]);
    expect(drawer.uncollectedDrawableComponents(allCollected)).toEqual([]);
    const fallbackHand = drawer.drawGuaranteedNew(allCollected);
    expect(fallbackHand).toHaveLength(GACHA_HAND_SIZE);
    expect(drawer.lastTrace?.guaranteedNewSymbolId).toBeUndefined();
    expect(drawer.lastTrace?.highRarityFallback).toBe(true);
    expect(
      drawer.lastTrace?.decompositions.every(
        (entry) =>
          entry.rarity === "SR" ||
          entry.rarity === "SSR" ||
          entry.rarity === "UR" ||
          entry.rarity === "XR",
      ),
    ).toBe(true);
    expect(
      drawer.lastTrace?.fillerCards.every(
        (card) =>
          card.rarity === "SR" ||
          card.rarity === "SSR" ||
          card.rarity === "UR" ||
          card.rarity === "XR",
      ),
    ).toBe(true);
  });

  it("places NEW cards strictly first in Prism summary while preserving rarity order", () => {
    const obtained: GachaCard[] = [
      { uid: 1, symbolId: 10, rarity: "XR" },
      { uid: 2, symbolId: 2, rarity: "N" },
      { uid: 3, symbolId: 5, rarity: "SR" },
      { uid: 4, symbolId: 2, rarity: "N" },
      { uid: 5, symbolId: 8, rarity: "UR" },
    ];
    const newIds = new Set([2, 5]);

    const normalOrdered = orderGachaSummaryCards(obtained, newIds, false);
    expect(
      normalOrdered.map((entry) => [entry.card.symbolId, entry.isNew]),
    ).toEqual([
      [10, false],
      [8, false],
      [5, true],
      [2, true],
      [2, false],
    ]);

    const prismOrdered = orderGachaSummaryCards(obtained, newIds, true);
    expect(
      prismOrdered.map((entry) => [entry.card.symbolId, entry.isNew]),
    ).toEqual([
      [5, true],
      [2, true],
      [10, false],
      [8, false],
      [2, false],
    ]);
  });
});
