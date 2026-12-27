import { describe, expect, it } from "vitest";
import { CrisStore } from "../src/game/cris";
import {
  PRISM_EXCHANGE_CRIS_COST,
  PRISM_STORAGE_KEY,
  PRISM_UNLOCKED_STORAGE_KEY,
  PrismStore,
  calculateTrialPrismReward,
  exchangeCrisForPrism,
  type PrismStorage,
} from "../src/game/prism";

class MemoryStorage implements PrismStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe("prism currency store and trial rewards", () => {
  it("loads, adds, sets, and spends prism safely", () => {
    const storage = new MemoryStorage();
    const store = new PrismStore(storage);

    expect(store.load()).toBe(0);
    expect(store.hasEverObtained()).toBe(false);
    expect(store.add(2)).toBe(2);
    expect(store.hasEverObtained()).toBe(true);
    expect(storage.getItem(PRISM_STORAGE_KEY)).toBe("2");
    expect(storage.getItem(PRISM_UNLOCKED_STORAGE_KEY)).toBe("1");
    expect(store.spend(3)).toBe(false);
    expect(store.load()).toBe(2);
    expect(store.spend(2)).toBe(true);
    expect(store.load()).toBe(0);
    // Spending down to 0 preserves unlocked status for the Prism draw entry.
    expect(store.hasEverObtained()).toBe(true);
    expect(store.set(5)).toBe(5);
    expect(store.load()).toBe(5);
  });

  it("exchanges Cris to Prism at 800:1 without allowing overdraft", () => {
    expect(PRISM_EXCHANGE_CRIS_COST).toBe(800);
    const storage = new MemoryStorage();
    const cris = new CrisStore(storage);
    const prism = new PrismStore(storage);

    cris.set(799);
    expect(exchangeCrisForPrism(cris, prism)).toEqual({
      ok: false,
      crisSpent: 0,
      prismGained: 0,
    });
    expect(cris.load()).toBe(799);
    expect(prism.load()).toBe(0);

    cris.set(1650);
    expect(exchangeCrisForPrism(cris, prism)).toEqual({
      ok: true,
      crisSpent: 800,
      prismGained: 1,
    });
    expect(cris.load()).toBe(850);
    expect(prism.load()).toBe(1);
    expect(prism.hasEverObtained()).toBe(true);

    expect(exchangeCrisForPrism(cris, prism)).toEqual({
      ok: true,
      crisSpent: 800,
      prismGained: 1,
    });
    expect(cris.load()).toBe(50);
    expect(prism.load()).toBe(2);
    expect(exchangeCrisForPrism(cris, prism).ok).toBe(false);
  });

  it("computes trial prism rewards across advancements 0-8", () => {
    // Non-cleared runs never grant Prism.
    expect(
      calculateTrialPrismReward({
        advancement: 8,
        cleared: false,
        perfect: false,
        wasCompletedBefore: false,
      }),
    ).toBe(0);

    // Advancement 0 never grants Prism.
    expect(
      calculateTrialPrismReward({
        advancement: 0,
        cleared: true,
        perfect: true,
        wasCompletedBefore: false,
      }),
    ).toBe(0);

    // [advancement, firstNormal, repeatNormal, firstPerfect, repeatPerfect]
    const expectedTable: ReadonlyArray<
      readonly [number, number, number, number, number]
    > = [
      [1, 0, 0, 1, 1],
      [2, 0, 0, 1, 1],
      [3, 1, 0, 2, 1],
      [4, 1, 0, 2, 1],
      [5, 1, 0, 3, 2],
      [6, 1, 0, 3, 2],
      [7, 2, 1, 5, 3],
      [8, 3, 2, 7, 4],
    ];

    for (const [
      advancement,
      firstNormal,
      repeatNormal,
      firstPerfect,
      repeatPerfect,
    ] of expectedTable) {
      expect(
        calculateTrialPrismReward({
          advancement,
          cleared: true,
          perfect: false,
          wasCompletedBefore: false,
        }),
      ).toBe(firstNormal);
      expect(
        calculateTrialPrismReward({
          advancement,
          cleared: true,
          perfect: false,
          wasCompletedBefore: true,
        }),
      ).toBe(repeatNormal);
      expect(
        calculateTrialPrismReward({
          advancement,
          cleared: true,
          perfect: true,
          wasCompletedBefore: false,
        }),
      ).toBe(firstPerfect);
      expect(
        calculateTrialPrismReward({
          advancement,
          cleared: true,
          perfect: true,
          wasCompletedBefore: true,
        }),
      ).toBe(repeatPerfect);
    }
  });
});
