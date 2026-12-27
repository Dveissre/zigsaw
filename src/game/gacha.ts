import type {
  AtlasComponentSummary,
  ComponentRarity,
} from "./atlas";
import type { GameData } from "./data";

export const GACHA_COST = 20;
export const PRISM_GACHA_COST = 5;
export const GACHA_HAND_SIZE = 10;

export const GACHA_RARITIES: ComponentRarity[] = [
  "N",
  "R",
  "SR",
  "SSR",
  "UR",
  "XR",
];

export function gachaWordReward(partCount: number): number {
  if (partCount >= 6) {
    return 20;
  }
  if (partCount === 5) {
    return 10;
  }
  if (partCount === 4) {
    return 5;
  }
  if (partCount === 3) {
    return 2;
  }
  return 0;
}

export const GACHA_RARITY_WEIGHTS: Record<
  ComponentRarity,
  number
> = {
  N: 0.32,
  R: 0.45,
  SR: 0.17,
  SSR: 0.04,
  UR: 0.015,
  XR: 0.005,
};

export const PRISM_FULL_ATLAS_RARITY_WEIGHTS: Record<
  ComponentRarity,
  number
> = {
  N: 0,
  R: 0,
  SR: 0.55,
  SSR: 0.27,
  UR: 0.13,
  XR: 0.05,
};

export const PRISM_FULL_ATLAS_FILLER_WEIGHTS: Record<
  ComponentRarity,
  number
> = {
  N: 0,
  R: 0,
  SR: 0.8,
  SSR: 0.2,
  UR: 0,
  XR: 0,
};

export const GACHA_CHARACTER_CLASS_WEIGHTS = {
  level1: 40,
  level2: 30,
  level3: 20,
  external: 4,
} as const;

type CharacterClass =
  keyof typeof GACHA_CHARACTER_CLASS_WEIGHTS;

interface DrawWay {
  char: string;
  way: number[];
  maxRarity: ComponentRarity;
  characterClass: CharacterClass;
}

export interface GachaCard {
  uid: number;
  symbolId: number;
  rarity: ComponentRarity;
}

export interface GachaDrawTrace {
  decompositions: Array<{
    char: string;
    way: number[];
    rarity: ComponentRarity;
  }>;
  fillerCards: Array<{
    symbolId: number;
    rarity: ComponentRarity;
  }>;
  guaranteedNewSymbolId?: number;
  highRarityFallback?: boolean;
}

export interface GachaSubmission {
  char: string;
  way: number[];
  remainingCards: GachaCard[];
  usedUids: number[];
}

export interface GachaSummaryCardEntry {
  card: GachaCard;
  isNew: boolean;
}

export function orderGachaSummaryCards(
  obtainedCards: readonly GachaCard[],
  newComponentIds: ReadonlySet<number>,
  prioritizeNew = false,
): GachaSummaryCardEntry[] {
  const sorted = [...obtainedCards].sort(
    (left, right) =>
      GACHA_RARITIES.indexOf(right.rarity) -
        GACHA_RARITIES.indexOf(left.rarity) ||
      left.symbolId - right.symbolId,
  );
  const markedNewSymbols = new Set<number>();
  const entries: GachaSummaryCardEntry[] = sorted.map((card) => {
    const isNew =
      newComponentIds.has(card.symbolId) &&
      !markedNewSymbols.has(card.symbolId);
    if (isNew) {
      markedNewSymbols.add(card.symbolId);
    }
    return { card, isNew };
  });
  if (!prioritizeNew) {
    return entries;
  }
  return [
    ...entries.filter((entry) => entry.isNew),
    ...entries.filter((entry) => !entry.isNew),
  ];
}

const bagKey = (symbolIds: number[]): string =>
  [...symbolIds].sort((left, right) => left - right).join(",");

const rarityRank = (rarity: ComponentRarity): number =>
  GACHA_RARITIES.indexOf(rarity);

function pickUniform<T>(
  items: T[],
  random: () => number,
): T {
  return items[Math.floor(random() * items.length)];
}

export function componentDrawWeights(
  components: AtlasComponentSummary[],
  rarity: ComponentRarity,
): number[] {
  if (rarity === "XR" || components.length === 0) {
    return components.map(() => 1);
  }
  const nonExclusive = components.filter(
    (component) => !component.isExclusive,
  );
  const exclusive = components.filter(
    (component) => component.isExclusive,
  );
  if (
    nonExclusive.length === 0 ||
    exclusive.length === 0
  ) {
    return components.map(() => 1);
  }

  const nonExclusiveWeight = nonExclusive.length * 4;
  const nativeExclusiveWeight = exclusive.length;
  const cappedExclusiveWeight = Math.min(
    nativeExclusiveWeight,
    nonExclusiveWeight / 4,
  );
  const exclusiveWeight =
    cappedExclusiveWeight / exclusive.length;
  return components.map((component) =>
    component.isExclusive ? exclusiveWeight : 4,
  );
}

export class GachaDrawer {
  private readonly cardBySymbol = new Map<
    number,
    AtlasComponentSummary
  >();
  private readonly cardsByRarity = new Map<
    ComponentRarity,
    AtlasComponentSummary[]
  >();
  private readonly waysBySymbol = new Map<number, DrawWay[]>();
  private readonly singlePartWaysBySymbol = new Map<
    number,
    DrawWay[]
  >();
  private readonly drawableWays: DrawWay[] = [];
  private readonly bagIndex = new Set<string>();
  private drawTrace: GachaDrawTrace | null = null;
  private cardUid = 0;

  constructor(
    private readonly data: GameData,
    components: AtlasComponentSummary[],
    private readonly random: () => number = Math.random,
  ) {
    for (const component of components) {
      if (!this.renderable(component)) {
        continue;
      }
      this.cardBySymbol.set(component.symbolId, component);
      const group =
        this.cardsByRarity.get(component.rarity) ?? [];
      group.push(component);
      this.cardsByRarity.set(component.rarity, group);
    }

    for (const [char, ways] of data.ways) {
      for (const way of ways) {
        if (
          way.length < 1 ||
          way.length > GACHA_HAND_SIZE ||
          !way.every((symbolId) =>
            this.cardBySymbol.has(symbolId),
          )
        ) {
          continue;
        }
        const highest = way.reduce(
          (current, symbolId) => {
            const rarity =
              this.cardBySymbol.get(symbolId)?.rarity ?? "N";
            return rarityRank(rarity) > rarityRank(current)
              ? rarity
              : current;
          },
          "N" as ComponentRarity,
        );
        this.bagIndex.add(bagKey(way));
        const entry = {
          char,
          way: [...way],
          maxRarity: highest,
          characterClass: this.characterClass(char),
        };
        if (way.length < 2) {
          const singleGroup =
            this.singlePartWaysBySymbol.get(way[0]) ?? [];
          singleGroup.push(entry);
          this.singlePartWaysBySymbol.set(way[0], singleGroup);
          continue;
        }
        this.drawableWays.push(entry);
        for (const symbolId of new Set(way)) {
          const group =
            this.waysBySymbol.get(symbolId) ?? [];
          group.push(entry);
          this.waysBySymbol.set(symbolId, group);
        }
      }
    }
  }

  uncollectedDrawableComponents(
    collectedIds: ReadonlySet<number>,
  ): AtlasComponentSummary[] {
    const result: AtlasComponentSummary[] = [];
    for (const component of this.cardBySymbol.values()) {
      if (collectedIds.has(component.symbolId)) {
        continue;
      }
      if (
        (this.waysBySymbol.get(component.symbolId)?.length ?? 0) >
          0 ||
        (this.singlePartWaysBySymbol.get(component.symbolId)
          ?.length ?? 0) > 0
      ) {
        result.push(component);
      }
    }
    return result;
  }

  draw(): GachaCard[] {
    const seed = this.drawDecomposition(GACHA_HAND_SIZE);
    if (!seed) {
      throw new Error("没有可抽取的汉字拆法");
    }
    return this.buildHandFromSeed(seed);
  }

  drawGuaranteedNew(
    collectedIds: ReadonlySet<number>,
  ): GachaCard[] {
    const uncollected = this.uncollectedDrawableComponents(
      collectedIds,
    );
    if (uncollected.length === 0) {
      return this.drawHighRarity();
    }
    const byRarity = new Map<
      ComponentRarity,
      AtlasComponentSummary[]
    >();
    for (const component of uncollected) {
      const group = byRarity.get(component.rarity) ?? [];
      group.push(component);
      byRarity.set(component.rarity, group);
    }
    const availableRarities = GACHA_RARITIES.filter((rarity) =>
      byRarity.has(rarity),
    );
    const totalRarityWeight = availableRarities.reduce(
      (sum, rarity) => sum + GACHA_RARITY_WEIGHTS[rarity],
      0,
    );
    let target = this.random() * totalRarityWeight;
    let chosenRarity =
      availableRarities[availableRarities.length - 1];
    for (const rarity of availableRarities) {
      target -= GACHA_RARITY_WEIGHTS[rarity];
      if (target <= 0) {
        chosenRarity = rarity;
        break;
      }
    }
    const targetComponent = this.pickComponent(
      byRarity.get(chosenRarity)!,
      chosenRarity,
    );
    const multiPartWays =
      this.waysBySymbol.get(targetComponent.symbolId) ?? [];
    const exactRarityWays = multiPartWays.filter(
      (entry) => entry.maxRarity === chosenRarity,
    );
    const candidateWays =
      exactRarityWays.length > 0
        ? exactRarityWays
        : multiPartWays.length > 0
          ? multiPartWays
          : (this.singlePartWaysBySymbol.get(
              targetComponent.symbolId,
            ) ?? []);
    if (candidateWays.length === 0) {
      return this.drawHighRarity();
    }
    const seed = this.pickDecomposition(candidateWays);
    return this.buildHandFromSeed(seed, targetComponent.symbolId);
  }

  drawHighRarity(): GachaCard[] {
    const seed = this.drawDecomposition(
      GACHA_HAND_SIZE,
      undefined,
      PRISM_FULL_ATLAS_RARITY_WEIGHTS,
      "SR",
    );
    if (!seed) {
      return this.draw();
    }
    return this.buildHandFromSeed(seed, undefined, true);
  }

  private buildHandFromSeed(
    seed: DrawWay,
    guaranteedNewSymbolId?: number,
    highRarity = false,
  ): GachaCard[] {
    this.drawTrace = {
      decompositions: [],
      fillerCards: [],
      ...(guaranteedNewSymbolId !== undefined
        ? { guaranteedNewSymbolId }
        : {}),
      ...(highRarity ? { highRarityFallback: true } : {}),
    };
    const cards: GachaCard[] = [];
    this.recordDecomposition(seed);
    cards.push(...this.cardsForWay(seed.way));

    while (
      cards.length < GACHA_HAND_SIZE - 1 &&
      GACHA_HAND_SIZE - cards.length > 3
    ) {
      const remaining = GACHA_HAND_SIZE - cards.length;
      const next = highRarity
        ? this.drawDecomposition(
            remaining,
            undefined,
            PRISM_FULL_ATLAS_RARITY_WEIGHTS,
            "SR",
          )
        : this.drawDecomposition(remaining);
      if (!next) {
        break;
      }
      this.recordDecomposition(next);
      cards.push(...this.cardsForWay(next.way));
    }

    if (
      !highRarity &&
      cards.length === GACHA_HAND_SIZE &&
      !cards.some((card) => card.rarity !== "N") &&
      (guaranteedNewSymbolId === undefined ||
        this.drawTrace.decompositions.length > 1)
    ) {
      const last = this.drawTrace.decompositions.pop();
      if (last) {
        cards.splice(cards.length - last.way.length);
        const replacement = this.drawDecomposition(
          GACHA_HAND_SIZE - cards.length,
          "R",
        );
        if (replacement) {
          this.recordDecomposition(replacement);
          cards.push(...this.cardsForWay(replacement.way));
        } else {
          this.recordDecomposition({
            char: last.char,
            way: last.way,
            maxRarity: last.rarity,
            characterClass: this.characterClass(last.char),
          });
          cards.push(...this.cardsForWay(last.way));
        }
      }
    }

    while (cards.length < GACHA_HAND_SIZE) {
      const filler = highRarity
        ? this.randomHighRarityFillerCard()
        : this.randomFillerCard(
            !cards.some((card) => card.rarity === "R") &&
              GACHA_HAND_SIZE - cards.length === 1
              ? "R"
              : undefined,
          );
      cards.push(filler);
      this.drawTrace.fillerCards.push({
        symbolId: filler.symbolId,
        rarity: filler.rarity,
      });
    }

    return this.shuffle(cards);
  }

  get lastTrace(): GachaDrawTrace | null {
    return this.drawTrace;
  }

  findSubmission(
    char: string,
    cards: GachaCard[],
  ): GachaSubmission | null {
    const ways = [...(this.data.ways.get(char) ?? [])]
      .filter(
        (way) =>
          way.length >= 1 && way.length <= cards.length,
      )
      .sort((left, right) => left.length - right.length);
    for (const way of ways) {
      const selected = this.selectCards(way, cards);
      if (!selected) {
        continue;
      }
      const selectedSet = new Set(selected.map((card) => card.uid));
      return {
        char,
        way,
        remainingCards: cards.filter(
          (card) => !selectedSet.has(card.uid),
        ),
        usedUids: [...selectedSet],
      };
    }
    return null;
  }

  hasPossibleWord(cards: GachaCard[]): boolean {
    if (cards.length < 1) {
      return false;
    }
    const limit = 1 << cards.length;
    for (let mask = 1; mask < limit; mask += 1) {
      let bitCount = 0;
      const symbolIds: number[] = [];
      for (let index = 0; index < cards.length; index += 1) {
        if (mask & (1 << index)) {
          bitCount += 1;
          symbolIds.push(cards[index].symbolId);
        }
      }
      if (bitCount >= 1 && this.bagIndex.has(bagKey(symbolIds))) {
        return true;
      }
    }
    return false;
  }

  private renderable(component: AtlasComponentSummary): boolean {
    return Boolean(
      component.asset ||
        ([...component.name].length === 1 &&
          component.name !== "?" &&
          component.name !== "？"),
    );
  }

  private drawDecomposition(
    slots: number,
    forcedAxisRarity?: ComponentRarity,
    weights: Record<ComponentRarity, number> = GACHA_RARITY_WEIGHTS,
    minRarity?: ComponentRarity,
  ): DrawWay | null {
    const minRank = minRarity ? rarityRank(minRarity) : 0;
    for (let attempt = 0; attempt < 64; attempt += 1) {
      const rarity = forcedAxisRarity ?? this.rollRarity(weights);
      const candidates =
        this.cardsByRarity.get(rarity) ?? [];
      if (candidates.length === 0) {
        continue;
      }
      const component = this.pickComponent(candidates, rarity);
      const matching = (
        this.waysBySymbol.get(component.symbolId) ?? []
      ).filter(
        (entry) =>
          entry.way.length <= slots &&
          (forcedAxisRarity
            ? entry.way.includes(component.symbolId)
            : entry.maxRarity === rarity),
      );
      if (matching.length > 0) {
        return this.pickDecomposition(matching);
      }
    }
    const fallback = this.drawableWays.filter(
      (entry) =>
        entry.way.length <= slots &&
        rarityRank(entry.maxRarity) >= minRank &&
        (!forcedAxisRarity ||
          entry.way.some(
            (symbolId) =>
              this.cardBySymbol.get(symbolId)?.rarity ===
              forcedAxisRarity,
          )),
    );
    return fallback.length > 0
      ? this.pickDecomposition(fallback)
      : null;
  }

  private rollRarity(
    weights: Record<ComponentRarity, number> = GACHA_RARITY_WEIGHTS,
  ): ComponentRarity {
    const available = GACHA_RARITIES.filter(
      (rarity) => (weights[rarity] ?? 0) > 0,
    );
    const total = available.reduce(
      (sum, rarity) => sum + weights[rarity],
      0,
    );
    let target = this.random() * total;
    for (const rarity of available) {
      target -= weights[rarity];
      if (target <= 0) {
        return rarity;
      }
    }
    return available[available.length - 1] ?? "XR";
  }

  private characterClass(char: string): CharacterClass {
    const level = this.data.levels.get(char);
    if (level === 1) {
      return "level1";
    }
    if (level === 2) {
      return "level2";
    }
    if (level === 3) {
      return "level3";
    }
    return "external";
  }

  private pickComponent(
    components: AtlasComponentSummary[],
    rarity: ComponentRarity,
  ): AtlasComponentSummary {
    const weights = componentDrawWeights(components, rarity);
    const total = weights.reduce(
      (sum, weight) => sum + weight,
      0,
    );
    let target = this.random() * total;
    for (let index = 0; index < components.length; index += 1) {
      target -= weights[index];
      if (target <= 0) {
        return components[index];
      }
    }
    return components[components.length - 1];
  }

  private pickDecomposition(ways: DrawWay[]): DrawWay {
    const waysByClass = new Map<CharacterClass, DrawWay[]>();
    for (const way of ways) {
      const group = waysByClass.get(way.characterClass) ?? [];
      group.push(way);
      waysByClass.set(way.characterClass, group);
    }
    const availableClasses = [
      ...waysByClass.keys(),
    ] as CharacterClass[];
    const total = availableClasses.reduce(
      (sum, characterClass) =>
        sum + GACHA_CHARACTER_CLASS_WEIGHTS[characterClass],
      0,
    );
    let target = this.random() * total;
    let selectedClass =
      availableClasses[availableClasses.length - 1];
    for (const characterClass of availableClasses) {
      target -= GACHA_CHARACTER_CLASS_WEIGHTS[characterClass];
      if (target <= 0) {
        selectedClass = characterClass;
        break;
      }
    }
    return pickUniform(waysByClass.get(selectedClass)!, this.random);
  }

  private randomHighRarityFillerCard(): GachaCard {
    const available = GACHA_RARITIES.filter(
      (rarity) =>
        rarityRank(rarity) >= rarityRank("SR") &&
        (this.cardsByRarity.get(rarity)?.length ?? 0) > 0,
    );
    if (available.length === 0) {
      return this.randomFillerCard();
    }
    const weighted = available.filter(
      (rarity) => PRISM_FULL_ATLAS_FILLER_WEIGHTS[rarity] > 0,
    );
    const pool = weighted.length > 0 ? weighted : available;
    const total = pool.reduce(
      (sum, rarity) =>
        sum + (PRISM_FULL_ATLAS_FILLER_WEIGHTS[rarity] || 1),
      0,
    );
    let target = this.random() * total;
    let chosenRarity = pool[pool.length - 1];
    for (const rarity of pool) {
      target -= PRISM_FULL_ATLAS_FILLER_WEIGHTS[rarity] || 1;
      if (target <= 0) {
        chosenRarity = rarity;
        break;
      }
    }
    const group = this.cardsByRarity.get(chosenRarity)!;
    const component = this.pickComponent(group, chosenRarity);
    return {
      uid: this.cardUid++,
      symbolId: component.symbolId,
      rarity: component.rarity,
    };
  }

  private randomFillerCard(
    forcedRarity?: "R",
  ): GachaCard {
    const rarity = forcedRarity ?? this.rollFillerRarity();
    const group =
      this.cardsByRarity.get(rarity) ??
      [];
    if (group.length === 0) {
      throw new Error("没有可用的部件卡");
    }
    const component = this.pickComponent(group, rarity);
    return {
      uid: this.cardUid++,
      symbolId: component.symbolId,
      rarity: component.rarity,
    };
  }

  private rollFillerRarity(): "N" | "R" {
    const total =
      GACHA_RARITY_WEIGHTS.N + GACHA_RARITY_WEIGHTS.R;
    return this.random() * total <= GACHA_RARITY_WEIGHTS.N
      ? "N"
      : "R";
  }

  private recordDecomposition(way: DrawWay): void {
    if (!this.drawTrace) {
      return;
    }
    this.drawTrace.decompositions.push({
      char: way.char,
      way: [...way.way],
      rarity: way.maxRarity,
    });
  }

  private cardsForWay(way: number[]): GachaCard[] {
    return way.map((symbolId) => {
      const component = this.cardBySymbol.get(symbolId);
      if (!component) {
        throw new Error("拆法包含无法展示的部件");
      }
      return {
        uid: this.cardUid++,
        symbolId,
        rarity: component.rarity,
      };
    });
  }

  private selectCards(
    way: number[],
    cards: GachaCard[],
  ): GachaCard[] | null {
    const selected: GachaCard[] = [];
    const used = new Set<number>();
    for (const symbolId of way) {
      const card = cards.find(
        (candidate) =>
          candidate.symbolId === symbolId &&
          !used.has(candidate.uid),
      );
      if (!card) {
        return null;
      }
      used.add(card.uid);
      selected.push(card);
    }
    return selected;
  }

  private shuffle<T>(items: T[]): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(
        this.random() * (index + 1),
      );
      [result[index], result[swapIndex]] = [
        result[swapIndex],
        result[index],
      ];
    }
    return result;
  }
}
