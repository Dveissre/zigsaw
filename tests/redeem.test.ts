import { describe, expect, it } from "vitest";
import { CrisStore } from "../src/game/cris";
import { PrismStore } from "../src/game/prism";
import {
  REDEEMED_CODES_STORAGE_KEY,
  RedeemStore,
  readRedeemedCodes,
} from "../src/game/redeem";
import type { SaveStorage } from "../src/game/save";

class MemoryStorage implements SaveStorage {
  readonly values = new Map<string, string>();
  failWrites = false;

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) {
      throw new Error("storage full");
    }
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }
}

describe("redeem code system", () => {
  it("redeems preloaded Cris and Prism codes once per account", () => {
    const storage = new MemoryStorage();
    const cris = new CrisStore(storage);
    const prism = new PrismStore(storage);
    const store = new RedeemStore(storage, cris, prism);

    const crisResult = store.redeem("TEST_cris_100");
    expect(crisResult).toEqual({
      ok: true,
      code: "TEST_cris_100",
      reward: { cris: 100 },
      message: "兑换成功：获得 100 分光水晶",
    });
    expect(cris.load()).toBe(100);
    expect(prism.load()).toBe(0);

    const prismResult1 = store.redeem("TEST_prism_1");
    expect(prismResult1).toEqual({
      ok: true,
      code: "TEST_prism_1",
      reward: { prism: 1 },
      message: "兑换成功：获得 1 聚光棱镜",
    });
    expect(prism.load()).toBe(1);

    const prismResult2 = store.redeem("  PERNOCTATED  ");
    expect(prismResult2).toEqual({
      ok: true,
      code: "PERNOCTATED",
      reward: { prism: 1 },
      message: "兑换成功：获得 1 聚光棱镜",
    });
    expect(prism.load()).toBe(2);
    expect(readRedeemedCodes(storage)).toEqual([
      "TEST_cris_100",
      "TEST_prism_1",
      "PERNOCTATED",
    ]);

    // Repeating any redeemed code (including different case) is rejected without granting rewards.
    expect(store.redeem("TEST_cris_100")).toEqual({
      ok: false,
      reason: "already-redeemed",
      message: "该兑换码已兑换过",
    });
    expect(store.redeem("pernoctated")).toEqual({
      ok: false,
      reason: "already-redeemed",
      message: "该兑换码已兑换过",
    });
    expect(cris.load()).toBe(100);
    expect(prism.load()).toBe(2);
  });

  it("rejects empty and unknown redeem codes", () => {
    const storage = new MemoryStorage();
    const store = new RedeemStore(storage);

    expect(store.redeem("   ")).toEqual({
      ok: false,
      reason: "empty",
      message: "请输入兑换码",
    });
    expect(store.redeem("UNKNOWN_CODE")).toEqual({
      ok: false,
      reason: "invalid",
      message: "兑换码无效",
    });
    expect(storage.getItem(REDEEMED_CODES_STORAGE_KEY)).toBeNull();
  });

  it("does not grant rewards if persisting redemption fails", () => {
    const storage = new MemoryStorage();
    const cris = new CrisStore(storage);
    const prism = new PrismStore(storage);
    const store = new RedeemStore(storage, cris, prism);
    storage.failWrites = true;

    const result = store.redeem("TEST_cris_100");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("storage-error");
    }
    expect(cris.load()).toBe(0);
    expect(prism.load()).toBe(0);
  });
});
