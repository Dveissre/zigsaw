import { CrisStore, type CrisLedger } from "./cris";
import { PrismStore, type PrismLedger } from "./prism";
import type { SaveStorage } from "./save";

export const REDEEMED_CODES_STORAGE_KEY = "zigsaw.redeemed.v1";
const MAX_REDEEMED_CODES = 500;

export interface RedeemReward {
  readonly cris?: number;
  readonly prism?: number;
}

export interface RedeemCodeDefinition {
  readonly code: string;
  readonly reward: RedeemReward;
}

export type RedeemFailureReason =
  | "empty"
  | "invalid"
  | "already-redeemed"
  | "storage-error";

export type RedeemResult =
  | {
      readonly ok: true;
      readonly code: string;
      readonly reward: RedeemReward;
      readonly message: string;
    }
  | {
      readonly ok: false;
      readonly reason: RedeemFailureReason;
      readonly message: string;
    };

export const REDEEM_CODES: readonly RedeemCodeDefinition[] = [
  { code: "TEST_cris_100", reward: { cris: 100 } },
  { code: "TEST_prism_1", reward: { prism: 1 } },
  { code: "PERNOCTATED", reward: { prism: 1 } },
];

function normalizeRedeemKey(raw: string): string {
  return raw.trim().toUpperCase();
}

export function formatRedeemReward(reward: RedeemReward): string {
  const parts: string[] = [];
  if (reward.cris && reward.cris > 0) {
    parts.push(`${reward.cris} 分光水晶`);
  }
  if (reward.prism && reward.prism > 0) {
    parts.push(`${reward.prism} 聚光棱镜`);
  }
  return parts.join("、");
}

function normalizeRedeemedList(values: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    if (typeof item !== "string") {
      continue;
    }
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    const key = normalizeRedeemKey(trimmed);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(trimmed);
    if (result.length >= MAX_REDEEMED_CODES) {
      break;
    }
  }
  return result;
}

export function readRedeemedCodes(storage: SaveStorage): string[] {
  try {
    const raw = storage.getItem(REDEEMED_CODES_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeRedeemedList(parsed) : [];
  } catch {
    return [];
  }
}

export class RedeemStore {
  private readonly codeMap: ReadonlyMap<string, RedeemCodeDefinition>;

  constructor(
    private readonly storage: SaveStorage = localStorage,
    private readonly cris: CrisLedger = new CrisStore(storage),
    private readonly prism: PrismLedger = new PrismStore(storage),
    codes: readonly RedeemCodeDefinition[] = REDEEM_CODES,
  ) {
    const map = new Map<string, RedeemCodeDefinition>();
    for (const entry of codes) {
      map.set(normalizeRedeemKey(entry.code), entry);
    }
    this.codeMap = map;
  }

  redeemedCodes(): string[] {
    return readRedeemedCodes(this.storage);
  }

  hasRedeemed(code: string): boolean {
    const key = normalizeRedeemKey(code);
    if (!key) {
      return false;
    }
    return this.redeemedCodes().some(
      (entry) => normalizeRedeemKey(entry) === key,
    );
  }

  redeem(rawInput: string): RedeemResult {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return {
        ok: false,
        reason: "empty",
        message: "请输入兑换码",
      };
    }

    const definition = this.codeMap.get(normalizeRedeemKey(trimmed));
    if (!definition) {
      return {
        ok: false,
        reason: "invalid",
        message: "兑换码无效",
      };
    }

    const redeemed = this.redeemedCodes();
    const canonicalKey = normalizeRedeemKey(definition.code);
    if (redeemed.some((entry) => normalizeRedeemKey(entry) === canonicalKey)) {
      return {
        ok: false,
        reason: "already-redeemed",
        message: "该兑换码已兑换过",
      };
    }

    const next = [...redeemed, definition.code];
    try {
      this.storage.setItem(REDEEMED_CODES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      return {
        ok: false,
        reason: "storage-error",
        message: "兑换失败，无法写入本地存档",
      };
    }

    if (definition.reward.cris && definition.reward.cris > 0) {
      this.cris.add(definition.reward.cris);
    }
    if (definition.reward.prism && definition.reward.prism > 0) {
      this.prism.add(definition.reward.prism);
    }

    return {
      ok: true,
      code: definition.code,
      reward: definition.reward,
      message: `兑换成功：获得 ${formatRedeemReward(definition.reward)}`,
    };
  }
}
