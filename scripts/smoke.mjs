import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const browserPath =
  process.env.CHROME_PATH ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const targetUrl = process.env.APP_URL ?? "http://127.0.0.1:5173/";
const symData = JSON.parse(
  readFileSync("public/data/char_sym.json", "utf8"),
);
const schoolData = JSON.parse(
  readFileSync("public/data/char-school.json", "utf8"),
);
const componentAssets = JSON.parse(
  readFileSync("public/data/component-assets.json", "utf8"),
);
const componentAtlas = JSON.parse(
  readFileSync("public/data/component-atlas.json", "utf8"),
);

const questionsByParts = new Map();
for (const [char, ways] of Object.entries(symData.chars)) {
  for (const way of ways) {
    const names = way.map(
      (symbolId) => symData.symbols[String(symbolId)],
    );
    const key = [...names]
      .sort()
      .join("\u0001");
    const chars = questionsByParts.get(key) ?? [];
    chars.push(char);
    questionsByParts.set(key, chars);
  }
}

const browser = await chromium.launch({
  executablePath: browserPath,
  headless: true,
});

try {
  const context = await browser.newContext({
    viewport: { width: 900, height: 800 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const readDisplayedParts = () =>
    page.locator(".part").evaluateAll((parts) =>
      parts.map((part) => {
        const text = part.textContent?.trim().replace("（国字框）", "");
        return text || part.querySelector("[role='img']")?.getAttribute("aria-label") || "";
      }),
    );

  await page.goto(targetUrl, { waitUntil: "networkidle" });
  await page.locator(".start-button:not([disabled])").waitFor();
  await page.waitForFunction(
    () =>
      Boolean(
        document
          .querySelector(".page-start")
          ?.style.getPropertyValue("--start-drop"),
      ),
  );
  assert.equal(await page.title(), "ZIGSAW");
  const startPosition = await page.evaluate(() => {
    const masthead = document
      .querySelector(".masthead")
      ?.getBoundingClientRect();
    const form = document
      .querySelector(".settings-form")
      ?.getBoundingClientRect();
    return {
      drop: Number.parseFloat(
        getComputedStyle(document.querySelector(".page-start"))
          .getPropertyValue("--start-drop"),
      ),
      centerRatio:
        masthead && form
          ? (masthead.top + form.bottom) / 2 / innerHeight
          : -1,
    };
  });
  assert.ok(startPosition.drop > 20);
  assert.ok(startPosition.centerRatio >= 0.39);
  assert.ok(startPosition.centerRatio <= 0.5);
  const tutorialTrigger = page.getByRole("button", { name: "游玩方法" });
  const tutorialPosition = await tutorialTrigger.evaluate((button) => {
    const box = button.getBoundingClientRect();
    const shell = button.closest(".app-shell")?.getBoundingClientRect();
    const actions = button
      .closest(".corner-actions")
      ?.getBoundingClientRect();
    return {
      topInset: shell ? box.top - shell.top : -1,
      rightInset: shell ? shell.right - box.right : -1,
      actionsRightInset:
        shell && actions ? shell.right - actions.right : -1,
    };
  });
  assert.ok(tutorialPosition.topInset >= 10);
  const expectedTutorialRightInset = await tutorialTrigger.evaluate(
    (button) => {
      const shell = button.closest(".app-shell");
      return shell
        ? Math.max(18, (shell.getBoundingClientRect().width - 620) / 2)
        : 18;
    },
  );
  assert.ok(
    Math.abs(
      tutorialPosition.actionsRightInset - expectedTutorialRightInset,
    ) <= 1,
  );
  assert.ok(tutorialPosition.rightInset > expectedTutorialRightInset);
  assert.equal((await tutorialTrigger.textContent())?.trim(), "");
  assert.equal(
    await tutorialTrigger.locator("svg circle").count(),
    1,
  );
  await tutorialTrigger.click();
  await page.locator("#tutorial-dialog[open]").waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "游玩方法", exact: true }).count(),
    1,
  );
  const tutorialTitle = page.locator(".tutorial-title-button");
  await tutorialTitle.click();
  await page.waitForTimeout(700);
  assert.equal(
    await tutorialTitle.getAttribute("class"),
    "tutorial-title-button is-easter-egg-active",
  );
  assert.match(
    await page.locator(".tutorial-title-dye").evaluate(
      (dye) => getComputedStyle(dye).backgroundImage,
    ),
    /linear-gradient.*rgb\(128, 0, 128\).*rgb\(244, 142, 0\)/,
  );
  assert.equal(
    await page.locator(".tutorial-title-label").evaluate(
      (label) => getComputedStyle(label).clipPath,
    ),
    "inset(0px 0px 0px 100%)",
  );
  const titleGlyphAlignment = await page.evaluate(() => {
    const label = document
      .querySelector(".tutorial-title-label")
      ?.getBoundingClientRect();
    const dye = document
      .querySelector(".tutorial-title-dye")
      ?.getBoundingClientRect();
    return label && dye
      ? {
          left: Math.abs(label.left - dye.left),
          top: Math.abs(label.top - dye.top),
        }
      : { left: Infinity, top: Infinity };
  });
  assert.ok(titleGlyphAlignment.left <= 0.5);
  assert.ok(titleGlyphAlignment.top <= 0.5);
  await page.waitForTimeout(180);
  assert.equal(
    await tutorialTitle.getAttribute("class"),
    "tutorial-title-button is-easter-egg-active",
  );
  assert.equal(
    await page.locator(".tutorial-title-dye").evaluate(
      (element) => getComputedStyle(element).opacity,
    ),
    "1",
  );
  await page.evaluate(() => {
    window.__openedTutorialUrl = "";
    window.open = (url) => {
      window.__openedTutorialUrl = String(url);
      return null;
    };
  });
  await tutorialTitle.click();
  await page.waitForTimeout(600);
  assert.equal(
    await tutorialTitle.getAttribute("class"),
    "tutorial-title-button is-easter-egg-active is-sweep-active",
  );
  assert.match(
    await page.locator(".tutorial-title-reveal").innerText(),
    /BY\s+背面８回宙返り/,
  );
  await page.mouse.move(8, 8);
  await page.waitForTimeout(50);
  assert.equal(
    await tutorialTitle.getAttribute("class"),
    "tutorial-title-button is-easter-egg-active",
  );
  assert.equal(
    await page.locator(".tutorial-title-label").evaluate(
      (element) => getComputedStyle(element).clipPath,
    ),
    "inset(0px 0px 0px 100%)",
  );
  await page.waitForTimeout(550);
  assert.equal(
    await page.locator(".tutorial-title-reveal").evaluate(
      (element) => getComputedStyle(element).opacity,
    ),
    "0",
  );
  await tutorialTitle.hover();
  await page.waitForTimeout(600);
  assert.equal(
    await tutorialTitle.getAttribute("class"),
    "tutorial-title-button is-easter-egg-active is-sweep-active",
  );
  await tutorialTitle.dispatchEvent("pointerleave", {
    pointerType: "touch",
  });
  await page.waitForTimeout(100);
  assert.match(
    await tutorialTitle.getAttribute("class"),
    /is-sweep-active/,
  );
  await tutorialTitle.click();
  assert.equal(
    await page.evaluate(() => window.__openedTutorialUrl),
    "https://www.bilibili.com/video/BV1WqQVY2Euv/",
  );
  assert.deepEqual(
    await page.locator(".tutorial-part").allTextContents(),
    ["寸", "木", "又"],
  );
  const tutorialPartDot = await page
    .locator(".tutorial-part")
    .first()
    .evaluate((part) => {
      const dot = getComputedStyle(part, "::after");
      return {
        content: dot.content,
        color: dot.backgroundColor,
      };
    });
  assert.notEqual(tutorialPartDot.content, "none");
  assert.equal(tutorialPartDot.color, "rgb(161, 55, 48)");
  assert.equal(await page.locator(".tutorial-stage-card").count(), 3);
  assert.equal(await page.locator(".tutorial-mode-card").count(), 2);
  assert.equal(
    await page.locator("[data-tutorial-trial-title]").innerText(),
    "试炼模式",
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-locked] .trial-lock-emblem-svg").count(),
    1,
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-torn]").isHidden(),
    true,
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-unlocked]").isHidden(),
    true,
  );
  const tutorialText = await page.locator("#tutorial-dialog").innerText();
  for (const text of [
    "在倒计时耗尽前，将部件重组成正确的汉字！",
    "有些部件的不同形态会归于一类",
    "部件的归类与拆分方式包含大量主观意见，如有错讹请联系作者",
    "在渐进的难度曲线下一路向前突进！",
    "每个阶段共5题，各阶段所取的通规字表区间会逐步后移。",
    "到达字表末端后，将进入阶段EX……会有什么呢？",
    "阶段EX可在设置中关闭",
    "未开放",
    "练习模式",
    "有更多可调整设置，换题次数不限。",
    "适合对全字表进行练习，尽可能多地答对吧！",
    "练习模式无法解锁图鉴或获得分光水晶",
    "挑战模式中遇到的汉字与部件会自动收录。",
    "点击部件卡片可查看关联汉字、完成度与里程碑。",
    "以更高的收集度为目标吧！",
    "Created by fukurei",
  ]) {
    assert.ok(tutorialText.includes(text), text);
  }
  assert.match(
    (await page.locator(".tutorial-section").nth(1).innerText()).replace(
      /\s+/g,
      "",
    ),
    /挑战结算时，将获得分光水晶，可在写字台使用。/,
  );
  assert.equal(await page.locator(".tutorial-atlas-card").count(), 5);
  assert.equal(
    await page
      .locator(".tutorial-section")
      .nth(4)
      .locator("p.tutorial-copy")
      .count(),
    3,
  );
  assert.deepEqual(
    await page
      .locator(".tutorial-section")
      .nth(4)
      .locator("p.tutorial-copy")
      .evaluateAll((paragraphs) =>
        paragraphs
          .slice(1)
          .map((paragraph) => getComputedStyle(paragraph).marginTop),
      ),
    ["7px", "7px"],
  );
  assert.equal(
    await page
      .locator(".tutorial-award-cris")
      .evaluate((element) => getComputedStyle(element).color),
    "rgb(161, 55, 48)",
  );
  assert.equal(
    await page.locator(".tutorial-award-cris .cris-icon").count(),
    1,
  );
  assert.deepEqual(
    await page.locator(".tutorial-atlas-card b").allTextContents(),
    ["木", "夕", "衣", "与"],
  );
  assert.equal(
    await page
      .locator(".tutorial-atlas-card.rarity-ssr small")
      .innerText(),
    "5",
  );
  assert.equal(
    await page.locator(".tutorial-disclaimer").first().innerText(),
    "部件的归类与拆分方式包含大量主观意见，如有错讹请联系作者",
  );
  assert.equal(
    await page.locator(".tutorial-ex-name").evaluate(
      (element) => {
        const style = getComputedStyle(element);
        return `${style.fontWeight}|${style.color}`;
      },
    ),
    "700|rgb(112, 74, 134)",
  );
  const tutorialReturn = page
    .locator("#tutorial-dialog")
    .getByRole("button", { name: "返回", exact: true });
  await tutorialReturn.waitFor();
  await tutorialReturn.click();
  assert.equal(
    await page.locator("#tutorial-dialog").evaluate(
      (dialog) => dialog.classList.contains("is-closing"),
    ),
    true,
  );
  await page
    .locator("#tutorial-dialog")
    .waitFor({ state: "hidden" });
  const atlasTrigger = page.getByRole("link", { name: "图鉴" });
  assert.equal(
    await atlasTrigger.locator("svg circle").count(),
    0,
  );
  assert.equal(await atlasTrigger.locator("svg path").count(), 3);
  assert.ok(
    (await atlasTrigger.boundingBox()).x >
      (await tutorialTrigger.boundingBox()).x,
  );
  await atlasTrigger.click();
  await page.waitForURL(/\/atlas\/$/);
  await page.waitForLoadState("networkidle");
  assert.equal(await page.title(), "ZIGSAW · 图鉴");
  assert.equal(
    await page.locator(".atlas-page-heading h1").innerText(),
    "图鉴",
  );
  await page.locator(".atlas-component-grid").waitFor();
  assert.equal(
    await page
      .locator("[data-component-access='unlocked']")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await page.locator(".atlas-component-card").count(), 0);
  assert.equal(
    await page.locator("[data-rarity-filter='XR']").count(),
    0,
  );
  await page.locator("[data-component-access='all']").click();
  await page.locator(".atlas-component-card").first().waitFor();
  assert.equal(
    await page.locator(".atlas-component-card").count(),
    componentAtlas.componentCount,
  );
  assert.equal(
    await page.locator("[data-rarity-filter='R']").innerText(),
    "R",
  );
  assert.equal(
    await page.locator(".atlas-component-card.is-locked").count(),
    componentAtlas.componentCount,
  );
  const atlasLayout = page.locator(".atlas-layout");
  assert.equal(
    await atlasLayout.evaluate((layout) =>
      layout.classList.contains("is-detail-open"),
    ),
    false,
  );
  const raritySwitch = page
    .locator("[data-atlas-filters] .atlas-switch")
    .first();
  await raritySwitch.evaluate((group) => {
    group.dataset.persistenceCheck = "same-node";
  });
  await page.locator("[data-rarity-filter='R']").click();
  await page.waitForTimeout(220);
  assert.deepEqual(
    await raritySwitch.evaluate((group) => ({
      index: group.style.getPropertyValue("--switch-index"),
      marker: group.dataset.persistenceCheck,
    })),
    { index: "2", marker: "same-node" },
  );
  await page.locator("[data-rarity-filter='all']").click();
  await page.waitForTimeout(220);
  await page.locator(".atlas-component-card").first().click();
  assert.equal(
    await atlasLayout.evaluate((layout) =>
      layout.classList.contains("is-detail-open"),
    ),
    true,
  );
  assert.equal(
    await page.locator(".atlas-detail-locked strong").innerText(),
    "尚未收集",
  );
  assert.equal(
    (await page.locator(".atlas-component-card.is-locked").first().innerText()).trim(),
    "",
  );
  assert.equal(await page.evaluate(() => history.state.atlasDetail), true);
  await page.goBack();
  await page.waitForURL(/\/atlas\/$/);
  assert.equal(
    await atlasLayout.evaluate((layout) =>
      layout.classList.contains("is-detail-open"),
    ),
    false,
  );
  await page.locator(".atlas-component-card").first().click();
  await page.evaluate(() =>
    sessionStorage.setItem("zigsaw.debug.unlocked", "1"),
  );
  await page.locator("[data-atlas-advanced]").click();
  await page.locator(".atlas-component-card.is-unlocked").first().waitFor();
  assert.equal(
    await page.locator(".atlas-component-card.is-unlocked").count(),
    componentAtlas.components.length,
  );
  await page.locator("[data-rarity-filter='XR']").click();
  const xrCard = page.locator(".atlas-component-card.rarity-xr").first();
  await xrCard.waitFor();
  assert.equal(
    await xrCard.locator(".atlas-card-milestones").count(),
    0,
  );
  await page.locator("[data-rarity-filter='all']").click();
  await page.locator('[data-component-id="90"]').click();
  await page.locator(".atlas-detail-summary").waitFor();
  assert.doesNotMatch(
    await page.locator(".atlas-detail-summary").innerText(),
    /次/,
  );
  const selfCharacter = page.locator(".atlas-char-card.is-self").first();
  assert.equal(await selfCharacter.innerText(), "口\n一级 0038");
  await page.locator('[data-atlas-char="柬"]').click();
  await page.locator(".char-detail-dialog[open]").waitFor();
  assert.match(
    await page.locator("[data-detail-split]").innerText(),
    /口/,
  );
  await page
    .locator(".char-detail-dialog")
    .getByRole("button", { name: "关闭" })
    .click();
  await page.locator("[data-rarity-filter='UR']").click();
  const urCard = page.locator(".atlas-component-card.is-unlocked").first();
  await urCard.waitFor();
  assert.match(
    await urCard.evaluate((card) => getComputedStyle(card).backgroundImage),
    /linear-gradient/,
  );
  await urCard.click();
  await page.locator(".atlas-detail-summary").waitFor();
  assert.ok(
    (await page.locator(".atlas-milestone-track > i").count()) <= 3,
  );
  const charSwitch = page
    .locator("[data-atlas-detail] > .atlas-switch")
    .first();
  await charSwitch.evaluate((group) => {
    group.dataset.persistenceCheck = "same-node";
  });
  await page.locator("[data-char-access='unlocked']").click();
  await page.waitForTimeout(220);
  assert.deepEqual(
    await charSwitch.evaluate((group) => ({
      index: group.style.getPropertyValue("--switch-index"),
      marker: group.dataset.persistenceCheck,
    })),
    { index: "0", marker: "same-node" },
  );
  const atlasCharacter = page.locator(".atlas-char-card.is-unlocked").first();
  const atlasCharacterValue = await atlasCharacter.getAttribute(
    "data-atlas-char",
  );
  await atlasCharacter.click();
  await page.locator(".char-detail-dialog[open]").waitFor();
  assert.equal(
    await page.locator("#char-detail-title").innerText(),
    atlasCharacterValue,
  );
  await page
    .locator(".char-detail-dialog")
    .getByRole("button", { name: "关闭" })
    .click();
  await page.locator("[data-rarity-filter='all']").click();
  await page.locator('[data-component-id="420"]').click();
  await page.locator(".atlas-detail-summary").waitFor();
  await page.locator('[data-atlas-char="笼"]').click();
  await page.locator(".char-detail-dialog[open]").waitFor();
  assert.equal(
    await page
      .locator("[data-detail-split] .component-symbol")
      .count(),
    2,
  );
  await page
    .locator(".char-detail-dialog")
    .getByRole("button", { name: "关闭" })
    .click();
  await page.evaluate(() =>
    sessionStorage.removeItem("zigsaw.debug.unlocked"),
  );
  await page.getByRole("link", { name: "返回主页", exact: true }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/atlas/"));
  await page.locator(".start-button:not([disabled])").waitFor();
  assert.equal(await page.getByText("把部件拼回一个字").count(), 0);
  assert.equal(await page.getByText("打乱顺序后，在倒计时内输入对应的汉字。").count(), 0);
  assert.equal(
    await page.getByRole("button", { name: "挑战", exact: true }).getAttribute(
      "aria-pressed",
    ),
    "true",
  );
  assert.equal(
    await page.locator("[data-start-record]").innerText(),
    "纪录：0",
  );
  assert.ok(
    Number.parseFloat(
      await page.locator("[data-start-record]").evaluate(
        (element) => getComputedStyle(element).fontSize,
      ),
    ) >= 15,
  );
  assert.ok(
    Number.parseFloat(
      await page.locator(".setting-label").first().evaluate(
        (element) => getComputedStyle(element).fontSize,
      ),
    ) >= 18,
  );
  const modeAlignment = await page.locator(".mode-switch").evaluate((control) => {
      const controlBox = control.getBoundingClientRect();
      const row = control.closest(".setting-block");
      const rowBox = row?.getBoundingClientRect();
      return {
        control: controlBox.left + controlBox.width / 2,
        row: rowBox ? rowBox.left + rowBox.width / 2 : -1,
        left: controlBox.left,
      };
  });
  const difficultyAlignment = await page.locator(".difficulty-toggle").evaluate((control) => {
    const box = control.getBoundingClientRect();
    return {
      center: box.left + box.width / 2,
      left: box.left,
    };
  });
  assert.ok(Math.abs(modeAlignment.control - modeAlignment.row) <= 1);
  assert.ok(
    Math.abs(difficultyAlignment.center - modeAlignment.row) <= 1,
  );
  assert.ok(
    Math.abs(difficultyAlignment.left - modeAlignment.left) <= 1,
  );
  assert.equal(
    await page.getByText("每题秒数", { exact: true }).isVisible(),
    false,
  );
  assert.equal(
    await page.getByText("题/阶段", { exact: true }).isVisible(),
    false,
  );
  const advancedCorner = page.getByRole("button", { name: "调试入口" });
  const cornerPosition = await advancedCorner.evaluate((button) => {
    const style = getComputedStyle(button);
    const box = button.getBoundingClientRect();
    return { position: style.position, left: box.left, top: box.top };
  });
  assert.equal(cornerPosition.position, "fixed");
  assert.equal(cornerPosition.left, 0);
  assert.equal(cornerPosition.top, 0);
  assert.equal((await advancedCorner.textContent())?.trim(), "");
  const gameSettingsTrigger = page.getByRole("button", {
    name: "设置",
    exact: true,
  });
  await gameSettingsTrigger.click();
  await page.locator("[data-game-settings-dialog][open]").waitFor();
  const saveSettingLayout = await page.evaluate(() => {
    const save = document
      .querySelector(".save-setting-row")
      ?.getBoundingClientRect();
    const saveCode = document
      .querySelector(".save-code-setting-row")
      ?.getBoundingClientRect();
    const redeemCode = document
      .querySelector(".redeem-code-setting-row")
      ?.getBoundingClientRect();
    const git = document
      .querySelector(".git-setting-link")
      ?.getBoundingClientRect();
    return {
      saveTop: save?.top ?? -1,
      saveCodeTop: saveCode?.top ?? -1,
      redeemCodeTop: redeemCode?.top ?? -1,
      gitTop: git?.top ?? -1,
      actionCount: document.querySelectorAll(
        ".save-setting-actions button",
      ).length,
    };
  });
  assert.ok(saveSettingLayout.saveTop < saveSettingLayout.saveCodeTop);
  assert.ok(saveSettingLayout.saveCodeTop < saveSettingLayout.redeemCodeTop);
  assert.ok(saveSettingLayout.redeemCodeTop < saveSettingLayout.gitTop);
  assert.equal(saveSettingLayout.actionCount, 2);
  await page.locator("[data-save-code-open]").click();
  await page.locator("[data-save-code-dialog][open]").waitFor();
  assert.equal(
    await page.locator("[data-save-code-action]").innerText(),
    "获取",
  );
  assert.equal(
    await page.locator("[data-save-code-import]").innerText(),
    "导入",
  );
  await page.locator("[data-save-code-close]").click();
  await page.locator("[data-redeem-code-open]").click();
  await page.locator("[data-redeem-code-dialog][open]").waitFor();
  assert.equal(
    await page.locator("[data-redeem-code-input]").inputValue(),
    "",
  );
  assert.equal(
    await page.locator("[data-redeem-code-input]").getAttribute("placeholder"),
    null,
  );
  await page.locator("[data-redeem-code-submit]").click();
  assert.equal(
    await page.locator("[data-redeem-code-status]").innerText(),
    "请输入兑换码",
  );
  await page.locator("[data-redeem-code-input]").fill("INVALID_CODE");
  await page.locator("[data-redeem-code-submit]").click();
  assert.equal(
    await page.locator("[data-redeem-code-status]").innerText(),
    "兑换码无效",
  );
  const crisBeforeRedeem = Number(
    (await page.locator(".corner-cris strong").innerText()).trim(),
  );
  await page.locator("[data-redeem-code-input]").fill("TEST_cris_100");
  await page.locator("[data-redeem-code-submit]").click();
  assert.match(
    await page.locator("[data-redeem-code-status]").innerText(),
    /兑换成功：获得\s*100/,
  );
  assert.equal(
    await page.locator("[data-redeem-code-status] .redeem-reward-token.is-cris .cris-icon").count(),
    1,
  );
  assert.equal(
    Number((await page.locator(".corner-cris strong").innerText()).trim()),
    crisBeforeRedeem + 100,
  );
  await page.locator("[data-redeem-code-input]").fill("TEST_cris_100");
  await page.locator("[data-redeem-code-submit]").click();
  assert.equal(
    await page.locator("[data-redeem-code-status]").innerText(),
    "该兑换码已兑换过",
  );
  await page.locator("[data-redeem-code-input]").fill("TEST_prism_1");
  await page.locator("[data-redeem-code-submit]").click();
  assert.match(
    await page.locator("[data-redeem-code-status]").innerText(),
    /兑换成功：获得\s*1/,
  );
  assert.equal(
    await page.locator("[data-redeem-code-status] .redeem-reward-token.is-prism .prism-icon").count(),
    1,
  );
  await page.locator("[data-redeem-code-input]").fill("PERNOCTATED");
  await page.locator("[data-redeem-code-submit]").click();
  assert.match(
    await page.locator("[data-redeem-code-status]").innerText(),
    /兑换成功：获得\s*1/,
  );
  assert.equal(
    await page.locator("[data-redeem-code-status] .redeem-reward-token.is-prism .prism-icon").count(),
    1,
  );
  assert.equal(
    await page.evaluate(() => localStorage.getItem("zigsaw.prism.v1")),
    "2",
  );
  await page.locator("[data-redeem-code-close]").click();
  await page.evaluate((prevCris) => {
    localStorage.setItem("zigsaw.cris.v1", String(prevCris));
    localStorage.removeItem("zigsaw.prism.v1");
    localStorage.removeItem("zigsaw.redeemed.v1");
    const crisNode = document.querySelector(".corner-cris strong");
    if (crisNode) {
      crisNode.textContent = String(prevCris);
    }
  }, crisBeforeRedeem);
  const supplementarySetting = page.locator(".supplementary-setting");
  assert.equal(
    await supplementarySetting
      .locator("[data-include-supplementary='true']")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await supplementarySetting.locator(".game-setting-note").innerText(),
    "排除后，将不会出现基本多文种平面外汉字",
  );
  const supplementaryNoteLayout = await supplementarySetting.evaluate(
    (row) => {
      const note = row.querySelector(".game-setting-note");
      const rowBox = row.getBoundingClientRect();
      const noteBox = note.getBoundingClientRect();
      const style = getComputedStyle(note);
      return {
        centerOffset:
          noteBox.left +
          noteBox.width / 2 -
          (rowBox.left + rowBox.width / 2),
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
      };
    },
  );
  assert.ok(Math.abs(supplementaryNoteLayout.centerOffset) <= 1);
  assert.equal(supplementaryNoteLayout.fontSize, "12px");
  assert.equal(supplementaryNoteLayout.lineHeight, "18.6px");
  await supplementarySetting
    .locator("[data-include-supplementary='false']")
    .click();
  assert.equal(
    await supplementarySetting
      .locator("[data-include-supplementary='false']")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page
      .locator(".rare-char-toggle")
      .getAttribute("data-active-supplementary"),
    "false",
  );
  await supplementarySetting
    .locator("[data-include-supplementary='true']")
    .click();
  assert.equal(
    await page
      .locator("[data-ex-enabled='true']")
      .getAttribute("aria-pressed"),
    "true",
  );
  await page.locator("[data-ex-enabled='false']").click();
  assert.equal(
    await page
      .locator("[data-ex-enabled='false']")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page
      .locator("[data-include-supplementary='true']")
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    await page
      .locator(".rare-char-toggle")
      .getAttribute("data-active-supplementary"),
    "true",
  );
  await page.locator("[data-ex-enabled='true']").click();
  await page.locator("[data-game-settings-close]").click();
  await page.evaluate(() =>
    sessionStorage.setItem("zigsaw.debug.unlocked", "1"),
  );
  await advancedCorner.click();
  assert.equal(
    await page.getByText("每题秒数", { exact: true }).count(),
    0,
  );
  assert.equal(
    await page.getByText("题/阶段", { exact: true }).count(),
    0,
  );
  const stableStartLayout = await page.evaluate(() => {
    const top = (selector) =>
      document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
    const firstSetting = [
      ...document.querySelectorAll(".setting-block"),
    ].find(
      (element) =>
        !element.hidden &&
        !element.querySelector("[data-mode]") &&
        element.getBoundingClientRect().height > 0,
    );
    return {
      title: top(".masthead"),
      settings: top(".settings-stack"),
      firstSetting:
        firstSetting?.getBoundingClientRect().top ?? -1,
      start: top(".start-button"),
    };
  });
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await page.waitForTimeout(220);
  const stableStartLayoutAfter = await page.evaluate(() => {
    const top = (selector) =>
      document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
    const firstSetting = [
      ...document.querySelectorAll(".setting-block"),
    ].find(
      (element) =>
        !element.hidden &&
        !element.querySelector("[data-mode]") &&
        element.getBoundingClientRect().height > 0,
    );
    return {
      title: top(".masthead"),
      settings: top(".settings-stack"),
      firstSetting:
        firstSetting?.getBoundingClientRect().top ?? -1,
      start: top(".start-button"),
    };
  });
  for (const key of ["title", "settings", "firstSetting", "start"]) {
    assert.ok(
      Math.abs(stableStartLayout[key] - stableStartLayoutAfter[key]) <= 1,
      key,
    );
  }
  assert.equal(
    await page.locator("[data-start-record]").isHidden(),
    true,
  );
  assert.equal(
    await page.locator(".mode-switch").evaluate(
      (element) => getComputedStyle(element).getPropertyValue("--mode-position").trim(),
    ),
    "2",
  );
  assert.equal(
    await page.locator(".mode-fields").evaluate(
      (element) => getComputedStyle(element).animationName,
    ),
    "mode-fields-right",
  );

  await page.locator("#parts-high").fill("5");
  assert.equal(await page.locator("#parts-high").inputValue(), "5");
  await page.locator("#parts-low").fill("5");
  assert.equal(await page.locator("#parts-low").inputValue(), "5");
  await page.locator("#parts-low").fill("2");
  await page.locator("#parts-high").fill("4");
  await page.waitForTimeout(180);
  const sliderLeft = await page.locator(".dual-range").evaluate(
    (element) => element.getBoundingClientRect().x,
  );
  const markerLeft = await page.locator("[data-range-marker-low]").evaluate(
    (element) => element.getBoundingClientRect().x,
  );
  const stepperLeft = await page.locator("#game-count").evaluate(
    (element) => element.closest(".stepper")?.getBoundingClientRect().x ?? -1,
  );
  assert.ok(Math.abs(sliderLeft - stepperLeft) <= 1);
  assert.ok(Math.abs(markerLeft - sliderLeft) <= 1);
  assert.equal(
    await page.locator(".range-ticks").evaluate(
      (element) => getComputedStyle(element).fontSize,
    ),
    "13px",
  );

  await page.getByRole("button", { name: "增加题数" }).click();
  assert.equal(await page.locator("#game-count").inputValue(), "11");
  await page.getByRole("button", { name: "减少题数" }).click();
  assert.equal(await page.locator("#game-count").inputValue(), "10");

  await page.evaluate(() =>
    sessionStorage.setItem("zigsaw.debug.unlocked", "1"),
  );
  await page.getByRole("button", { name: "调试入口" }).click();
  assert.equal(await page.locator("#game-seconds").count(), 0);
  await page.getByRole("button", { name: "挑战", exact: true }).click();
  assert.equal(
    await page.getByText("题/阶段", { exact: true }).count(),
    0,
  );
  await page.getByRole("button", { name: /调试入口/ }).waitFor();
  assert.equal(await page.getByText("级别", { exact: true }).isVisible(), false);
  await page.getByRole("button", { name: "设置", exact: true }).click();
  assert.equal(
    await page.locator("[data-ex-enabled='true']").isVisible(),
    true,
  );
  await page.locator("[data-game-settings-close]").click();
  await page.getByRole("button", { name: "练习", exact: true }).click();

  await page.locator("#game-count").fill("3");
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".play-screen").waitFor();
  const firstCollected = await page.evaluate(() => {
    const raw = localStorage.getItem("zigsaw.collection.v2");
    return raw ? Object.keys(JSON.parse(raw).chars).length : 0;
  });
  assert.equal(firstCollected, 0);
  const collectionAtlas = await page.context().newPage();
  try {
    await collectionAtlas.goto(targetUrl, { waitUntil: "networkidle" });
    await collectionAtlas
      .locator(".start-button:not([disabled])")
      .waitFor();
    await collectionAtlas
      .getByRole("button", { name: "挑战", exact: true })
      .click();
    await collectionAtlas
      .getByRole("button", { name: "开始", exact: true })
      .click();
    await collectionAtlas.locator(".part").first().waitFor();
    // Collection must not record expected answer prematurely before answering or revealing.
    const preAnswerCount = await collectionAtlas.evaluate(() => {
      const raw = localStorage.getItem("zigsaw.collection.v2");
      return raw ? Object.keys(JSON.parse(raw).chars).length : 0;
    });
    assert.equal(preAnswerCount, 0);
    await collectionAtlas
      .locator("[data-surrender]")
      .click();
    await collectionAtlas.locator(".reveal strong").waitFor();
    const collectedSample = await collectionAtlas.evaluate(() => {
      const raw = localStorage.getItem("zigsaw.collection.v2");
      const chars = raw ? JSON.parse(raw).chars : {};
      const char = Object.keys(chars)[0];
      return {
        count: Object.keys(chars).length,
        char,
        symbolId: chars[char]?.[0] ?? -1,
      };
    });
    assert.ok(collectedSample.count >= 1);
    assert.ok(collectedSample.char);
    assert.ok(collectedSample.symbolId > 0);
    await collectionAtlas.goto(
      `${targetUrl}atlas/?component=${collectedSample.symbolId}`,
      { waitUntil: "networkidle" },
    );
    await collectionAtlas.locator(".atlas-detail-summary").waitFor();
    assert.ok(
      (await collectionAtlas.locator(".atlas-char-card").count()) > 0,
    );
    assert.equal(
      await collectionAtlas
        .locator(
          `[data-atlas-char="${collectedSample.char}"]`,
        )
        .evaluate((card) => card.classList.contains("is-unlocked")),
      true,
    );
  } finally {
    await collectionAtlas.close();
  }
  await tutorialTrigger.click();
  await page.locator("#tutorial-dialog[open]").waitFor();
  await page.locator(".parts.is-paused").waitFor();
  assert.equal(
    await page.locator(".timer-toggle-icon.is-play").count(),
    1,
  );
  const pausedTutorialTimer = await page
    .locator("[data-timer-ring]")
    .getAttribute("aria-label");
  await page.waitForTimeout(1100);
  assert.equal(
    await page.locator("[data-timer-ring]").getAttribute("aria-label"),
    pausedTutorialTimer,
  );
  await page.keyboard.press("Escape");
  await page
    .locator("#tutorial-dialog")
    .waitFor({ state: "hidden" });
  await page.locator(".parts.is-resuming").waitFor();
  assert.equal(
    await page.locator(".timer-toggle-icon.is-pause").count(),
    1,
  );
  assert.equal(await page.getByText("级别", { exact: true }).count(), 0);
  assert.equal(
    await page.getByRole("textbox", { name: "答案" }).evaluate(
      (element) => getComputedStyle(element).outlineStyle,
    ),
    "none",
  );
  await page.waitForTimeout(1200);
  assert.ok(
    await page.locator("[data-timer-progress]").evaluate(
      (element) => Number.parseFloat(element.style.strokeDashoffset) > 0,
    ),
  );
  const progressBeforeSkip = await page
    .locator(".question-progress")
    .innerText();
  await page.locator("[data-skip]").click();
  await page
    .locator(".answer-stage.is-skipped .reveal strong")
    .waitFor();
  assert.equal(
    await page.locator(".question-progress").innerText(),
    progressBeforeSkip,
  );
  assert.equal(
    await page
      .locator(".answer-stage.is-skipped .reveal strong")
      .evaluate((element) => getComputedStyle(element).color),
    "rgb(138, 90, 0)",
  );
  assert.equal(await page.locator(".parts.has-skipped").count(), 1);
  await page.waitForTimeout(220);
  assert.equal(
    await page
      .locator(".parts.has-skipped .part-card")
      .first()
      .evaluate(
        (element) => getComputedStyle(element, "::before").backgroundColor,
      ),
    "rgb(138, 90, 0)",
  );
  assert.ok(
    (
      await page
        .locator(".parts.has-skipped .part")
        .evaluateAll((parts) =>
          parts.map((part) => getComputedStyle(part).color),
        )
    ).every((color) => color === "rgb(255, 255, 255)"),
  );
  await page
    .locator(".answer-stage.is-skipped")
    .waitFor({ state: "detached" });
  assert.equal(await page.getByRole("textbox", { name: "答案" }).count(), 1);
  const shownPartOrders = [];
  const givenAnswers = [];

  for (let question = 1; question <= 3; question += 1) {
    const displayedParts = await readDisplayedParts();
    shownPartOrders.push(displayedParts);
    const parts = [...displayedParts].sort();
    const answers = questionsByParts.get(parts.join("\u0001"));
    assert.ok(answers?.length, `No answer for ${parts.join(" ")}`);
    const answer = answers[0];
    givenAnswers.push(answer);

    if (question === 1) {
      await page.getByRole("textbox", { name: "答案" }).fill("x");
      await page.getByRole("button", { name: "提交" }).click();
      await page.locator(".answer-stage.is-wrong").waitFor();
      assert.equal(await page.locator(".play-screen").count(), 1);
      assert.equal(await page.locator(".play-surface.question-enter").count(), 0);

      await page.keyboard.press("Escape");
      await page.locator(".parts.is-paused").waitFor();
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".part")).opacity === "0",
      );
      const pausedDot = await page.locator(".part-card").first().evaluate(
        (card) => {
          const style = getComputedStyle(card, "::after");
          return { opacity: style.opacity, color: style.backgroundColor };
        },
      );
      assert.equal(pausedDot.opacity, "1");
      assert.equal(pausedDot.color, "rgb(255, 250, 245)");
      await page.keyboard.press("Escape");
      await page.locator(".parts.is-resuming").waitFor();
      await page.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".part")).opacity === "1" &&
          getComputedStyle(
            document.querySelector(".part-card"),
            "::after",
          ).backgroundColor === "rgb(161, 55, 48)",
      );
    }

    await page.getByRole("textbox", { name: "答案" }).fill(answer);
    const geometryBefore = await page.evaluate(() => {
      const read = (selector) =>
        document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
      return {
        parts: read(".parts"),
        actions: read(".play-actions"),
      };
    });
    await page.getByRole("button", { name: "提交" }).click();
    await page.locator(".reveal strong").waitFor();
    assert.equal(await page.locator(".reveal strong").innerText(), answer);
    assert.equal(await page.locator(".parts.has-correct").count(), 1);
    assert.equal(await page.locator(".play-surface.question-enter").count(), 0);
    assert.equal(await page.locator(".play-actions button").count(), 0);
    if (question < 3) {
      assert.equal(await page.locator("[data-advance]").count(), 0);
    }
    const geometryAfter = await page.evaluate(() => {
      const read = (selector) =>
        document.querySelector(selector)?.getBoundingClientRect().top ?? -1;
      return {
        parts: read(".parts"),
        actions: read(".play-actions"),
      };
    });
    assert.ok(Math.abs(geometryAfter.parts - geometryBefore.parts) <= 1);
    assert.ok(Math.abs(geometryAfter.actions - geometryBefore.actions) <= 1);

    if (question < 3) {
      await page.waitForFunction(
        (current) =>
          document
            .querySelector(".play-hud")
            ?.textContent?.includes(`第 ${current + 1} / 3 题`),
        question,
      );
    }
  }

  assert.equal(await page.locator("[data-advance]").count(), 0);
  await page.locator(".result-screen").waitFor();
  assert.match(await page.locator(".result-header").innerText(), /胜利/);
  assert.match(await page.locator(".result-score").innerText(), /练习模式 · 3题/);
  assert.equal(await page.locator("[data-share]").count(), 0);
  const scoreFont = await page.locator(".result-score").evaluate(
    (element) => getComputedStyle(element).fontFamily,
  );
  const metaFont = await page.locator(".review-meta").first().evaluate(
    (element) => getComputedStyle(element).fontFamily,
  );
  assert.equal(scoreFont, metaFont);
  assert.match(scoreFont, /Noto Serif SC/);
  assert.equal(await page.locator(".review-result.is-correct").count(), 3);
  assert.equal(await page.locator(".review-result.is-wrong").count(), 0);
  const firstReviewCard = await page.locator(".review-card").first().evaluate(
    (card) => {
      const box = card.getBoundingClientRect();
      const answer = card.querySelector(".review-answer")?.getBoundingClientRect();
      const meta = card.querySelector(".review-meta")?.getBoundingClientRect();
      const parts = card.querySelector(".review-parts")?.getBoundingClientRect();
      const partsElement = card.querySelector(".review-parts");
      const indexElement = card.querySelector(".review-index");
      const answerElement = card.querySelector(".review-answer");
      return {
        square: Math.abs(box.width - box.height) <= 1,
        noParentheses: !card.querySelector(".review-meta")?.textContent?.includes("（"),
        partsAtBottom: Boolean(parts && meta && parts.top >= meta.bottom),
        answerAboveParts: Boolean(answer && parts && answer.bottom <= parts.top),
        partColor: partsElement ? getComputedStyle(partsElement).color : "",
        partFontSize: partsElement
          ? Number.parseFloat(getComputedStyle(partsElement).fontSize)
          : 0,
        answerFontSize: answerElement
          ? Number.parseFloat(getComputedStyle(answerElement).fontSize)
          : 0,
        cardWidth: box.width,
        indexStyle: indexElement ? getComputedStyle(indexElement).fontStyle : "",
      };
    },
  );
  assert.equal(firstReviewCard.square, true);
  assert.equal(firstReviewCard.noParentheses, true);
  assert.equal(firstReviewCard.partsAtBottom, true);
  assert.equal(firstReviewCard.answerAboveParts, true);
  assert.notEqual(firstReviewCard.partColor, "rgb(255, 250, 245)");
  assert.ok(firstReviewCard.partFontSize >= 13);
  assert.ok(firstReviewCard.answerFontSize / firstReviewCard.cardWidth >= 0.4);
  assert.equal(firstReviewCard.indexStyle, "normal");
  assert.equal(await page.locator(".review-list.is-victory").count(), 1);
  await page.waitForFunction(
    () =>
      getComputedStyle(
        document.querySelector(".review-card .review-answer"),
      ).color === "rgb(255, 250, 245)",
    { timeout: 3000 },
  );
  assert.notEqual(
    await page.locator(".review-card").first().evaluate(
      (card) => getComputedStyle(card, "::before").transform,
    ),
    "none",
  );
  const matrixStyle = await page.locator(".review-list").evaluate((list) => {
    const style = getComputedStyle(list);
    return {
      background: style.backgroundColor,
      borderWidth: style.borderTopWidth,
      gap: style.columnGap,
    };
  });
  assert.equal(matrixStyle.background, "rgba(0, 0, 0, 0)");
  assert.equal(matrixStyle.borderWidth, "0px");
  assert.equal(matrixStyle.gap, "0px");
  const cardBorders = await page.locator(".review-card").first().evaluate(
    (card) => {
      const style = getComputedStyle(card);
      return {
        top: style.borderTopWidth,
        rightColor: style.borderRightColor,
        bottomWidth: style.borderBottomWidth,
      };
    },
  );
  assert.equal(cardBorders.top, "1px");
  assert.equal(cardBorders.rightColor, "rgb(41, 76, 50)");
  assert.equal(cardBorders.bottomWidth, "1px");
  const adjacentBorder = await page.locator(".review-card").nth(1).evaluate(
    (card) => getComputedStyle(card).borderLeftWidth,
  );
  assert.equal(adjacentBorder, "0px");
  assert.deepEqual(
    await page.locator(".review-card").evaluateAll((cards) =>
      cards.map((card) =>
        [...card.querySelectorAll(".review-part")].map(
          (part) =>
            part.textContent?.trim() ||
            part.querySelector("[role='img']")?.getAttribute("aria-label") ||
            "",
        ),
      ),
    ),
    shownPartOrders,
  );
  assert.deepEqual(
    await page.locator(".review-answer").allTextContents(),
    givenAnswers,
  );
  const detailChar = "庞";
  await page.locator(".review-card").first().evaluate((card) => {
    card.dataset.reviewChar = "庞";
    const answer = card.querySelector(".review-answer");
    const meta = card.querySelector(".review-meta");
    if (answer) {
      answer.innerHTML = "<span>庞</span>";
    }
    if (meta) {
      meta.textContent = "一级 3117";
    }
  });
  const detailRequests = [];
  page.on("request", (request) => {
    if (request.url().includes("/data/char-detail/")) {
      detailRequests.push(request.url());
    }
  });
  const hoverCard = page.locator(".review-card").first();
  const answerBefore = await hoverCard.evaluate((card) => {
    const answer = card.querySelector(".review-answer > span");
    const answerBox = answer?.getBoundingClientRect();
    const meta = card.querySelector(".review-meta");
    return {
      center: answerBox
        ? answerBox.top + answerBox.height / 2
        : 0,
      metaTop: meta?.getBoundingClientRect().top ?? 0,
    };
  });
  await hoverCard.hover();
  await page.waitForTimeout(220);
  const hoverReview = await hoverCard.evaluate((card) => {
    const answer = card.querySelector(".review-answer > span");
    const answerBox = answer?.getBoundingClientRect();
    const meta = card.querySelector(".review-meta");
    const transform = answer
      ? getComputedStyle(answer).transform
      : "none";
    return {
      center: answerBox ? answerBox.top + answerBox.height / 2 : 0,
      answerBottom: answerBox?.bottom ?? 0,
      metaTop: meta?.getBoundingClientRect().top ?? 0,
      scale:
        transform === "none"
          ? 1
          : new DOMMatrixReadOnly(transform).a,
      pseudoBorder: getComputedStyle(card, "::after").content,
      shadow: getComputedStyle(card).boxShadow,
    };
  });
  assert.ok(hoverReview.scale > 1.17);
  assert.ok(Math.abs(hoverReview.center - answerBefore.center) <= 1);
  assert.ok(hoverReview.metaTop > answerBefore.metaTop);
  assert.ok(hoverReview.metaTop >= hoverReview.answerBottom - 1);
  assert.equal(hoverReview.pseudoBorder, "none");
  assert.match(hoverReview.shadow, /rgba\(255, 250, 245/);

  await hoverCard.click();
  await page.locator(".char-detail-dialog[open]").waitFor();
  assert.equal(await page.locator("[data-detail-char]").innerText(), detailChar);
  await page.waitForFunction(
    () =>
      !document
        .querySelector("[data-detail-content]")
        ?.textContent?.includes("正在载入释义"),
    { timeout: 30_000 },
  );
  assert.doesNotMatch(
    await page.locator("[data-detail-content]").innerText(),
    /暂未收录|读取失败/,
  );
  assert.match(
    await page.locator("[data-detail-content]").innerText(),
    /\S/,
  );
  assert.equal(await page.locator(".char-detail-content details").count(), 0);
  assert.equal(
    await page.locator(".char-detail-footer").innerText(),
    "内容来自网络，仅供参考",
  );
  assert.equal(detailRequests.length, 1);
  assert.match(detailRequests[0], /\/data\/char-detail\/[0-9a-f]{2}\.json$/);
  assert.equal(
    await page.locator("[data-detail-unicode]").innerText(),
    `U+${detailChar.codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`,
  );
  assert.doesNotMatch(
    await page.locator("[data-detail-readings]").innerText(),
    /载入中|^—$/,
  );
  const splitText = await page.locator("[data-detail-split]").innerText();
  assert.notEqual(splitText, "—");
  assert.doesNotMatch(splitText, /\+/);
  const shortestWay = (symData.chars[detailChar] ?? [])
    .filter((way) => way.length >= 2)
    .sort((left, right) => left.length - right.length)[0];
  assert.ok(shortestWay);
  assert.equal(
    await page.locator("[data-detail-split] .char-detail-split-part").count(),
    shortestWay.length,
  );
  assert.equal(
    await page.locator("[data-detail-split] .component-symbol").count(),
    shortestWay.filter(
      (symbolId) => String(symbolId) in componentAssets.symbols,
    ).length,
  );
  const expectedSchool = schoolData[detailChar];
  if (expectedSchool) {
    const schoolText = await page.locator("[data-detail-school]").innerText();
    if (expectedSchool.read?.length) {
      assert.match(
        schoolText,
        new RegExp(`识字表 ${expectedSchool.read.join("、")}`),
      );
    }
    if (expectedSchool.write?.length) {
      assert.match(
        schoolText,
        new RegExp(`写字表 ${expectedSchool.write.join("、")}`),
      );
    }
    if (expectedSchool.read?.length && expectedSchool.write?.length) {
      assert.match(schoolText, /\s\/\s/);
    }
  } else {
    assert.equal(
      await page.locator("[data-detail-school-row]").isHidden(),
      true,
    );
  }
  assert.equal(await page.locator(".detail-sources h4").count(), 0);
  if (await page.locator(".detail-sources").count()) {
    assert.equal(
      await page.locator(".detail-sources").first().evaluate(
        (element) => getComputedStyle(element).borderTopWidth,
      ),
      "0px",
    );
  }
  const detailHeaderLayout = await page.locator(".char-detail-header").evaluate(
    (header) => {
      const identity = header.querySelector(".char-detail-identity");
      const facts = header.querySelector(".char-detail-facts");
      const char = header.querySelector("[data-detail-char]");
      const identityBox = identity?.getBoundingClientRect();
      const charBox = char?.getBoundingClientRect();
      return {
        identityRight: identityBox?.right ?? -1,
        factsLeft: facts?.getBoundingClientRect().left ?? -1,
        identityCenter: identityBox
          ? identityBox.left + identityBox.width / 2
          : 0,
        charCenter: charBox ? charBox.left + charBox.width / 2 : 0,
      };
    },
  );
  assert.ok(
    detailHeaderLayout.identityRight <= detailHeaderLayout.factsLeft + 1,
  );
  assert.ok(
    Math.abs(
      detailHeaderLayout.identityCenter -
        detailHeaderLayout.charCenter,
    ) <= 1,
  );
  if (await page.locator(".detail-char-mark").count()) {
    assert.equal(
      await page.locator(".detail-char-mark").first().evaluate(
        (element) => {
          const style = getComputedStyle(element);
          return `${style.textDecorationLine}|${style.borderBottomWidth}`;
        },
      ),
      "none|0px",
    );
  }
  assert.equal(
    await page
      .locator(".char-detail-dialog")
      .getByRole("button", { name: "关闭", exact: true })
      .evaluate(
        (button) => ({
          svg: Boolean(button.querySelector("svg")),
          text: button.textContent?.trim(),
          border: getComputedStyle(button).borderTopWidth,
          outline: getComputedStyle(button).outlineStyle,
        }),
      )
      .then(({ svg, text, border, outline }) => `${svg}|${text}|${border}|${outline}`),
    "true||0px|none",
  );
  await page
    .locator(".char-detail-dialog")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  assert.equal(await page.locator(".char-detail-dialog[open]").count(), 0);
  await page.locator(".review-card").first().focus();
  await page.keyboard.press("Enter");
  await page.locator(".char-detail-dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".char-detail-dialog[open]").count(), 0);

  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "挑战", exact: true }).click();
  assert.equal(
    await page.getByText("题/阶段", { exact: true }).count(),
    0,
  );
  await page.evaluate(() =>
    sessionStorage.setItem("zigsaw.debug.unlocked", "1"),
  );
  await page.getByRole("button", { name: /调试入口/ }).click();
  assert.equal(
    await page.getByText("题/阶段", { exact: true }).count(),
    0,
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".play-screen").waitFor();
  assert.match(await page.locator(".question-progress").innerText(), /阶段1 · 第1题/);
  assert.match(await page.locator(".stage-rank").innerText(), /#1-1500/);
  assert.ok((await page.locator(".part").count()) >= 2);
  const firstCardBox = await page.locator(".part-card").first().boundingBox();
  assert.ok(firstCardBox);
  assert.ok(Math.abs(firstCardBox.width - firstCardBox.height) <= 1);

  const answerChallengeQuestion = async () => {
    const displayed = await readDisplayedParts();
    const answers = questionsByParts.get([...displayed].sort().join("\u0001"));
    assert.ok(answers?.length);
    await page.getByRole("textbox", { name: "答案" }).fill(answers[0]);
    await page.getByRole("button", { name: "提交" }).click();
  };

  for (let q = 1; q <= 4; q += 1) {
    await answerChallengeQuestion();
    await page.waitForFunction(
      (next) =>
        document
          .querySelector(".play-hud")
          ?.textContent?.includes(`阶段1 · 第${next}题`),
      q + 1,
    );
  }
  await answerChallengeQuestion();
  await page.locator(".reveal strong").waitFor();
  assert.equal(
    await page.locator(".progress-stack.is-stage-enter").count(),
    1,
  );
  await page.locator(".stage-up").waitFor();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector(".stage-up")).opacity === "1",
  );
  const stageUpSize = await page.locator(".stage-up").evaluate((element) => {
    const stack = element.parentElement;
    return {
      font: Number.parseFloat(getComputedStyle(element).fontSize),
      height: stack?.getBoundingClientRect().height ?? 0,
    };
  });
  assert.ok(
    stageUpSize.font / stageUpSize.height >= 0.4,
    JSON.stringify(stageUpSize),
  );
  assert.equal(
    await page.locator(".question-progress").evaluate(
      (element) => getComputedStyle(element).opacity,
    ),
    "0",
  );
  await page.waitForTimeout(250);
  assert.equal(
    await page.locator(".progress-stack.is-stage-enter").count(),
    1,
  );
  await page.waitForFunction(() =>
    document.querySelector(".play-hud")?.textContent?.includes("阶段2 · 第6题"),
  );
  assert.equal(
    await page.locator(".progress-stack.is-stage-clear").count(),
    1,
  );
  assert.equal(
    await page.locator(".stage-up").evaluate(
      (element) => getComputedStyle(element).opacity,
    ),
    "0",
  );
  assert.match(await page.locator(".stage-rank").innerText(), /#301-1800/);
  await answerChallengeQuestion();
  await page.waitForFunction(() =>
    document.querySelector(".play-hud")?.textContent?.includes("阶段2 · 第7题"),
  );
  assert.equal(
    await page
      .locator(".progress-stack.is-stage-enter, .progress-stack.is-stage-clear")
      .count(),
    0,
  );
  assert.deepEqual(
    (await page.locator(".play-actions button").allTextContents()).map(
      (text) => text.trim(),
    ),
    ["暂停", "弃权", "换题1"],
  );
  const activeActionWidth = await page
    .locator(".play-actions")
    .evaluate((element) => element.getBoundingClientRect().width);
  const timerBeforePause = Number.parseInt(
    (await page
      .locator("[data-timer-ring]")
      .getAttribute("aria-label"))?.match(/(\d+) 秒/)?.[1] ?? "",
    10,
  );
  await page.locator("[data-timer-ring]").click();
  await page.locator(".parts.is-paused").waitFor();
  const timerAfterPause = Number.parseInt(
    (await page
      .locator("[data-timer-ring]")
      .getAttribute("aria-label"))?.match(/(\d+) 秒/)?.[1] ?? "",
    10,
  );
  assert.equal(timerAfterPause, Math.ceil(timerBeforePause / 2));
  assert.equal(await page.locator(".timer-ring.is-penalty-cut").count(), 1);
  await page.waitForTimeout(80);
  assert.deepEqual(
    await page.evaluate(() => ({
      track: getComputedStyle(
        document.querySelector(".timer-track"),
      ).stroke,
      progress: getComputedStyle(
        document.querySelector("[data-timer-progress]"),
      ).stroke,
      icon: getComputedStyle(
        document.querySelector(".timer-toggle-icon"),
      ).color,
    })),
    {
      track: "rgb(207, 129, 120)",
      progress: "rgb(130, 41, 37)",
      icon: "rgb(32, 35, 31)",
    },
  );
  await page.waitForTimeout(360);
  assert.deepEqual(
    await page.evaluate(() => ({
      track: getComputedStyle(
        document.querySelector(".timer-track"),
      ).stroke,
      progress: getComputedStyle(
        document.querySelector("[data-timer-progress]"),
      ).stroke,
    })),
    {
      track: "rgb(201, 199, 190)",
      progress: "rgb(32, 35, 31)",
    },
  );
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector(".part")).opacity === "0",
  );
  assert.deepEqual(
    (await page.locator(".play-actions button").allTextContents()).map(
      (text) => text.trim(),
    ),
    ["继续", "弃权", "换题1"],
  );
  assert.equal(await page.locator("[data-skip]").isEnabled(), true);
  await page.locator("[data-pause]").click();
  await page.locator(".parts.is-resuming").waitFor();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector(".part")).opacity === "1",
  );
  await page.locator("[data-pause]").click();
  await page.locator(".parts.is-paused").waitFor();
  await page.getByRole("button", { name: "弃权" }).click();
  await page.locator(".parts.is-resuming").waitFor();
  await page.waitForFunction(
    () => getComputedStyle(document.querySelector(".part")).opacity === "1",
  );
  assert.equal(await page.locator("[data-pause]").count(), 0);
  assert.equal(await page.locator("[data-surrender]").count(), 0);
  assert.deepEqual(
    (await page.locator(".play-actions button").allTextContents()).map(
      (text) => text.trim(),
    ),
    ["结算", "换题1"],
  );
  const settlementActionWidth = await page
    .locator(".play-actions")
    .evaluate((element) => element.getBoundingClientRect().width);
  assert.ok(Math.abs(settlementActionWidth - activeActionWidth) <= 1);
  await page.getByRole("button", { name: "结算" }).click();
  await page.locator(".result-screen").waitFor();
  assert.equal(
    await page.locator(".result-header h1").innerText(),
    "挑战结束",
  );
  assert.match(await page.locator(".record-row").innerText(), /纪录：6/);
  assert.match(
    await page.locator(".result-score").innerText(),
    /普通 · 阶段2 · 6题 · 平均\d+\.\ds/,
  );
  assert.equal(await page.locator(".result-cris strong").innerText(), "+5");
  assert.equal(
    await page.locator(".corner-cris").evaluate(
      (element) =>
        element.querySelector("input")?.value ??
        element.querySelector("strong")?.textContent?.trim(),
    ),
    "5",
  );
  assert.equal(await page.locator(".review-result.is-correct").count(), 6);
  assert.equal(await page.locator(".review-result.is-wrong").count(), 1);
  assert.equal(await page.locator(".review-list li.is-error").count(), 1);
  assert.deepEqual(
    (await page.locator(".result-actions button").allTextContents()).map(
      (text) => text.trim(),
    ),
    ["再来一局", "分享", "返回"],
  );
  const expectedShareSymbols = await page
    .locator(".review-card")
    .evaluateAll((cards) =>
      cards.map((card) => {
        if (card.classList.contains("is-error")) {
          return "🟥";
        }
        if (card.classList.contains("is-ex-correct")) {
          return "🟪";
        }
        if (card.classList.contains("is-level-2")) {
          return "🟩";
        }
        if (card.classList.contains("is-level-3")) {
          return "🟦";
        }
        return "⬜";
      }),
    );
  await page.evaluate(() => {
    window.__copiedShareText = "";
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copiedShareText = text;
        },
      },
    });
  });
  await page.locator("[data-share]").click();
  await page.waitForFunction(() => Boolean(window.__copiedShareText));
  const copiedShareText = await page.evaluate(
    () => window.__copiedShareText,
  );
  const copiedShareLines = copiedShareText.split("\n");
  assert.equal(copiedShareLines.length, 6);
  assert.equal(
    copiedShareLines[0],
    "◈ ZIGSAW - 挑战 - 普通",
  );
  assert.equal(copiedShareLines[1], "🌱 6 题﹫阶段 2");
  assert.match(
    copiedShareLines[2],
    /^(⚡|💫|🕒|⏳) 平均用时 \d+\.\ds$/,
  );
  assert.equal(copiedShareLines[3], expectedShareSymbols.join(""));
  assert.equal(copiedShareLines[4], "");
  assert.equal(
    copiedShareLines[5],
    "https://dveissre.github.io/zigsaw/",
  );
  const shareToast = page.locator("[data-share-toast]");
  await shareToast.waitFor();
  await page.waitForTimeout(220);
  assert.equal(await shareToast.innerText(), "已复制至剪贴板");
  assert.equal(await page.locator("[data-share]").innerText(), "分享");
  const toastPosition = await shareToast.evaluate((toast) => {
    const box = toast.getBoundingClientRect();
    return {
      center: box.left + box.width / 2,
      viewportCenter: innerWidth / 2,
      bottom: innerHeight - box.bottom,
      toastBottom: box.bottom,
      actionsTop:
        document.querySelector(".result-actions")?.getBoundingClientRect()
          .top ?? -1,
      opacity: getComputedStyle(toast).opacity,
    };
  });
  assert.ok(
    Math.abs(toastPosition.center - toastPosition.viewportCenter) <= 1,
  );
  assert.ok(toastPosition.bottom >= 20);
  assert.ok(toastPosition.toastBottom <= toastPosition.actionsTop - 10);
  assert.equal(toastPosition.opacity, "1");
  await page.waitForTimeout(2200);
  assert.equal(await shareToast.isHidden(), true);
  assert.equal(
    await page.locator(".review-list li.is-error").evaluate(
      (card) => getComputedStyle(card).borderBottomWidth,
    ),
    "1px",
  );
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("zigsaw.records.v1"),
    ),
    JSON.stringify({
      "challenge|difficulty=standard|questions=5|size=1500|shift=300|seconds=40|ex=1": 6,
    }),
  );

  await page.getByRole("button", { name: "返回", exact: true }).click();
  assert.equal(
    await page.locator("[data-start-record]").innerText(),
    "纪录：6",
  );
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "无尽模式", exact: true }).click();
  assert.equal(await page.locator("#game-count").isVisible(), true);
  assert.equal(await page.locator("#game-count").isDisabled(), true);
  assert.equal(
    await page.locator("[data-start-record]").isHidden(),
    true,
  );
  assert.equal(await page.locator("#game-seconds").count(), 0);
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".play-screen").waitFor();
  const endlessDisplayedParts = await readDisplayedParts();
  const endlessParts = [...endlessDisplayedParts].sort();
  const endlessAnswers = questionsByParts.get(endlessParts.join("\u0001"));
  assert.ok(endlessAnswers?.length);
  await page.getByRole("textbox", { name: "答案" }).fill(endlessAnswers[0]);
  await page.getByRole("button", { name: "提交" }).click();
  await page.waitForFunction(() =>
    document.querySelector(".play-hud")?.textContent?.includes("第 2 题"),
  );
  await page.locator("[data-surrender]").click();
  await page.getByRole("button", { name: "结算" }).waitFor();
  assert.equal(await page.getByRole("button", { name: "下一题" }).count(), 0);
  assert.equal(await page.locator("[data-pause]").count(), 0);
  assert.equal(await page.locator("[data-surrender]").count(), 0);
  await page.getByRole("button", { name: "结算" }).click();
  await page.locator(".result-screen").waitFor();
  assert.match(await page.locator(".result-header").innerText(), /无尽结束/);
  assert.match(await page.locator(".record-row").innerText(), /纪录：1/);
  assert.match(await page.locator(".result-score").innerText(), /无尽模式 · 1题/);

  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "练习", exact: true }).click();
  await page.getByRole("button", { name: "无尽模式", exact: true }).click();
  await page.locator("#game-count").fill("10");
  await page.setViewportSize({ width: 1280, height: 898 });
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".play-screen").waitFor();

  for (let question = 1; question <= 10; question += 1) {
    const parts = (await readDisplayedParts()).sort();
    const answers = questionsByParts.get(parts.join("\u0001"));
    assert.ok(answers?.length);
    await page.getByRole("textbox", { name: "答案" }).fill(answers[0]);
    await page.getByRole("button", { name: "提交" }).click();
    if (question < 10) {
      await page.waitForFunction(
        (current) =>
          document
            .querySelector(".play-hud")
            ?.textContent?.includes(`第 ${current + 1} / 10 题`),
        question,
      );
    }
  }

  await page.locator(".result-screen").waitFor();
  assert.equal(await page.locator(".review-list li").count(), 10);
  const cardRows = await page.locator(".review-card").evaluateAll((cards) =>
    cards.map((card) => card.offsetTop),
  );
  assert.equal(new Set(cardRows.slice(0, 5)).size, 1);
  assert.ok(cardRows[5] > cardRows[0]);
  assert.equal(
    await page.evaluate(
      () =>
        document.documentElement.scrollHeight <=
        document.documentElement.clientHeight,
    ),
    true,
  );
  assert.equal(
    await page.locator(".review-list").evaluate(
      (element) => element.scrollHeight <= element.clientHeight + 1,
    ),
    true,
  );

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileReview = await page.locator(".review-card").evaluateAll((cards) => {
    const sample = cards.slice(0, 5).map((card) => {
      const answer = card.querySelector(".review-answer");
      return {
        top: card.offsetTop,
        width: card.offsetWidth,
        height: card.offsetHeight,
        answerWidth: answer?.getBoundingClientRect().width ?? 0,
        answerAlign: answer ? getComputedStyle(answer).textAlign : "",
      };
    });
    return sample;
  });
  assert.equal(new Set(mobileReview.slice(0, 4).map((card) => card.top)).size, 1);
  assert.ok(mobileReview[4].top > mobileReview[0].top);
  assert.ok(
    mobileReview.every((card) => Math.abs(card.width - card.height) <= 1),
  );
  assert.ok(
    mobileReview.every(
      (card) =>
        card.answerAlign === "center" && card.answerWidth >= card.width * 0.7,
    ),
  );
  const denseMobile = await page.evaluate(() => {
    const list = document.querySelector(".review-list");
    const originals = [...list.children];
    let index = originals.length;
    while (list.children.length < 106) {
      const card = originals[index % originals.length].cloneNode(true);
      card.style.setProperty("--review-index", String(index));
      list.appendChild(card);
      index += 1;
    }
    return [...list.querySelectorAll(".review-card")]
      .slice(0, 12)
      .map((card) => {
        return {
          top: card.offsetTop,
          width: card.offsetWidth,
          height: card.offsetHeight,
        };
      });
  });
  assert.equal(new Set(denseMobile.slice(0, 4).map((card) => card.top)).size, 1);
  assert.ok(denseMobile[4].top > denseMobile[0].top);
  assert.ok(
    denseMobile.every((card) => Math.abs(card.width - card.height) <= 1),
  );
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth,
    ),
    await page.evaluate(() => document.documentElement.clientWidth),
  );
  await tutorialTrigger.click();
  await page.locator("#tutorial-dialog[open]").waitFor();
  const mobileTutorialLayout = await page.locator("#tutorial-dialog").evaluate(
    (dialog) => {
      const box = dialog.getBoundingClientRect();
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        viewportWidth: document.documentElement.clientWidth,
        viewportHeight: document.documentElement.clientHeight,
        scrollWidth: document.documentElement.scrollWidth,
        pageHeight: document.documentElement.scrollHeight,
      };
    },
  );
  assert.ok(mobileTutorialLayout.left >= 0);
  assert.ok(
    mobileTutorialLayout.right <= mobileTutorialLayout.viewportWidth,
  );
  assert.ok(mobileTutorialLayout.top >= 0);
  assert.ok(
    mobileTutorialLayout.bottom <= mobileTutorialLayout.viewportHeight,
  );
  assert.equal(
    mobileTutorialLayout.scrollWidth,
    mobileTutorialLayout.viewportWidth,
  );
  assert.equal(
    mobileTutorialLayout.pageHeight,
    mobileTutorialLayout.viewportHeight,
  );
  await page
    .locator("#tutorial-dialog")
    .getByRole("button", { name: "关闭", exact: true })
    .click();
  await page
    .locator("#tutorial-dialog")
    .waitFor({ state: "hidden" });
  await page.locator(".review-card").first().click();
  await page.locator(".char-detail-dialog[open]").waitFor();
  const mobileDetailLayout = await page.evaluate(() => {
    const dialog = document.querySelector(".char-detail-dialog");
    const box = dialog?.getBoundingClientRect();
    return {
      left: box?.left ?? -1,
      right: box?.right ?? -1,
      top: box?.top ?? -1,
      bottom: box?.bottom ?? -1,
      viewportWidth: document.documentElement.clientWidth,
      viewportHeight: document.documentElement.clientHeight,
      pageHeight: document.documentElement.scrollHeight,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
  assert.ok(mobileDetailLayout.left >= 0);
  assert.ok(mobileDetailLayout.right <= mobileDetailLayout.viewportWidth);
  assert.ok(mobileDetailLayout.top >= 0);
  assert.ok(mobileDetailLayout.bottom <= mobileDetailLayout.viewportHeight);
  assert.equal(
    mobileDetailLayout.scrollWidth,
    mobileDetailLayout.viewportWidth,
  );
  assert.equal(mobileDetailLayout.pageHeight, mobileDetailLayout.viewportHeight);
  await page.keyboard.press("Escape");
  await page.evaluate(() =>
    sessionStorage.removeItem("zigsaw.debug.unlocked"),
  );

  const testPageUrl = new URL("test/", targetUrl).href;
  await page.goto(new URL("test.html", targetUrl).href, {
    waitUntil: "networkidle",
  });
  await page.waitForURL(testPageUrl);
  assert.equal(
    await page.locator("#app").evaluate((node) => node.hasAttribute("data-preview-test")),
    true,
  );
  await page.locator(".start-button:not([disabled])").waitFor();
  assert.deepEqual(
    await page.locator("[data-mode]").allTextContents(),
    ["挑战", "试炼", "练习"],
  );
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-entry-locked]").waitFor();
  assert.match(
    await page.locator("[data-trial-entry-locked]").innerText(),
    /未开放[\s\S]*开放条件：挑战模式 · 普通 通过 50 题/,
  );
  assert.equal(await page.locator(".start-button:visible").count(), 0);
  await page.evaluate(() => {
    const raw = localStorage.getItem("zigsaw.records.v1");
    const parsed = raw ? JSON.parse(raw) : {};
    parsed[
      "challenge|difficulty=standard|questions=5|size=1500|shift=300|seconds=40|ex=1"
    ] = 50;
    localStorage.setItem("zigsaw.records.v1", JSON.stringify(parsed));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".start-button:not([disabled])").waitFor();
  await page.getByRole("button", { name: "游玩方法" }).click();
  await page.locator("#tutorial-dialog[open]").waitFor();
  assert.equal(
    await page.locator("[data-tutorial-trial-title]").innerText(),
    "试炼模式",
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-locked]").isHidden(),
    true,
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-torn]").isHidden(),
    false,
  );
  assert.match(
    await page.locator("[data-tutorial-trial-torn]").innerText(),
    /“这一节被刻意撕下了……”/,
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-unlocked]").isHidden(),
    true,
  );
  await page
    .locator("#tutorial-dialog")
    .getByRole("button", { name: "返回", exact: true })
    .click();
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  assert.equal(
    await page.locator("[data-trial-base-rules-toggle]").innerText(),
    "基础试炼规则",
  );
  assert.equal(
    await page.locator("[data-trial-base-rules-body]").isHidden(),
    true,
  );
  await page.locator("[data-trial-base-rules-toggle]").click();
  assert.equal(
    await page.locator("[data-trial-base-rules-body]").isHidden(),
    false,
  );
  await page.locator("[data-trial-base-rules-toggle]").click();
  assert.equal(
    await page.locator("[data-trial-base-rules-body]").isHidden(),
    true,
  );
  for (const previewOpenAdv of [
    ["5", "kalpa", "获得 1 项劫灰"],
    ["6", "stageStars", "每幕的制限星级向前移动一幕"],
    ["7", "timingModifier", "作答时间减少 15%"],
    ["8", "kalpa", "获得 2 项劫灰"],
  ]) {
    const [adv, noteKey, expectedText] = previewOpenAdv;
    await page.locator(`[data-trial-difficulty-value='${adv}']`).click();
    await page.waitForFunction(
      (expected) =>
        document.querySelector("[data-trial-difficulty]")?.dataset
          .activeTrialDifficulty === expected,
      adv,
    );
    assert.equal(
      await page.locator(`[data-trial-advancement-note='${noteKey}']`).innerText(),
      expectedText,
    );
    assert.equal(
      await page.locator("[data-trial-advancement-note='unavailable']").isHidden(),
      true,
    );
  }
  await page.locator("[data-trial-difficulty-value='9']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "9",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='unavailable']").innerText(),
    "尚未开放",
  );
  assert.equal(
    await page.locator(".start-button[type='submit']").isDisabled(),
    true,
  );
  await page.locator("[data-trial-difficulty-value='0']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "0",
  );
  await page.getByRole("button", { name: "游玩方法" }).click();
  await page.locator("#tutorial-dialog[open]").waitFor();
  assert.equal(
    await page.locator("[data-tutorial-ellipsis-before]").isHidden(),
    false,
  );
  assert.equal(
    await page.locator("[data-tutorial-ellipsis-after]").isHidden(),
    false,
  );
  assert.equal(
    await page.locator("[data-tutorial-standard-section]:visible").count(),
    0,
  );
  assert.equal(
    await page.locator("[data-tutorial-trial-unlocked]").isHidden(),
    false,
  );
  assert.match(
    await page.locator("[data-tutorial-trial-unlocked]").innerText(),
    /叶繁的旅路，雾沉的线索。[\s\S]*未知的巡礼，迷移的航标。[\s\S]*去证明。/,
  );
  await page
    .locator("#tutorial-dialog")
    .getByRole("button", { name: "返回", exact: true })
    .click();
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-intro-surface").waitFor();
  assert.equal(
    await page.locator(".trial-stage-progress").getAttribute("aria-valuemax"),
    "7",
  );
  assert.equal(
    await page.locator(".trial-stage-progress-marker").count(),
    1,
  );
  assert.equal(
    await page.locator(".trial-rule-card strong").innerText(),
    "无制限",
  );
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  assert.match(
    await page.locator(".question-progress").innerText(),
    /第一幕 · 道中#1/,
  );
  await page.getByRole("button", { name: "中止", exact: true }).click();
  await page.locator(".answer-stage.is-miss").waitFor();
  await page.getByRole("button", { name: "结算", exact: true }).click();
  await page.locator(".trial-result-screen").waitFor();
  assert.match(
    await page.locator(".result-header h1").innerText(),
    /覆鹿遗蕉/,
  );

  await page.evaluate(() => sessionStorage.setItem("zigsaw.debug.unlocked", "1"));
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='0']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "0",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-intro-surface").waitFor();
  if (!(await page.locator("[data-trial-rule-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-rule-override]").selectOption("apophasis");
  await page.locator(".trial-rule-card strong").waitFor();
  assert.equal(await page.locator(".trial-rule-card strong").innerText(), "遮诠");
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-card-display='negative']").waitFor();
  const negStyle = await page
    .locator("[data-card-display='negative']")
    .evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        bg: style.backgroundColor,
        color: style.color,
      };
    });
  assert.equal(negStyle.bg, "rgb(43, 46, 42)");
  assert.equal(negStyle.color, "rgb(246, 243, 235)");
  await page.locator("[data-trial-pause]").click();
  await page.locator(".parts.is-paused").waitFor();
  await page.locator("[data-trial-pause]").click();
  await page.locator(".parts:not(.is-paused)").waitFor();
  await page.getByRole("button", { name: "中止", exact: true }).click();
  await page.locator(".answer-stage.is-miss").waitFor();
  await page.getByRole("button", { name: "结算", exact: true }).click();
  await page.locator(".trial-result-screen").waitFor();
  assert.equal(await page.locator(".review-part.is-negative").count() >= 1, true);

  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='0']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "0",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-intro-surface").waitFor();
  if (!(await page.locator("[data-trial-rule-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-rule-override]").selectOption("zoetrope");
  await page.locator(".trial-rule-card strong").waitFor();
  assert.equal(await page.locator(".trial-rule-card strong").innerText(), "西洋镜");
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator(".part-card.is-obscured").first().waitFor();
  const initialSnapshot = await page.locator(".part-card").evaluateAll((cards) =>
    cards.map((card) => ({
      uid: card.getAttribute("data-card-uid"),
      obscured: card.classList.contains("is-obscured"),
      hasPart: Boolean(card.querySelector(".part")),
    })),
  );
  const initialObscured = initialSnapshot.filter((c) => c.obscured);
  const initialVisible = initialSnapshot.filter((c) => !c.obscured);
  assert.ok(initialObscured.length >= 1 && initialVisible.length >= 1);
  assert.ok(Math.abs(initialObscured.length - initialVisible.length) <= 1);
  assert.equal(initialObscured.every((c) => !c.hasPart), true);
  assert.equal(initialVisible.every((c) => c.hasPart), true);
  await page
    .locator(
      `.part-card[data-card-uid='${initialVisible[0].uid}'].is-obscured:not(.is-obscuring)`,
    )
    .waitFor();
  await page.waitForFunction(
    () =>
      !document.querySelector(
        ".part-card.is-obscuring, .part-card.is-unobscuring",
      ),
  );
  const flippedSnapshot = await page.locator(".part-card").evaluateAll((cards) =>
    cards.map((card) => ({
      uid: card.getAttribute("data-card-uid"),
      obscured: card.classList.contains("is-obscured"),
      hasPart: Boolean(card.querySelector(".part")),
    })),
  );
  for (const card of flippedSnapshot) {
    const before = initialSnapshot.find((item) => item.uid === card.uid);
    assert.equal(card.obscured, !before.obscured);
    assert.equal(card.hasPart, !card.obscured);
  }

  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='kalpa']").innerText(),
    "获得 1 项劫灰",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  const initialKalpa = await page
    .locator(".trial-kalpa-screen")
    .getAttribute("data-trial-kalpa-screen");
  assert.ok(
    [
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
    ].includes(initialKalpa ?? ""),
    `unexpected initial kalpa: ${initialKalpa}`,
  );
  assert.equal(
    await page.locator(".trial-kalpa-page-heading h1").innerText(),
    "劫灰",
  );
  await page.waitForFunction(() => {
    const img = document.querySelector(".trial-kalpa-emblem img");
    return Boolean(img && img.complete && img.naturalWidth > 0);
  });
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("inland-water");
  assert.equal(
    await page.locator(".trial-kalpa-name").innerText(),
    "此境：鲸涛",
  );
  assert.equal(
    await page.locator(".trial-kalpa-english").innerText(),
    "Inland: Spate",
  );
  await page.locator("[data-trial-kalpa-override]").selectOption("paragon");
  assert.equal(
    await page.locator(".trial-kalpa-name").innerText(),
    "完璧",
  );
  assert.equal(
    await page.locator(".trial-kalpa-english").innerText(),
    "Paragon",
  );
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  assert.equal(
    await page
      .locator(".trial-rule-card .trial-rule-kalpa[data-trial-active-kalpa='paragon']")
      .count(),
    1,
  );
  assert.equal(
    await page.locator("[data-trial-kalpa-details]").isHidden(),
    true,
  );
  await page.locator("[data-trial-kalpa-peek]").click();
  assert.equal(
    await page.locator("[data-trial-kalpa-peek]").getAttribute("aria-expanded"),
    "true",
  );
  assert.equal(
    await page.locator("[data-trial-kalpa-details]").isHidden(),
    false,
  );
  assert.match(
    await page.locator("[data-trial-kalpa-details]").innerText(),
    /每次答错扣除 3 秒/,
  );
  await page.locator("[data-trial-kalpa-peek]").click();
  assert.equal(
    await page.locator("[data-trial-kalpa-details]").isHidden(),
    true,
  );
  await page.locator("[data-trial-rule-override]").selectOption("reschedule");
  await page.locator(".trial-rule-synergy").waitFor();
  assert.equal(
    await page.locator(".trial-rule-synergy").innerText(),
    "受劫灰「完璧」影响：暂停扣除 30 秒。",
  );
  assert.equal(
    await page
      .locator(".trial-rule-synergy")
      .evaluate((el) => getComputedStyle(el).color),
    "rgb(161, 55, 48)",
  );
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  assert.equal(
    await page.locator(".progress-stack.has-kalpa[data-trial-hud-kalpa='paragon']").count(),
    1,
  );
  assert.match(
    await page
      .locator(".progress-stack.has-kalpa")
      .evaluate((el) => getComputedStyle(el).borderImageSource),
    /linear-gradient/,
  );
  const readTrialRemaining = async () => {
    const label =
      (await page.locator("[data-trial-timer]").getAttribute("aria-label")) ?? "";
    const match = label.match(/剩余\s*(\d+)\s*秒/);
    return match ? Number(match[1]) : -1;
  };
  const beforePause = await readTrialRemaining();
  await page.locator("[data-trial-pause]").click();
  await page.locator(".parts.is-paused").waitFor();
  const afterPause = await readTrialRemaining();
  assert.equal(beforePause - afterPause, 30);
  await page.locator("[data-trial-pause]").click();
  await page.locator(".parts:not(.is-paused)").waitFor();
  const beforeWrong = await readTrialRemaining();
  await page.locator("[data-trial-answer]").fill("龘");
  await page.locator("[data-trial-submit]").click();
  await page.locator(".timer-ring.is-penalty-cut").waitFor();
  const afterWrong = await readTrialRemaining();
  assert.ok(beforeWrong - afterWrong >= 3 && beforeWrong - afterWrong <= 4);
  await page.getByRole("button", { name: "中止", exact: true }).click();
  await page.locator(".answer-stage.is-miss").waitFor();
  await page.getByRole("button", { name: "结算", exact: true }).click();
  await page.locator(".trial-result-screen").waitFor();
  assert.equal(
    await page
      .locator(".trial-result-scroll > .trial-result-kalpa[data-trial-active-kalpa='paragon']")
      .count(),
    1,
  );

  // Verify Rubato hides the entire countdown progress bar and omits seconds from aria-label.
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("rubato");
  assert.equal(await page.locator(".trial-kalpa-name").innerText(), "散板");
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  assert.equal(
    await page.locator("[data-trial-timer].is-timer-hidden").count(),
    1,
  );
  assert.equal(
    await page.locator("[data-trial-timer]").getAttribute("aria-label"),
    "暂停",
  );
  assert.equal(
    await page
      .locator("[data-trial-timer-progress]")
      .evaluate((el) => getComputedStyle(el).opacity),
    "0",
  );
  await page.locator("[data-trial-timer]").click();
  await page.locator(".parts.is-paused").waitFor();
  assert.equal(
    await page.locator("[data-trial-timer]").getAttribute("aria-label"),
    "继续",
  );

  // Verify Ablation deducts 5s after skipping and adds no special synergy banner on Reschedule.
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("ablation");
  assert.equal(await page.locator(".trial-kalpa-name").innerText(), "烧蚀");
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  await page.locator("[data-trial-rule-override]").selectOption("reschedule");
  assert.equal(await page.locator(".trial-rule-synergy").count(), 0);
  await page.locator("[data-trial-rule-override]").selectOption("unrestricted");
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  const beforeAblationSkip = await readTrialRemaining();
  assert.ok(beforeAblationSkip >= 29 && beforeAblationSkip <= 30);
  await page.locator("[data-trial-skip]").click();
  await page.waitForFunction(() => {
    const label =
      document
        .querySelector("[data-trial-timer]")
        ?.getAttribute("aria-label") ?? "";
    const match = label.match(/剩余\s*(\d+)\s*秒/);
    return match ? Number(match[1]) <= 25 : false;
  });
  const afterAblationSkip = await readTrialRemaining();
  assert.ok(afterAblationSkip >= 24 && afterAblationSkip <= 25);

  // Verify Chequy applies a moving checkerboard overlay to exactly 1 card.
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("chequy");
  assert.equal(await page.locator(".trial-kalpa-name").innerText(), "栅格");
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  assert.equal(await page.locator(".part-card.is-chequy").count(), 1);
  assert.equal(await page.locator(".part-card.is-chequy .part-chequy-mask").count(), 1);
  const chequyDir = await page
    .locator(".part-card.is-chequy")
    .getAttribute("data-card-chequy");
  assert.ok(["n", "ne", "e", "se", "s", "sw", "w", "nw"].includes(chequyDir ?? ""));
  assert.equal(
    await page
      .locator(".part-chequy-mask")
      .evaluate((el) => getComputedStyle(el).animationName),
    "trial-chequy-drift",
  );
  await page.locator("[data-trial-pause]").click();
  await page.locator(".parts.is-paused").waitFor();
  assert.equal(
    await page
      .locator(".part-chequy-mask")
      .evaluate((el) => getComputedStyle(el).animationPlayState),
    "paused",
  );

  // Verify Scotoma obscures exactly 1 card after 3 seconds of active play.
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("scotoma");
  assert.equal(await page.locator(".trial-kalpa-name").innerText(), "暗点");
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  assert.equal(await page.locator(".part-card.is-obscured").count(), 0);
  await page.waitForFunction(
    () => document.querySelectorAll(".part-card.is-obscured").length === 1,
    { timeout: 5000 },
  );
  await page.waitForFunction(() => {
    const obscured = document.querySelector(".part-card.is-obscured");
    return Boolean(
      obscured &&
        !obscured.hasAttribute("data-symbol-id") &&
        !obscured.querySelector(".part"),
    );
  });

  // Verify Inland family kalpa enters play cleanly and renders attached glyphs without leaking symbolId.
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("inland-water");
  assert.equal(await page.locator(".trial-kalpa-name").innerText(), "此境：鲸涛");
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  assert.equal(
    await page
      .locator(".trial-rule-card .trial-rule-kalpa[data-trial-active-kalpa='inland-water']")
      .count(),
    1,
  );
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  const attachedCards = await page
    .locator(".part-card[data-card-display='attached']")
    .evaluateAll((nodes) =>
      nodes.map((node) => ({
        hasSymbolId: node.hasAttribute("data-symbol-id"),
        text: (node.textContent ?? "").trim(),
      })),
    );
  for (const card of attachedCards) {
    assert.equal(card.hasSymbolId, false);
    assert.equal([...card.text].length, 1);
  }

  // Verify attached-card blur-to-base reveal animation on correct answer (Outland & Inland).
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='0']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "0",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-intro-surface").waitFor();
  await page.locator("[data-trial-rule-override]").selectOption("outland-water");
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  const outlandAttachedCount = await page
    .locator(".part-card[data-card-display='attached']")
    .count();
  assert.ok(outlandAttachedCount >= 1);
  assert.equal(await page.locator(".part-card.is-attached-resolving").count(), 0);
  const waterSymbolIds = new Set(
    Object.entries(symData.symbols)
      .filter(([, name]) => ["水", "氵", "冫", "雨"].includes(name))
      .map(([id]) => Number(id)),
  );
  const outlandCardInfo = await page.locator(".part-card").evaluateAll((els) =>
    els.map((el) => ({
      symbolId: el.hasAttribute("data-symbol-id")
        ? Number(el.getAttribute("data-symbol-id"))
        : null,
      attachedGlyph:
        el.getAttribute("data-card-display") === "attached"
          ? (el.textContent ?? "").trim()
          : null,
    })),
  );
  const outlandOptions = outlandCardInfo.map((card) => {
    if (card.symbolId !== null) {
      return [card.symbolId];
    }
    const bases = new Set();
    for (const way of symData.chars[card.attachedGlyph ?? ""] ?? []) {
      for (let i = 0; i < way.length; i += 1) {
        if (way.every((id, j) => j === i || waterSymbolIds.has(id))) {
          bases.add(way[i]);
        }
      }
    }
    return [...bases];
  });
  const outlandCombos = outlandOptions.reduce(
    (acc, opts) => acc.flatMap((prev) => opts.map((opt) => [...prev, opt])),
    [[]],
  );
  const comboKeys = new Set(
    outlandCombos.map((combo) => [...combo].sort((a, b) => a - b).join(",")),
  );
  let outlandAnswer = "";
  for (const [char, ways] of Object.entries(symData.chars)) {
    if (
      ways.some(
        (way) =>
          way.length === outlandCardInfo.length &&
          comboKeys.has([...way].sort((a, b) => a - b).join(",")),
      )
    ) {
      outlandAnswer = char;
      break;
    }
  }
  assert.ok(outlandAnswer, "expected solvable outland-water question");
  await page.locator("[data-trial-answer]").fill(outlandAnswer);
  await page.locator("[data-trial-submit]").click();
  await page.locator(".parts.has-correct").waitFor();
  assert.equal(
    await page.locator(".part-card.is-attached-resolving").count(),
    outlandAttachedCount,
  );
  const attachedAnim = await page
    .locator(".part-card.is-attached-resolving")
    .first()
    .evaluate((el) => {
      const from = el.querySelector(".part.is-attached-from");
      const to = el.querySelector(".part.is-attached-to");
      return {
        fromAnim: from ? getComputedStyle(from).animationName : "",
        toAnim: to ? getComputedStyle(to).animationName : "",
        toDur: to ? getComputedStyle(to).animationDuration : "",
        hasToContent: Boolean(to && to.innerHTML.trim().length > 0),
      };
    });
  assert.match(attachedAnim.fromAnim, /trial-attached-blur-out/);
  assert.equal(attachedAnim.toAnim, "trial-attached-blur-in");
  assert.equal(attachedAnim.toDur, "0.34s");
  assert.equal(attachedAnim.hasToContent, true);

  // Verify Profundity special synergy red notes on Gestalt & Hallraum, and none on Composition.
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  if (!(await page.locator("[data-trial-kalpa-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  await page.locator("[data-trial-kalpa-override]").selectOption("profundity");
  assert.equal(await page.locator(".trial-kalpa-name").innerText(), "渊深");
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  await page.locator("[data-trial-rule-override]").selectOption("gestalt");
  await page.waitForFunction(
    () =>
      document.querySelector(".trial-rule-title strong")?.textContent?.trim() ===
      "格式塔",
  );
  assert.equal(
    await page.locator(".trial-rule-synergy").innerText(),
    "本制限不受劫灰「渊深」影响。",
  );
  await page.locator("[data-trial-rule-override]").selectOption("hallraum");
  await page.waitForFunction(
    () =>
      document.querySelector(".trial-rule-title strong")?.textContent?.trim() ===
      "回声室",
  );
  assert.equal(
    await page.locator(".trial-rule-synergy").innerText(),
    "本制限不受劫灰「渊深」影响。",
  );
  await page.locator("[data-trial-rule-override]").selectOption("composition");
  await page.waitForFunction(
    () =>
      document.querySelector(".trial-rule-title strong")?.textContent?.trim() ===
      "构词法",
  );
  assert.equal(await page.locator(".trial-rule-synergy").count(), 0);

  // Verify Advancement 6 (shifted stage stars), Advancement 7 (-15% time), Advancement 8 (dual kalpas, purple-black HUD), and Advancement 9 (unavailable even in debug).
  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='6']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "6",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='stageStars']").innerText(),
    "每幕的制限星级向前移动一幕",
  );
  await page.locator("[data-trial-difficulty-value='7']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "7",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='timingModifier']").innerText(),
    "作答时间减少 15%",
  );
  await page.locator("[data-trial-difficulty-value='9']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "9",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='unavailable']").innerText(),
    "尚未开放",
  );
  assert.equal(
    await page.locator(".start-button[type='submit']").isDisabled(),
    true,
  );
  await page.locator("[data-trial-difficulty-value='6']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "6",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  assert.notEqual(
    await page.locator(".trial-rule-title strong").innerText(),
    "无制限",
  );

  await page.goto(testPageUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  await page.locator("[data-trial-difficulty-value='8']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "8",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='kalpa']").innerText(),
    "获得 2 项劫灰",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen[data-trial-kalpa-step='1/2']").waitFor();
  const firstKalpaName = await page.locator(".trial-kalpa-name").innerText();
  assert.ok(
    ["完璧", "烧蚀", "散板"].includes(firstKalpaName),
    `expected first kalpa on advancement 8 to be primary, got ${firstKalpaName}`,
  );
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-kalpa-screen[data-trial-kalpa-step='2/2']").waitFor();
  const secondKalpaName = await page.locator(".trial-kalpa-name").innerText();
  assert.notEqual(secondKalpaName, firstKalpaName);
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  assert.equal(await page.locator(".trial-rule-kalpa").count(), 2);
  await page.getByRole("button", { name: "进入", exact: true }).click();
  await page.locator("[data-trial-answer]").waitFor();
  assert.equal(
    await page.locator(".progress-stack.has-kalpa.has-dual-kalpa").count(),
    1,
  );
  const dualHudBorder = await page
    .locator(".progress-stack.has-kalpa.has-dual-kalpa")
    .evaluate((el) => getComputedStyle(el).borderImageSource);
  assert.match(dualHudBorder, /rgb\(132,\s*88,\s*160\)/);
  await page.getByRole("button", { name: "中止", exact: true }).click();
  await page.locator(".answer-stage.is-miss").waitFor();
  await page.getByRole("button", { name: "结算", exact: true }).click();
  await page.locator(".trial-result-screen").waitFor();
  assert.equal(await page.locator(".trial-result-kalpa").count(), 2);

  // Main page `/` now exposes Advancements 5..8, Kalpas, and apophasis/zoetrope, while keeping Advancement 9 unavailable.
  await page.goto(targetUrl, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  for (const openAdv of ["5", "6", "7", "8"]) {
    await page.locator(`[data-trial-difficulty-value='${openAdv}']`).click();
    await page.waitForFunction(
      (expected) =>
        document.querySelector("[data-trial-difficulty]")?.dataset
          .activeTrialDifficulty === expected,
      openAdv,
    );
    assert.equal(
      await page.locator("[data-trial-advancement-note='unavailable']").isHidden(),
      true,
    );
    assert.equal(
      await page.locator(".start-button[type='submit']").isDisabled(),
      false,
    );
  }
  await page.locator("[data-trial-difficulty-value='9']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "9",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='unavailable']").innerText(),
    "尚未开放",
  );
  assert.equal(
    await page.locator(".start-button[type='submit']").isDisabled(),
    true,
  );
  await page.locator("[data-trial-difficulty-value='5']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "5",
  );
  await page.getByRole("button", { name: "开始", exact: true }).click();
  await page.locator(".trial-kalpa-screen").waitFor();
  await page.locator("[data-trial-kalpa-continue]").click();
  await page.locator(".trial-intro-surface").waitFor();
  if (!(await page.locator("[data-trial-rule-override]").isVisible())) {
    await page.getByRole("button", { name: /调试入口/ }).click();
  }
  assert.equal(
    await page.locator("[data-trial-rule-override] option[value='apophasis']").count(),
    1,
  );
  assert.equal(
    await page.locator("[data-trial-rule-override] option[value='zoetrope']").count(),
    1,
  );
  assert.equal(
    await page.locator("[data-trial-kalpa-override]").count(),
    1,
  );
  await page.goto(targetUrl, { waitUntil: "networkidle" });
  await page.evaluate(() => sessionStorage.removeItem("zigsaw.debug.unlocked"));
  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "试炼", exact: true }).click();
  assert.equal(
    await page.locator("[data-trial-base-rules-toggle]").innerText(),
    "基础试炼规则",
  );
  assert.equal(
    await page.locator("[data-trial-base-rules-body]").isHidden(),
    true,
  );
  await page.locator("[data-trial-base-rules-toggle]").click();
  assert.equal(
    await page.locator("[data-trial-base-rules-body]").isHidden(),
    false,
  );
  await page.locator("[data-trial-base-rules-toggle]").click();
  assert.equal(
    await page.locator("[data-trial-base-rules-body]").isHidden(),
    true,
  );
  for (const openAdv of ["5", "6", "7", "8"]) {
    await page.locator(`[data-trial-difficulty-value='${openAdv}']`).click();
    await page.waitForFunction(
      (expected) =>
        document.querySelector("[data-trial-difficulty]")?.dataset
          .activeTrialDifficulty === expected,
      openAdv,
    );
    assert.equal(
      await page.locator("[data-trial-advancement-note='unavailable']").isHidden(),
      true,
    );
  }
  await page.locator("[data-trial-difficulty-value='9']").click();
  await page.waitForFunction(
    () =>
      document.querySelector("[data-trial-difficulty]")?.dataset
        .activeTrialDifficulty === "9",
  );
  assert.equal(
    await page.locator("[data-trial-advancement-note='unavailable']").innerText(),
    "尚未开放",
  );
  assert.equal(
    await page.locator(".start-button[type='submit']").isDisabled(),
    true,
  );

  // Verify mobile viewport carousel can scroll all the way to Advancement 9 (past 7).
  await page.setViewportSize({ width: 360, height: 640 });
  await page.waitForTimeout(120);
  const mobileCarouselReach = await page.evaluate(() => {
    const carousel = document.querySelector("[data-trial-difficulty]");
    const item0 = carousel?.querySelector("[data-trial-difficulty-value='0']");
    const item9 = carousel?.querySelector("[data-trial-difficulty-value='9']");
    if (!carousel || !item0 || !item9) {
      return null;
    }
    const maxScroll = carousel.scrollWidth - carousel.clientWidth;
    carousel.scrollLeft = maxScroll;
    const rect9 = item9.getBoundingClientRect();
    const cRect = carousel.getBoundingClientRect();
    const centerOffset = Math.abs(
      rect9.left + rect9.width / 2 - (cRect.left + cRect.width / 2),
    );
    return {
      maxScroll,
      needed: item9.offsetLeft - item0.offsetLeft,
      centerOffset,
    };
  });
  assert.ok(mobileCarouselReach);
  assert.ok(
    mobileCarouselReach.maxScroll >= mobileCarouselReach.needed - 2,
    `expected carousel maxScroll (${mobileCarouselReach.maxScroll}) >= needed (${mobileCarouselReach.needed})`,
  );
  assert.ok(
    mobileCarouselReach.centerOffset <= 2,
    `expected item 9 centered within 2px, got ${mobileCarouselReach.centerOffset}`,
  );

  // Verify Prism draw entry and tutorial section 04 unlock permanently once the player has ever obtained a Prism (even without Trial unlocked or after spending down to 0).
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(new URL("gacha/", targetUrl).href, {
    waitUntil: "networkidle",
  });
  await page.evaluate(() => {
    localStorage.removeItem("zigsaw.prism.v1");
    localStorage.removeItem("zigsaw.prism.unlocked.v1");
    localStorage.setItem("zigsaw.records.v1", "{}");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("[data-gacha-start]").waitFor();
  assert.equal(
    await page.locator("[data-gacha-mode-switch='prism']").count(),
    0,
  );
  await page.locator("[data-gacha-tutorial-trigger]").click();
  await page.locator("#gacha-tutorial-dialog[open]").waitFor();
  assert.equal(
    await page.locator("[data-gacha-tutorial-prism]").isHidden(),
    true,
  );
  await page
    .locator("#gacha-tutorial-dialog [data-gacha-tutorial-close]")
    .click();
  await page
    .locator("#gacha-tutorial-dialog")
    .waitFor({ state: "hidden" });
  await page.evaluate(() => {
    localStorage.setItem("zigsaw.cris.v1", "1000");
    localStorage.setItem("zigsaw.prism.v1", "4");
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.locator("[data-gacha-mode-switch='prism']").waitFor();
  assert.equal(
    await page.locator(".corner-cris:not(.corner-prism)").count(),
    1,
  );
  await page.locator("[data-gacha-mode-switch='prism']").click();
  await page.locator(".page-gacha.is-prism-mode").waitFor();
  assert.equal(await page.locator(".corner-prism").count(), 1);
  assert.equal(
    (await page.locator(".corner-prism strong").innerText()).trim(),
    "4",
  );
  assert.equal(
    await page.locator("[data-gacha-mode-switch='normal']").isVisible(),
    true,
  );
  const prismNoteCheck = await page.evaluate(() => {
    const startBox = document
      .querySelector("[data-gacha-start]")
      ?.getBoundingClientRect();
    const note = document.querySelector("[data-gacha-prism-note]");
    const noteBox = note?.getBoundingClientRect();
    return {
      text: note?.textContent?.trim() ?? "",
      belowButton: Boolean(
        startBox && noteBox && noteBox.top >= startBox.bottom - 1,
      ),
    };
  });
  assert.equal(prismNoteCheck.belowButton, true);
  assert.match(prismNoteCheck.text, /^当前余 \d+ 枚未收录$/);
  assert.equal(prismNoteCheck.text.includes("必定包含未收录部件"), false);

  // Verify 800 Cris -> 1 Prism exchange enables drawing when balance reaches 5.
  assert.equal(await page.locator("[data-gacha-start]").isDisabled(), true);
  assert.equal(
    await page.locator("[data-prism-exchange-submit]").isDisabled(),
    false,
  );
  await page.locator("[data-prism-exchange-submit]").click();
  assert.equal(
    (await page.locator(".corner-prism strong").innerText()).trim(),
    "5",
  );
  assert.match(
    await page.locator("[data-prism-exchange-cris]").innerText(),
    /持有\s*200/,
  );
  assert.equal(
    await page.locator("[data-prism-exchange-submit]").isDisabled(),
    true,
  );
  assert.equal(await page.locator("[data-gacha-start]").isDisabled(), false);

  // Verify tutorial dialog shows section 04 "聚光" with concise copy once Prism has been obtained.
  await page.locator("[data-gacha-tutorial-trigger]").click();
  await page.locator("#gacha-tutorial-dialog[open]").waitFor();
  assert.equal(
    await page.locator("[data-gacha-tutorial-prism]").isVisible(),
    true,
  );
  assert.equal(
    (
      await page.locator("[data-gacha-tutorial-prism] h3").innerText()
    ).trim(),
    "聚光",
  );
  await page
    .locator("#gacha-tutorial-dialog [data-gacha-tutorial-close]")
    .click();
  await page
    .locator("#gacha-tutorial-dialog")
    .waitFor({ state: "hidden" });

  await page.locator("[data-gacha-start]:not([disabled])").click();
  await page.locator(".gacha-playing").waitFor({ timeout: 5000 });
  assert.equal(
    (await page.locator(".corner-prism strong").innerText()).trim(),
    "0",
  );
  assert.equal(await page.locator(".gacha-hand .gacha-card").count(), 10);
  await page.locator("[data-gacha-finish]").click();
  await page.locator(".gacha-summary.is-prism-summary").waitFor();
  await page.locator("[data-gacha-mode-switch='normal']").click();
  await page.locator(".page-gacha:not(.is-prism-mode)").waitFor();
  // Even after spending all Prism down to 0, both Prism draw entry and tutorial section 04 remain unlocked.
  assert.equal(
    await page.locator("[data-gacha-mode-switch='prism']").count(),
    1,
  );
  await page.locator("[data-gacha-tutorial-trigger]").click();
  await page.locator("#gacha-tutorial-dialog[open]").waitFor();
  assert.equal(
    await page.locator("[data-gacha-tutorial-prism]").isVisible(),
    true,
  );
  await page
    .locator("#gacha-tutorial-dialog [data-gacha-tutorial-close]")
    .click();
  await page
    .locator("#gacha-tutorial-dialog")
    .waitFor({ state: "hidden" });
  assert.equal(
    await page.locator(".corner-cris:not(.corner-prism)").count(),
    1,
  );
  assert.deepEqual(errors, []);
  console.log(
    "smoke: settings, tutorial, game modes, trial flow, reveal, details and responsive layout OK",
  );
} finally {
  await browser.close();
}

