import type { TrialRuleDefinition } from "./trial-rules";

export type TrialKalpaId =
  | "paragon"
  | "ablation"
  | "bis"
  | "rubato"
  | "chequy"
  | "scotoma"
  | "inland-water"
  | "inland-herb"
  | "inland-mount"
  | "inland-people"
  | "inland-speech"
  | "profundity";

export interface TrialKalpaFamily {
  id: string;
  weight: number;
  variantWeight: number;
}

export interface TrialKalpaSynergy {
  match: (rule: TrialRuleDefinition) => boolean;
  note: string;
}

export interface TrialKalpaTimeFluctuation {
  minMultiplier: number;
  maxMultiplier: number;
}

export interface TrialKalpaDelayedObscure {
  afterMs: number;
  count: number;
}

export interface TrialKalpaChequyMask {
  count: number;
}

export interface TrialKalpaCardAttachment {
  components: readonly string[];
  normalChance: number;
  bossChance: number;
}

export interface TrialKalpaMechanics {
  wrongAnswerPenaltySeconds?: number;
  pauseKeepFraction?: number;
  sharedPausePenaltySeconds?: number;
  skipTimePenaltySeconds?: number;
  minQuestionSeconds?: number;
  hideTimer?: boolean;
  timeFluctuation?: TrialKalpaTimeFluctuation;
  delayedObscure?: TrialKalpaDelayedObscure;
  chequyMask?: TrialKalpaChequyMask;
  cardAttachment?: TrialKalpaCardAttachment;
  extraBossCount?: number;
  expandToLevel3?: boolean;
}

export interface TrialKalpaDefinition {
  id: TrialKalpaId;
  name: string;
  english: string;
  icon: string;
  implemented: boolean;
  primary?: boolean;
  description: {
    public: string;
    debug: string;
  };
  family?: TrialKalpaFamily;
  excludedRuleIds?: readonly string[];
  excludedRuleFamilies?: readonly string[];
  mechanics: TrialKalpaMechanics;
  synergies?: readonly TrialKalpaSynergy[];
}

export const TRIAL_KALPA_DEFINITIONS: readonly TrialKalpaDefinition[] = [
  {
    id: "paragon",
    name: "完璧",
    english: "Paragon",
    icon: "paragon.svg",
    implemented: true,
    primary: true,
    description: {
      public:
        "每次答错扣除 3 秒作答时间。\n暂停改为扣除剩余时间的四分之三。",
      debug:
        "答错扣 3 秒（含守幕，扣至 0 立即判错）；常规暂停保留 1/4（向上取整，至少 1 秒）；遇「失与得」时暂停改为扣 30 秒。",
    },
    mechanics: {
      wrongAnswerPenaltySeconds: 3,
      pauseKeepFraction: 0.25,
      sharedPausePenaltySeconds: 30,
    },
    synergies: [
      {
        match: (rule) =>
          rule.timing.pausePenaltySeconds !== undefined,
        note: "受劫灰「完璧」影响：暂停扣除 30 秒。",
      },
    ],
  },
  {
    id: "ablation",
    name: "烧蚀",
    english: "Ablation",
    icon: "ablation.svg",
    implemented: true,
    primary: true,
    description: {
      public: "每次使用换题后，所有关卡的作答时间减少 5 秒。",
      debug:
        "每次换题后，所有关卡（含道中、守幕及「失与得」共享上限）作答时间永久减少 5 秒，保底 5 秒；「失与得」内换题亦当场扣除 5 秒。",
    },
    mechanics: {
      skipTimePenaltySeconds: 5,
      minQuestionSeconds: 5,
    },
  },
  {
    id: "bis",
    name: "再演",
    english: "Bis",
    icon: "bis.svg",
    implemented: true,
    primary: true,
    description: {
      public: "每幕结尾额外增加一次守幕关卡。",
      debug:
        "每幕结尾连续进行 2 次守幕关卡；「回声室」第二守幕从第一守幕继承两张卡；「失与得」保持本幕总时长不变。",
    },
    mechanics: {
      extraBossCount: 1,
    },
  },
  {
    id: "rubato",
    name: "散板",
    english: "Rubato",
    icon: "rubato.svg",
    implemented: true,
    description: {
      public: "隐藏倒计时条，所有关卡的作答时间随机缩减。",
      debug:
        "隐藏整个倒计时条与紧迫预警（仅保留静态圆环与暂停功能）；每关（含「失与得」）作答时间乘以 70%～100% 随机倍率（期望 85%，比正态更平缓），与进阶时间倍率乘算。",
    },
    mechanics: {
      hideTimer: true,
      timeFluctuation: {
        minMultiplier: 0.7,
        maxMultiplier: 1,
      },
    },
  },
  {
    id: "chequy",
    name: "栅格",
    english: "Chequy",
    icon: "chequy.svg",
    implemented: true,
    description: {
      public: "每关有一张卡片将被移动的棋盘格遮挡。",
      debug:
        "道中与守幕各有 1 张卡覆盖八方向随机平滑移动的棋盘格黑块（约 4.5×4.5 格）；豁免通配卡与继承黑卡；本局排除短视、盲视与西洋镜。",
    },
    excludedRuleIds: ["myopia", "aphantasia", "zoetrope"],
    mechanics: {
      chequyMask: {
        count: 1,
      },
    },
  },
  {
    id: "scotoma",
    name: "暗点",
    english: "Scotoma",
    icon: "scotoma.svg",
    implemented: true,
    description: {
      public: "每关开局 3 秒后，随机翻黑一张卡片。",
      debug:
        "道中与守幕均在累计有效作答 3 秒后随机翻黑 1 张卡；豁免通配卡与继承黑卡；本局排除短视、盲视与西洋镜。",
    },
    excludedRuleIds: ["myopia", "aphantasia", "zoetrope"],
    mechanics: {
      delayedObscure: {
        afterMs: 3000,
        count: 1,
      },
    },
  },
  {
    id: "inland-water",
    name: "此境：鲸涛",
    english: "Inland: Spate",
    icon: "inland-water.svg",
    implemented: true,
    family: {
      id: "inland",
      weight: 1,
      variantWeight: 1,
    },
    excludedRuleIds: ["byland-water", "outland-water"],
    description: {
      public: "部分关卡的卡片会附着「水」「氵」「冫」「雨」，请忽略它们。",
      debug:
        "若本关存在可附着的普通部件卡且不含「水」「氵」「冫」「雨」，道中以 60% 概率、守幕以 100% 概率附着 1 次该类部件；仅对普通组件卡生效，与同源奇境「涉沧澜」及厄境「绝九瀛」互斥。",
    },
    mechanics: {
      cardAttachment: {
        components: ["水", "氵", "冫", "雨"],
        normalChance: 0.6,
        bossChance: 1,
      },
    },
  },
  {
    id: "inland-herb",
    name: "此境：繁柯",
    english: "Inland: Bosque",
    icon: "inland-herb.svg",
    implemented: true,
    family: {
      id: "inland",
      weight: 1,
      variantWeight: 1,
    },
    excludedRuleIds: ["byland-herb", "outland-herb"],
    description: {
      public: "部分关卡的卡片会附着「艹」「屮」「木」「禾」，请忽略它们。",
      debug:
        "若本关存在可附着的普通部件卡且不含「艹」「屮」「木」「禾」，道中以 60% 概率、守幕以 100% 概率附着 1 次该类部件；仅对普通组件卡生效，与同源奇境「披丛莽」及厄境「开榛薮」互斥。",
    },
    mechanics: {
      cardAttachment: {
        components: ["艹", "屮", "木", "禾"],
        normalChance: 0.6,
        bossChance: 1,
      },
    },
  },
  {
    id: "inland-mount",
    name: "此境：厚壤",
    english: "Inland: Glebe",
    icon: "inland-mount.svg",
    implemented: true,
    family: {
      id: "inland",
      weight: 1,
      variantWeight: 1,
    },
    excludedRuleIds: ["byland-mount", "outland-mount"],
    description: {
      public: "部分关卡的卡片会附着「土」「石」「山」，请忽略它们。",
      debug:
        "若本关存在可附着的普通部件卡且不含「土」「石」「山」，道中以 60% 概率、守幕以 100% 概率附着 1 次该类部件；仅对普通组件卡生效，与同源奇境「临岩岫」及厄境「越嵩峦」互斥。",
    },
    mechanics: {
      cardAttachment: {
        components: ["土", "石", "山"],
        normalChance: 0.6,
        bossChance: 1,
      },
    },
  },
  {
    id: "inland-people",
    name: "此境：众生",
    english: "Inland: Ruck",
    icon: "inland-people.svg",
    implemented: true,
    family: {
      id: "inland",
      weight: 1,
      variantWeight: 1,
    },
    excludedRuleIds: ["byland-people", "outland-people"],
    description: {
      public: "部分关卡的卡片会附着「人」「亻」「彳」，请忽略它们。",
      debug:
        "若本关存在可附着的普通部件卡且不含「人」「亻」「彳」，道中以 60% 概率、守幕以 100% 概率附着 1 次该类部件；仅对普通组件卡生效，与同源奇境「徕远客」及厄境「脱尘网」互斥。",
    },
    mechanics: {
      cardAttachment: {
        components: ["人", "亻", "彳"],
        normalChance: 0.6,
        bossChance: 1,
      },
    },
  },
  {
    id: "inland-speech",
    name: "此境：杂喧",
    english: "Inland: Bruit",
    icon: "inland-speech.svg",
    implemented: true,
    family: {
      id: "inland",
      weight: 1,
      variantWeight: 1,
    },
    excludedRuleIds: ["byland-speech", "outland-speech"],
    description: {
      public: "部分关卡的卡片会附着「口」「讠」「耳」，请忽略它们。",
      debug:
        "若本关存在可附着的普通部件卡且不含「口」「讠」「耳」，道中以 60% 概率、守幕以 100% 概率附着 1 次该类部件；仅对普通组件卡生效，与同源奇境「听浮嚣」及厄境「断声讯」互斥。",
    },
    mechanics: {
      cardAttachment: {
        components: ["口", "讠", "耳"],
        normalChance: 0.6,
        bossChance: 1,
      },
    },
  },
  {
    id: "profundity",
    name: "渊深",
    english: "Profundity",
    icon: "profundity.svg",
    implemented: true,
    excludedRuleIds: ["selcouth"],
    description: {
      public: "试炼题库扩展至通用规范汉字一、二、三级。",
      debug:
        "题库扩展至通规一、二、三级字（兼容指差确认、三秋树、通配符、枝指等）；排除茁轧；在格式塔与回声室中不生效。",
    },
    mechanics: {
      expandToLevel3: true,
    },
    synergies: [
      {
        match: (rule) =>
          rule.policy.prompt.normal.mode ===
            "gestalt-components" ||
          (rule.policy.prompt.normal.inheritedCards ?? 0) > 0,
        note: "本制限不受劫灰「渊深」影响。",
      },
    ],
  },
];

export const TRIAL_KALPAS: Readonly<
  Record<TrialKalpaId, TrialKalpaDefinition>
> = Object.fromEntries(
  TRIAL_KALPA_DEFINITIONS.map((kalpa) => [kalpa.id, kalpa]),
) as Record<TrialKalpaId, TrialKalpaDefinition>;

export const IMPLEMENTED_TRIAL_KALPAS: readonly TrialKalpaDefinition[] =
  TRIAL_KALPA_DEFINITIONS.filter((kalpa) => kalpa.implemented);

export const PRIMARY_TRIAL_KALPAS: readonly TrialKalpaDefinition[] =
  IMPLEMENTED_TRIAL_KALPAS.filter((kalpa) => Boolean(kalpa.primary));

export function isTrialKalpaId(
  value: string,
): value is TrialKalpaId {
  return Object.prototype.hasOwnProperty.call(
    TRIAL_KALPAS,
    value,
  );
}

export function getTrialKalpa(
  id: TrialKalpaId,
): TrialKalpaDefinition {
  return TRIAL_KALPAS[id];
}

export function resolveTrialKalpas(
  ids: readonly TrialKalpaId[],
): TrialKalpaDefinition[] {
  return ids
    .map((id) => TRIAL_KALPAS[id])
    .filter(
      (kalpa): kalpa is TrialKalpaDefinition => Boolean(kalpa),
    );
}

export function chooseTrialKalpas(
  count: number,
  random: () => number = Math.random,
  options: { includeUnimplemented?: boolean } = {},
): TrialKalpaId[] {
  const target = Math.max(0, Math.floor(count));
  if (target === 0) {
    return [];
  }
  const source = options.includeUnimplemented
    ? TRIAL_KALPA_DEFINITIONS
    : IMPLEMENTED_TRIAL_KALPAS;
  const groups = new Map<
    string,
    { weight: number; members: TrialKalpaDefinition[] }
  >();
  for (const kalpa of source) {
    const groupKey = kalpa.family
      ? `family:${kalpa.family.id}`
      : `kalpa:${kalpa.id}`;
    const weight = kalpa.family?.weight ?? 1;
    const existing = groups.get(groupKey);
    if (existing) {
      existing.members.push(kalpa);
    } else {
      groups.set(groupKey, { weight, members: [kalpa] });
    }
  }
  const remaining = [...groups.values()];
  const chosen: TrialKalpaId[] = [];
  const drawFromGroups = (
    pool: Array<{ weight: number; members: TrialKalpaDefinition[] }>,
  ): TrialKalpaId | null => {
    if (pool.length === 0) {
      return null;
    }
    const totalWeight = pool.reduce(
      (sum, group) => sum + Math.max(0, group.weight),
      0,
    );
    let pick = random() * totalWeight;
    let poolIndex = pool.length - 1;
    for (let index = 0; index < pool.length; index += 1) {
      pick -= Math.max(0, pool[index].weight);
      if (pick < 0) {
        poolIndex = index;
        break;
      }
    }
    const group = pool[poolIndex];
    const remainingIndex = remaining.indexOf(group);
    if (remainingIndex >= 0) {
      remaining.splice(remainingIndex, 1);
    }
    const variantTotal = group.members.reduce(
      (sum, member) =>
        sum + Math.max(0, member.family?.variantWeight ?? 1),
      0,
    );
    let variantPick = random() * variantTotal;
    let selected = group.members[group.members.length - 1];
    for (const member of group.members) {
      variantPick -= Math.max(
        0,
        member.family?.variantWeight ?? 1,
      );
      if (variantPick < 0) {
        selected = member;
        break;
      }
    }
    return selected?.id ?? null;
  };
  if (target >= 2) {
    const primaryPool = remaining.filter((group) =>
      group.members.some((member) => Boolean(member.primary)),
    );
    const first = drawFromGroups(primaryPool);
    if (first) {
      chosen.push(first);
    }
  }
  while (chosen.length < target && remaining.length > 0) {
    const next = drawFromGroups(remaining);
    if (next) {
      chosen.push(next);
    }
  }
  return chosen;
}

export function isRuleAllowedByKalpas(
  kalpaIds: readonly TrialKalpaId[],
  rule: TrialRuleDefinition,
): boolean {
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    if (kalpa.excludedRuleIds?.includes(rule.id)) {
      return false;
    }
    if (
      rule.family &&
      kalpa.excludedRuleFamilies?.includes(rule.family.id)
    ) {
      return false;
    }
  }
  return true;
}

export function kalpaSynergyNotesForRule(
  kalpaIds: readonly TrialKalpaId[],
  rule: TrialRuleDefinition | null | undefined,
): string[] {
  if (!rule || kalpaIds.length === 0) {
    return [];
  }
  const notes: string[] = [];
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    for (const synergy of kalpa.synergies ?? []) {
      if (synergy.match(rule)) {
        notes.push(synergy.note);
      }
    }
  }
  return notes;
}

export function kalpaWrongAnswerPenaltySeconds(
  kalpaIds: readonly TrialKalpaId[],
): number {
  return resolveTrialKalpas(kalpaIds).reduce(
    (sum, kalpa) =>
      sum + (kalpa.mechanics.wrongAnswerPenaltySeconds ?? 0),
    0,
  );
}

export function kalpaPauseKeepFraction(
  kalpaIds: readonly TrialKalpaId[],
): number | null {
  let fraction: number | null = null;
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    const keep = kalpa.mechanics.pauseKeepFraction;
    if (keep !== undefined) {
      fraction =
        fraction === null ? keep : Math.min(fraction, keep);
    }
  }
  return fraction;
}

export function kalpaSharedPausePenaltySeconds(
  kalpaIds: readonly TrialKalpaId[],
): number | null {
  let penalty: number | null = null;
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    const seconds = kalpa.mechanics.sharedPausePenaltySeconds;
    if (seconds !== undefined) {
      penalty =
        penalty === null ? seconds : Math.max(penalty, seconds);
    }
  }
  return penalty;
}

export function kalpaSkipTimePenaltySeconds(
  kalpaIds: readonly TrialKalpaId[],
): number {
  return resolveTrialKalpas(kalpaIds).reduce(
    (sum, kalpa) =>
      sum + (kalpa.mechanics.skipTimePenaltySeconds ?? 0),
    0,
  );
}

export function kalpaMinQuestionSeconds(
  kalpaIds: readonly TrialKalpaId[],
): number | null {
  let floor: number | null = null;
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    const seconds = kalpa.mechanics.minQuestionSeconds;
    if (seconds !== undefined) {
      floor = floor === null ? seconds : Math.max(floor, seconds);
    }
  }
  return floor;
}

export function kalpaHidesTimer(
  kalpaIds: readonly TrialKalpaId[],
): boolean {
  return resolveTrialKalpas(kalpaIds).some((kalpa) =>
    Boolean(kalpa.mechanics.hideTimer),
  );
}

/**
 * Symmetric distribution on [0, 1] flatter than a truncated normal:
 * 50/50 mixture of Uniform(0, 1) and symmetric Triangular(0, 1),
 * PDF p(x) = 1.5 - 2|x - 0.5|, exact mean 0.5, standard deviation 0.25.
 */
export function sampleFlattenedUnit(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  if (clamped <= 0.5) {
    return (-0.5 + Math.sqrt(0.25 + 4 * clamped)) / 2;
  }
  return (
    1 -
    (-0.5 + Math.sqrt(0.25 + 4 * (1 - clamped))) / 2
  );
}

export function kalpaSampleTimeMultiplier(
  kalpaIds: readonly TrialKalpaId[],
  random: () => number = Math.random,
): number {
  let multiplier = 1;
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    const range = kalpa.mechanics.timeFluctuation;
    if (!range) {
      continue;
    }
    const unit = sampleFlattenedUnit(random());
    multiplier *=
      range.minMultiplier +
      (range.maxMultiplier - range.minMultiplier) * unit;
  }
  return multiplier;
}

export function kalpaDelayedObscure(
  kalpaIds: readonly TrialKalpaId[],
): TrialKalpaDelayedObscure | null {
  let count = 0;
  let afterMs: number | null = null;
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    const delayed = kalpa.mechanics.delayedObscure;
    if (!delayed || delayed.count <= 0) {
      continue;
    }
    count += delayed.count;
    afterMs =
      afterMs === null
        ? delayed.afterMs
        : Math.min(afterMs, delayed.afterMs);
  }
  return count > 0 && afterMs !== null
    ? { afterMs, count }
    : null;
}

export function kalpaChequyMaskCount(
  kalpaIds: readonly TrialKalpaId[],
): number {
  return resolveTrialKalpas(kalpaIds).reduce(
    (sum, kalpa) =>
      sum + (kalpa.mechanics.chequyMask?.count ?? 0),
    0,
  );
}

export function kalpaCardAttachments(
  kalpaIds: readonly TrialKalpaId[],
): TrialKalpaCardAttachment[] {
  const attachments: TrialKalpaCardAttachment[] = [];
  for (const kalpa of resolveTrialKalpas(kalpaIds)) {
    if (kalpa.mechanics.cardAttachment) {
      attachments.push(kalpa.mechanics.cardAttachment);
    }
  }
  return attachments;
}

export function kalpaExtraBossCount(
  kalpaIds: readonly TrialKalpaId[],
): number {
  return resolveTrialKalpas(kalpaIds).reduce(
    (sum, kalpa) =>
      sum + (kalpa.mechanics.extraBossCount ?? 0),
    0,
  );
}

export function kalpaExpandsToLevel3(
  kalpaIds: readonly TrialKalpaId[],
  rule: TrialRuleDefinition | null | undefined,
): boolean {
  if (
    !resolveTrialKalpas(kalpaIds).some((kalpa) =>
      Boolean(kalpa.mechanics.expandToLevel3),
    )
  ) {
    return false;
  }
  if (!rule) {
    return true;
  }
  if (
    rule.policy.prompt.normal.mode ===
      "gestalt-components" ||
    (rule.policy.prompt.normal.inheritedCards ?? 0) > 0
  ) {
    return false;
  }
  return true;
}
