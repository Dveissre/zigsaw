import "./styles.css";
import {
  loadComponentAtlas,
  type AtlasComponentSummary,
} from "./game/atlas";
import { CollectionStore } from "./game/collection";
import { CrisStore } from "./game/cris";
import {
  PRISM_EXCHANGE_CRIS_COST,
  PrismStore,
  exchangeCrisForPrism,
} from "./game/prism";
import {
  externalCharacterMeta,
  loadGameData,
  type GameData,
} from "./game/data";
import {
  GACHA_COST,
  GachaDrawer,
  PRISM_GACHA_COST,
  gachaWordReward,
  orderGachaSummaryCards,
  type GachaCard,
  type GachaDrawTrace,
} from "./game/gacha";
import {
  crisBalanceMarkup,
  crisIconMarkup,
  prismBalanceMarkup,
  prismIconMarkup,
} from "./ui/cris";
import {
  isDebugUnlocked,
  requestDebugAccess,
  revokeDebugAccess,
} from "./ui/debug-auth";
import {
  createGachaTutorialDialog,
  GACHA_TUTORIAL_TRIGGER_MARKUP,
  syncGachaTutorialDialog,
} from "./ui/gacha-tutorial";

const root = document.querySelector<HTMLDivElement>("#app");

if (!root) {
  throw new Error("Missing #app root element.");
}

const appRoot = root;
const appBaseUrl = new URL("../", document.baseURI).href;
const cris = new CrisStore();
const prism = new PrismStore();
const collection = new CollectionStore();
let debugUnlocked = isDebugUnlocked();
const tutorialDialog = createGachaTutorialDialog();
const debugDialog = createGachaDebugDialog();

const GACHA_DEBUG_TRIGGER_MARKUP = `
  <button
    class="corner-icon-button gacha-debug-trigger"
    type="button"
    data-gacha-debug-view
    aria-label="查看本次抽选内部状态"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m5 7 4.5 5L5 17"></path>
      <path d="M12.5 17H19"></path>
    </svg>
  </button>
`;

type Phase =
  | "loading"
  | "idle"
  | "gathering"
  | "dealing"
  | "playing"
  | "summary";

interface CollectedWord {
  char: string;
  way: number[];
  isNew: boolean;
  reward: number;
}

type DrawMode = "normal" | "prism";

let data: GameData | null = null;
let drawer: GachaDrawer | null = null;
let componentsById = new Map<number, AtlasComponentSummary>();
let drawMode: DrawMode = "normal";
let cards: GachaCard[] = [];
let cardSlots: Array<GachaCard | null> = [];
let obtainedCards: GachaCard[] = [];
let newComponentIds = new Set<number>();
let collectedWords: CollectedWord[] = [];
let phase: Phase = "loading";
let feedback = "";
let submitting = false;
let drawing = false;
let drawTrace: GachaDrawTrace | null = null;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function componentMarkup(
  name: string,
  assetUrl?: string,
): string {
  const label = escapeHtml(name);
  if (assetUrl) {
    return `<span class="component-symbol" role="img" aria-label="${label}" style="--component-mask:url(&quot;${escapeHtml(assetUrl)}&quot;)"></span>`;
  }
  return `<span class="gacha-card-glyph">${label}</span>`;
}

function isPrismMode(): boolean {
  return drawMode === "prism";
}

function canAccessPrismDraw(): boolean {
  return debugUnlocked || prism.hasEverObtained();
}

function collectedComponentIds(): Set<number> {
  const result = new Set<number>();
  for (const symbolId of componentsById.keys()) {
    if (collection.hasComponent(symbolId)) {
      result.add(symbolId);
    }
  }
  return result;
}

function uncollectedDrawableCount(): number {
  if (!drawer) {
    return 0;
  }
  return drawer.uncollectedDrawableComponents(
    collectedComponentIds(),
  ).length;
}

function costMarkup(mode: DrawMode = drawMode): string {
  if (mode === "prism") {
    return `
      <span class="gacha-cost is-prism">
        ${prismIconMarkup()}
        <strong>${PRISM_GACHA_COST}</strong>
      </span>
    `;
  }
  return `
    <span class="gacha-cost">
      ${crisIconMarkup()}
      <strong>${GACHA_COST}</strong>
    </span>
  `;
}

function modeSwitchMarkup(): string {
  if (phase !== "idle" && phase !== "summary") {
    return "";
  }
  if (isPrismMode()) {
    return `
      <button class="gacha-mode-switch is-to-normal" type="button" data-gacha-mode-switch="normal">
        ${crisIconMarkup()}
        <span>返回普通抽选</span>
      </button>
    `;
  }
  if (!canAccessPrismDraw()) {
    return "";
  }
  return `
    <button class="gacha-mode-switch is-to-prism" type="button" data-gacha-mode-switch="prism">
      ${prismIconMarkup()}
      <span>进入聚光抽选</span>
    </button>
  `;
}

function shell(content: string): string {
  const prismMode = isPrismMode();
  return `
    <div class="app-shell page-gacha ${prismMode ? "is-prism-mode" : ""}">
      <button class="advanced-corner" type="button" data-gacha-advanced aria-label="调试入口" aria-pressed="${debugUnlocked}"></button>
      ${
        prismMode
          ? prismBalanceMarkup(prism.load(), debugUnlocked)
          : crisBalanceMarkup(cris.load(), debugUnlocked)
      }
      <div class="gacha-corner-actions">
        ${debugUnlocked ? GACHA_DEBUG_TRIGGER_MARKUP : ""}
        ${GACHA_TUTORIAL_TRIGGER_MARKUP}
        <a class="atlas-home" href="../" aria-label="返回主页">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 11 12 3.8l8.5 7.2"></path>
            <path d="M6.4 9.4v10.7h11.2V9.4"></path>
            <path d="M9.8 20.1v-6.2h4.4v6.2"></path>
          </svg>
        </a>
      </div>
      <header class="masthead">
        <h1 class="wordmark">ZI<span>GSAW</span></h1>
      </header>
      <main class="gacha-page-screen">
        <section class="gacha-page-surface">
          <header class="gacha-page-heading">
            <div class="gacha-heading-copy">
              <div class="tutorial-kicker">${prismMode ? "FOCAL PRISM DRAW" : "WRITING DESK"}</div>
              <h1>${prismMode ? "聚光抽选" : "写字台"}</h1>
            </div>
            ${modeSwitchMarkup()}
          </header>
          ${content}
        </section>
      </main>
    </div>
  `;
}

function cardBackMarkup(index: number): string {
  return `
    <span class="gacha-card-face gacha-card-back" style="--card-index:${index}">
      ${isPrismMode() ? prismIconMarkup() : crisIconMarkup()}
    </span>
  `;
}

function frontClass(card: GachaCard): string {
  return `rarity-${card.rarity.toLowerCase()}`;
}

function frontCardMarkup(
  card: GachaCard,
  index: number,
  flip = false,
  isNew = false,
): string {
  const component = data?.component(card.symbolId);
  if (!component) {
    return "";
  }
  const front = `
    <span class="gacha-card-face gacha-card-front ${frontClass(card)}">
      <span class="gacha-card-rarity">${card.rarity}</span>
      <span class="gacha-card-content">
        ${componentMarkup(component.name, component.assetUrl)}
      </span>
    </span>
  `;
  if (flip) {
    return `
      <div class="gacha-card gacha-flip-card ${frontClass(card)}" data-gacha-card="${card.uid}" data-gacha-symbol="${card.symbolId}" style="--card-index:${index}" aria-label="${card.rarity} ${escapeHtml(component.name)}">
        <span class="gacha-card-inner">
          ${cardBackMarkup(index)}
          ${front}
        </span>
      </div>
    `;
  }
  return `
    <div class="gacha-card ${frontClass(card)}" data-gacha-card="${card.uid}" data-gacha-symbol="${card.symbolId}" style="--card-index:${index}" aria-label="${card.rarity} ${escapeHtml(component.name)}">
      <span class="gacha-card-rarity">${card.rarity}</span>
      <span class="gacha-card-content">
        ${componentMarkup(component.name, component.assetUrl)}
      </span>
      ${isNew ? '<span class="gacha-new">NEW!</span>' : ""}
    </div>
  `;
}

function partCardMarkup(symbolId: number): string {
  const component = data?.component(symbolId);
  const rarity = componentsById.get(symbolId)?.rarity ?? "N";
  return `
    <span class="gacha-part-card rarity-${rarity.toLowerCase()}" aria-label="${rarity} ${escapeHtml(component?.name ?? "?")}">
      ${componentMarkup(component?.name ?? "?", component?.assetUrl)}
    </span>
  `;
}

function wordMeta(char: string): string {
  if (!data) {
    return "";
  }
  return (
    data.answerMeta(char) ||
    externalCharacterMeta(char).replace(/[（）]/g, "")
  );
}

function wordClass(char: string): string {
  if (!data) {
    return "";
  }
  const level = data.levels.get(char);
  if (level === 2) {
    return "is-level-2";
  }
  if (level === 3) {
    return "is-level-3";
  }
  if (level === 1) {
    return "is-level-1";
  }
  return data.exOrder.includes(char) ? "is-ex" : "is-external";
}

function debugTraceMarkup(): string {
  if (!drawTrace) {
    return '<div class="gacha-debug-empty">尚未抽选</div>';
  }
  const guaranteedSection =
    drawTrace.guaranteedNewSymbolId !== undefined
      ? `
        <section class="gacha-debug-section">
          <header>
            <h3>聚光保底新部件</h3>
            <span>1</span>
          </header>
          <div class="gacha-debug-parts gacha-debug-filler">
            ${partCardMarkup(drawTrace.guaranteedNewSymbolId)}
          </div>
        </section>
      `
      : drawTrace.highRarityFallback
        ? `
          <section class="gacha-debug-section">
            <header>
              <h3>满图鉴高稀有度抽选</h3>
              <span>最低 SR</span>
            </header>
          </section>
        `
        : "";
  return `
    <div class="gacha-debug-state">
      ${guaranteedSection}
      <section class="gacha-debug-section">
        <header>
          <h3>整字抽取</h3>
          <span>${drawTrace.decompositions.length}</span>
        </header>
        <div class="gacha-debug-ways">
          ${drawTrace.decompositions
            .map(
              (entry) => `
                <div class="gacha-debug-way">
                  <strong>${escapeHtml(entry.char)}</strong>
                  <span class="gacha-debug-arrow" aria-hidden="true"></span>
                  <div class="gacha-debug-parts">
                    ${entry.way.map(partCardMarkup).join("")}
                  </div>
                  <span class="gacha-debug-rarity">${entry.rarity}</span>
                </div>
              `,
            )
            .join("")}
        </div>
      </section>
      <section class="gacha-debug-section">
        <header>
          <h3>补位装填</h3>
          <span>${drawTrace.fillerCards.length}</span>
        </header>
        <div class="gacha-debug-parts gacha-debug-filler">
          ${drawTrace.fillerCards
            .map((card) => partCardMarkup(card.symbolId))
            .join("")}
        </div>
      </section>
    </div>
  `;
}

function createGachaDebugDialog(): HTMLDialogElement {
  const dialog = document.createElement("dialog");
  dialog.className = "gacha-debug-dialog";
  dialog.setAttribute(
    "aria-labelledby",
    "gacha-debug-dialog-title",
  );
  dialog.innerHTML = `
    <article class="gacha-debug-panel">
      <header class="gacha-debug-header">
        <div>
          <div class="game-settings-kicker">DEBUG STATE</div>
          <h2 id="gacha-debug-dialog-title">本次抽选</h2>
        </div>
        <button class="char-detail-close game-settings-close" type="button" data-gacha-debug-close aria-label="关闭">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 4 20 20M20 4 4 20"></path>
          </svg>
        </button>
      </header>
      <div class="gacha-debug-content" data-gacha-debug-content></div>
    </article>
  `;
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      dialog.close();
    }
  });
  dialog
    .querySelector<HTMLButtonElement>("[data-gacha-debug-close]")
    ?.addEventListener("click", () => dialog.close());
  document.body.append(dialog);
  return dialog;
}

function openGachaDebugDialog(): void {
  const content = debugDialog.querySelector<HTMLElement>(
    "[data-gacha-debug-content]",
  );
  if (content) {
    content.innerHTML = debugTraceMarkup();
  }
  if (!debugDialog.open) {
    debugDialog.showModal();
  }
}

function refreshCurrencyBalance(): void {
  const balance = appRoot.querySelector<HTMLElement>(".corner-cris");
  if (balance) {
    balance.outerHTML = isPrismMode()
      ? prismBalanceMarkup(prism.load(), debugUnlocked)
      : crisBalanceMarkup(cris.load(), debugUnlocked);
  }
}

function refreshDebugControls(): void {
  document
    .querySelectorAll<HTMLButtonElement>("[data-gacha-advanced]")
    .forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(debugUnlocked),
      );
    });
  refreshCurrencyBalance();
  const actions = appRoot.querySelector<HTMLElement>(
    ".gacha-corner-actions",
  );
  const existingTrigger = actions?.querySelector(
    "[data-gacha-debug-view]",
  );
  if (debugUnlocked && actions && !existingTrigger) {
    actions.insertAdjacentHTML(
      "afterbegin",
      GACHA_DEBUG_TRIGGER_MARKUP,
    );
  } else if (!debugUnlocked) {
    existingTrigger?.remove();
    if (debugDialog.open) {
      debugDialog.close();
    }
  }
}

async function toggleGachaDebug(): Promise<void> {
  if (debugUnlocked) {
    revokeDebugAccess();
    debugUnlocked = false;
    if (
      isPrismMode() &&
      !canAccessPrismDraw() &&
      (phase === "idle" || phase === "summary")
    ) {
      drawMode = "normal";
      feedback = "";
    }
    if (phase === "idle") {
      renderIdle();
    } else if (phase === "summary") {
      renderSummary();
    } else {
      refreshDebugControls();
    }
    return;
  }
  if (!(await requestDebugAccess())) {
    return;
  }
  debugUnlocked = true;
  if (phase === "idle") {
    renderIdle();
  } else if (phase === "summary") {
    renderSummary();
  } else {
    refreshDebugControls();
  }
}

function obtainedRowsMarkup(): string {
  if (collectedWords.length === 0) {
    return "";
  }
  return `
    <div class="gacha-obtained-list" aria-label="本次抽选已组成的汉字">
      ${collectedWords
        .map(
          (entry) => `
            <div class="gacha-obtained-row">
              <div class="gacha-result-word ${wordClass(entry.char)}">
                <strong>${escapeHtml(entry.char)}</strong>
                <small>${escapeHtml(wordMeta(entry.char))}</small>
              </div>
              <div class="gacha-result-parts">
                ${entry.way.map(partCardMarkup).join("")}
              </div>
            </div>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderLoading(): void {
  phase = "loading";
  appRoot.innerHTML = shell(
    `<div class="gacha-state">载入中</div>`,
  );
}

function prismExchangeMarkup(): string {
  const crisBalance = cris.load();
  const canExchange = crisBalance >= PRISM_EXCHANGE_CRIS_COST;
  return `
    <section class="gacha-prism-exchange" data-prism-exchange aria-label="分光水晶兑换聚光棱镜">
      <div class="gacha-prism-exchange-info">
        <div class="gacha-prism-exchange-rate">
          <span class="gacha-exchange-token is-cris">${crisIconMarkup()}<strong>${PRISM_EXCHANGE_CRIS_COST}</strong></span>
          <svg class="gacha-exchange-arrow" viewBox="0 0 24 16" aria-hidden="true">
            <path d="M2 8h19M15 3l6 5-6 5"></path>
          </svg>
          <span class="gacha-exchange-token is-prism">${prismIconMarkup()}<strong>1</strong></span>
        </div>
        <span class="gacha-prism-exchange-balance" data-prism-exchange-cris>持有 ${crisIconMarkup()}<strong>${crisBalance}</strong></span>
      </div>
      <button class="gacha-prism-exchange-button" type="button" data-prism-exchange-submit ${canExchange ? "" : "disabled"}>兑换</button>
    </section>
  `;
}

function renderIdle(): void {
  phase = "idle";
  const prismMode = isPrismMode();
  const balance = prismMode ? prism.load() : cris.load();
  const cost = prismMode ? PRISM_GACHA_COST : GACHA_COST;
  const uncollectedCount = prismMode ? uncollectedDrawableCount() : 0;
  const allCollected = prismMode && Boolean(drawer) && uncollectedCount === 0;
  const canDraw = Boolean(drawer) && balance >= cost;
  const cardIcon = prismMode ? prismIconMarkup() : crisIconMarkup();
  const scattered = Array.from(
    { length: 5 },
    (_, index) =>
      `<span class="gacha-back-card" style="--deck-index:${index}">${cardIcon}</span>`,
  ).join("");
  const drawButtonLabel =
    balance < cost
      ? `<span class="gacha-cost ${prismMode ? "is-prism" : ""}">${cardIcon}<span>不足</span></span>`
      : `<span>抽取十张 · </span>${costMarkup()}`;
  appRoot.innerHTML = shell(`
    <div class="gacha-idle ${prismMode ? "is-prism-idle" : ""}">
      <div class="gacha-deck ${prismMode ? "is-prism-deck" : ""}" aria-hidden="true">
        ${scattered}
        ${prismMode ? '<span class="gacha-prism-aura"></span><span class="gacha-prism-ring"></span>' : ""}
      </div>
      <div class="gacha-idle-action-group">
        <button class="primary-action gacha-draw-button ${prismMode ? "is-prism-button" : ""}" type="button" data-gacha-start ${canDraw ? "" : "disabled"}>
          ${drawButtonLabel}
        </button>
        ${
          prismMode
            ? `<p class="gacha-prism-note" data-gacha-prism-note>${
                allCollected
                  ? "部件图鉴已全收录 · 已切换为高稀有度抽选（最低 SR）"
                  : `当前余 ${uncollectedCount} 枚未收录`
              }</p>`
            : ""
        }
      </div>
      ${feedback ? `<p class="gacha-feedback">${escapeHtml(feedback)}</p>` : ""}
      ${prismMode ? prismExchangeMarkup() : ""}
    </div>
  `);
  appRoot
    .querySelector<HTMLButtonElement>("[data-gacha-start]")
    ?.addEventListener("click", () => {
      void startDraw();
    });
  appRoot
    .querySelector<HTMLButtonElement>("[data-prism-exchange-submit]")
    ?.addEventListener("click", () => {
      const result = exchangeCrisForPrism(cris, prism, 1);
      if (!result.ok) {
        feedback = "Cris 不足";
        renderIdle();
        return;
      }
      feedback = "";
      renderIdle();
    });
}

function renderDealing(): void {
  phase = "dealing";
  const prismMode = isPrismMode();
  appRoot.innerHTML = shell(`
    <div class="gacha-hand gacha-dealing-hand ${prismMode ? "is-prism-dealing" : ""}">
      ${prismMode ? '<span class="gacha-prism-deal-beam" aria-hidden="true"></span>' : ""}
      ${cards.map((card, index) => frontCardMarkup(card, index, true)).join("")}
    </div>
  `);
}

function renderHand(): void {
  if (!data) {
    return;
  }
  phase = "playing";
  appRoot.innerHTML = shell(`
    <div class="gacha-playing">
      <div class="gacha-card-box">
        <button class="gacha-finish-button" type="button" data-gacha-finish>结算本轮</button>
        <div class="gacha-hand">
          ${cardSlots
            .map((card, index) =>
              card
                ? frontCardMarkup(card, index)
                : `<span class="gacha-card is-empty-slot" style="--card-index:${index}" aria-hidden="true"></span>`,
            )
            .join("")}
        </div>
      </div>
      <div class="gacha-submit-row">
        <input data-gacha-answer type="text" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="组字答案">
        <button class="primary-action" type="button" data-gacha-submit>提交</button>
      </div>
      ${obtainedRowsMarkup()}
    </div>
  `);

  const input =
    appRoot.querySelector<HTMLInputElement>("[data-gacha-answer]");
  input?.focus();
  appRoot
    .querySelector<HTMLButtonElement>("[data-gacha-submit]")
    ?.addEventListener("click", () => {
      void submitWord(input?.value ?? "");
    });
  appRoot
    .querySelector<HTMLButtonElement>("[data-gacha-finish]")
    ?.addEventListener("click", () => {
      void finishDraw();
    });
  input?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      void submitWord(input.value);
    }
  });
  input?.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");
    input
      .closest(".gacha-submit-row")
      ?.classList.remove("is-wrong");
  });
}

function renderSummary(): void {
  phase = "summary";
  const totalReward = collectedWords.reduce(
    (total, entry) => total + entry.reward,
    0,
  );
  const prismMode = isPrismMode();
  const summaryEntries = orderGachaSummaryCards(
    obtainedCards,
    newComponentIds,
    prismMode,
  );
  const hasObtainedCards = summaryEntries.length > 0;
  const balance = prismMode ? prism.load() : cris.load();
  const cost = prismMode ? PRISM_GACHA_COST : GACHA_COST;
  const canDrawAgain = balance >= cost;
  const againLabel = `<span>再抽一次 · </span>${costMarkup()}`;
  appRoot.innerHTML = shell(`
    <div class="gacha-summary ${prismMode ? "is-prism-summary" : ""}">
      <h2>${prismMode ? "聚光抽选结果" : "抽选结果"}</h2>
      ${
        totalReward > 0
          ? `<div class="result-cris gacha-result-cris" aria-label="本次共获得分光水晶 ${totalReward}">
              ${crisIconMarkup()}<strong>+${totalReward}</strong>
            </div>`
          : ""
      }
      <div class="gacha-summary-cards ${hasObtainedCards ? "" : "is-empty"}" aria-label="本次抽到的部件卡">
        ${
          hasObtainedCards
            ? summaryEntries
                .map(({ card, isNew }, index) =>
                  frontCardMarkup(card, index, false, isNew),
                )
                .join("")
            : '<span class="atlas-component-card is-locked gacha-summary-locked-card" role="img" aria-label="未获得部件"></span>'
        }
      </div>
      ${
        collectedWords.length
          ? `<div class="gacha-summary-words">
              <div class="gacha-word-list">
                ${collectedWords
                  .map(
                    (entry) => `
                      <div class="gacha-word-card ${wordClass(entry.char)}">
                        <strong>${escapeHtml(entry.char)}</strong>
                        <small>${escapeHtml(wordMeta(entry.char))}</small>
                      </div>
                    `,
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }
      <div class="gacha-summary-actions">
        <button class="primary-action ${prismMode ? "is-prism-button" : ""}" type="button" data-gacha-again ${canDrawAgain ? "" : "disabled"}>
          ${againLabel}
        </button>
        <button type="button" data-gacha-exit>退出</button>
      </div>
      ${feedback ? `<p class="gacha-feedback">${escapeHtml(feedback)}</p>` : ""}
    </div>
  `);
  appRoot
    .querySelector<HTMLButtonElement>("[data-gacha-again]")
    ?.addEventListener("click", () => {
      void startDraw();
    });
  appRoot
    .querySelector<HTMLButtonElement>("[data-gacha-exit]")
    ?.addEventListener("click", () => {
      window.location.href = "../";
    });
}

async function startDraw(): Promise<void> {
  if (drawing || !drawer || phase === "dealing") {
    return;
  }
  const prismMode = isPrismMode();
  let nextCards: GachaCard[];
  try {
    nextCards = prismMode
      ? drawer.drawGuaranteedNew(collectedComponentIds())
      : drawer.draw();
  } catch {
    feedback = "抽选生成失败";
    renderIdle();
    return;
  }
  if (prismMode) {
    if (!prism.spend(PRISM_GACHA_COST)) {
      feedback = "聚光棱镜不足";
      renderIdle();
      return;
    }
  } else if (!cris.spend(GACHA_COST)) {
    feedback = "Cris 不足";
    renderIdle();
    return;
  }
  drawTrace = drawer.lastTrace;

  drawing = true;
  refreshCurrencyBalance();

  cards = [...nextCards];
  cardSlots = [...nextCards];
  obtainedCards = [];
  newComponentIds = new Set();
  collectedWords = [];
  feedback = "";
  if (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    drawing = false;
    renderHand();
    return;
  }

  phase = "gathering";
  appRoot.querySelector(".gacha-deck")?.classList.add("is-gathering");
  await wait(prismMode ? 400 : 320);
  renderDealing();
  await nextFrame();
  const hand =
    appRoot.querySelector<HTMLElement>(".gacha-dealing-hand");
  hand?.classList.add("is-dealing");
  await wait(prismMode ? 540 : 480);
  hand?.classList.add("is-flipping");
  await wait(prismMode ? 1160 : 1080);
  drawing = false;
  renderHand();
}

async function showWordReward(
  usedUids: Set<number>,
  reward: number,
): Promise<void> {
  if (
    reward <= 0 ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  const firstUsedSlotIndex = cardSlots.findIndex(
    (card) => card && usedUids.has(card.uid),
  );
  if (firstUsedSlotIndex < 0) {
    return;
  }
  const firstUsedCard = cardSlots[firstUsedSlotIndex];
  const cardElement = appRoot.querySelector<HTMLElement>(
    `[data-gacha-card="${firstUsedCard?.uid}"]`,
  );
  if (!cardElement) {
    return;
  }

  const rewardElement = document.createElement("span");
  rewardElement.className = "gacha-hand-reward";
  rewardElement.style.setProperty(
    "--card-index",
    String(firstUsedSlotIndex),
  );
  rewardElement.setAttribute("role", "status");
  rewardElement.setAttribute(
    "aria-label",
    `获得分光水晶 ${reward}`,
  );
  rewardElement.innerHTML = `${crisIconMarkup()}<strong>+${reward}</strong>`;
  cardElement.replaceWith(rewardElement);

  await wait(560);
  rewardElement.classList.add("is-leaving");
  await wait(180);
}

async function submitWord(rawValue: string): Promise<void> {
  if (
    phase !== "playing" ||
    submitting ||
    !drawer ||
    !data
  ) {
    return;
  }
  const answer = rawValue.trim();
  if (!answer) {
    flashInvalidAnswer();
    return;
  }
  const submission = drawer.findSubmission(answer, cards);
  if (!submission) {
    flashInvalidAnswer();
    return;
  }
  submitting = true;

  for (const uid of submission.usedUids) {
    appRoot
      .querySelector<HTMLElement>(
        `[data-gacha-card="${uid}"]`,
      )
      ?.classList.add("is-used");
  }
  await wait(
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 220,
  );

  const reward = gachaWordReward(submission.way.length);
  if (reward > 0) {
    cris.add(reward);
    refreshCurrencyBalance();
    await showWordReward(
      new Set(submission.usedUids),
      reward,
    );
  }
  const wasNew = !collection.hasSeenChar(answer);
  const usedCards = cards.filter((card) =>
    submission.usedUids.includes(card.uid),
  );
  for (const card of usedCards) {
    if (
      !collection.hasComponent(card.symbolId) &&
      !newComponentIds.has(card.symbolId)
    ) {
      newComponentIds.add(card.symbolId);
    }
  }
  cards = submission.remainingCards;
  const usedUids = new Set(submission.usedUids);
  cardSlots = cardSlots.map((card) =>
    card && usedUids.has(card.uid) ? null : card,
  );
  collection.recordEncounter(
    answer,
    submission.way,
    !data.levels.has(answer),
    false,
  );
  collectedWords.push({
    char: answer,
    way: submission.way,
    isNew: wasNew,
    reward,
  });
  obtainedCards.push(...usedCards);
  feedback = "";
  const finished =
    cards.length === 0 || !drawer.hasPossibleWord(cards);
  if (finished) {
    if (cards.length > 0) {
      appRoot
        .querySelector<HTMLElement>(".gacha-hand")
        ?.classList.add("is-collecting");
      await wait(
        window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches
          ? 0
          : 320,
      );
    }
    renderSummary();
    submitting = false;
  } else {
    submitting = false;
    renderHand();
  }
}

function flashInvalidAnswer(): void {
  const input =
    appRoot.querySelector<HTMLInputElement>("[data-gacha-answer]");
  const row = input?.closest<HTMLElement>(".gacha-submit-row");
  if (!input || !row) {
    return;
  }
  row.classList.remove("is-wrong");
  void row.offsetWidth;
  row.classList.add("is-wrong");
  input.setAttribute("aria-invalid", "true");
  input.focus();
  input.select();
}

async function finishDraw(): Promise<void> {
  if (phase !== "playing" || submitting) {
    return;
  }
  submitting = true;
  if (cards.length > 0) {
    appRoot
      .querySelector<HTMLElement>(".gacha-hand")
      ?.classList.add("is-collecting");
    await wait(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 320,
    );
  }
  submitting = false;
  renderSummary();
}

function wait(duration: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, duration);
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }
  if (target.hasAttribute("data-debug-cris")) {
    target.value = String(cris.set(Number(target.value)));
    if (phase === "idle") {
      renderIdle();
    } else if (phase === "summary") {
      renderSummary();
    }
    return;
  }
  if (target.hasAttribute("data-debug-prism")) {
    target.value = String(prism.set(Number(target.value)));
    if (phase === "idle") {
      renderIdle();
    } else if (phase === "summary") {
      renderSummary();
    }
  }
});

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) {
    return;
  }
  const switchButton = target.closest<HTMLButtonElement>(
    "[data-gacha-mode-switch]",
  );
  if (switchButton) {
    if (drawing || submitting || phase === "playing" || phase === "dealing" || phase === "gathering") {
      return;
    }
    const nextMode =
      switchButton.dataset.gachaModeSwitch === "prism"
        ? "prism"
        : "normal";
    if (nextMode === "prism" && !canAccessPrismDraw()) {
      return;
    }
    if (nextMode !== drawMode) {
      drawMode = nextMode;
      feedback = "";
      renderIdle();
    }
    return;
  }
  if (target.closest("[data-gacha-advanced]")) {
    void toggleGachaDebug();
    return;
  }
  if (target.closest("[data-gacha-debug-view]")) {
    openGachaDebugDialog();
    return;
  }
  if (
    !target.closest("[data-gacha-tutorial-trigger]") ||
    tutorialDialog.open ||
    document.querySelector("dialog[open]")
  ) {
    return;
  }
  syncGachaTutorialDialog(tutorialDialog, prism.hasEverObtained());
  tutorialDialog.showModal();
});

renderLoading();
void Promise.all([
  loadGameData(appBaseUrl),
  loadComponentAtlas(document.baseURI),
]).then(([loadedData, atlas]) => {
  data = loadedData;
  componentsById = new Map(
    atlas.components.map((component) => [
      component.symbolId,
      component,
    ]),
  );
  collection.reconcile(
    loadedData.ways,
    (symbolId) => loadedData.component(symbolId).name,
    atlas.sourceHash,
    (char) => !loadedData.levels.has(char),
  );
  drawer = new GachaDrawer(loadedData, atlas.components);
  renderIdle();
}).catch(() => {
  appRoot.innerHTML = shell(
    `<div class="gacha-state is-error">写字台读取失败</div>`,
  );
});
