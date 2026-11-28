export const PRISM_STORAGE_KEY = "zigsaw.prism.v1";

export interface PrismStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PrismLedger {
  add(amount: number): number;
}

export interface TrialPrismRewardInput {
  advancement: number;
  cleared: boolean;
  perfect: boolean;
  wasCompletedBefore: boolean;
}

export function calculateTrialPrismReward({
  advancement,
  cleared,
  perfect,
  wasCompletedBefore,
}: TrialPrismRewardInput): number {
  if (!cleared || !Number.isInteger(advancement) || advancement <= 0) {
    return 0;
  }
  const firstClearNormalReward =
    advancement <= 2
      ? 0
      : advancement <= 6
        ? 1
        : advancement === 7
          ? 2
          : 3;
  const repeatNormalReward =
    advancement <= 6 ? 0 : advancement === 7 ? 1 : 2;
  const perfectReward =
    advancement <= 4
      ? 1
      : advancement <= 6
        ? 2
        : advancement === 7
          ? 3
          : 4;

  if (perfect) {
    return perfectReward + (wasCompletedBefore ? 0 : firstClearNormalReward);
  }
  return wasCompletedBefore ? repeatNormalReward : firstClearNormalReward;
}

export class PrismStore implements PrismLedger {
  constructor(
    private readonly storage: PrismStorage = localStorage,
  ) {}

  load(): number {
    try {
      const value = Number(
        this.storage.getItem(PRISM_STORAGE_KEY) ?? 0,
      );
      return Number.isFinite(value)
        ? Math.max(0, Math.floor(value))
        : 0;
    } catch {
      return 0;
    }
  }

  add(amount: number): number {
    const reward = Math.max(0, Math.floor(amount));
    const total = this.load() + reward;
    try {
      this.storage.setItem(PRISM_STORAGE_KEY, String(total));
    } catch {
      return total;
    }
    return total;
  }

  set(amount: number): number {
    const next = Number.isFinite(amount)
      ? Math.max(0, Math.floor(amount))
      : 0;
    try {
      this.storage.setItem(PRISM_STORAGE_KEY, String(next));
    } catch {
      return next;
    }
    return next;
  }

  spend(amount: number): boolean {
    const cost = Math.max(0, Math.floor(amount));
    const current = this.load();
    if (current < cost) {
      return false;
    }
    try {
      this.storage.setItem(
        PRISM_STORAGE_KEY,
        String(current - cost),
      );
    } catch {
      return false;
    }
    return true;
  }
}
