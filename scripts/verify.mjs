// pnpm verify: the release checks on the built site.
//
//   pnpm build && pnpm start          (in another terminal)
//   pnpm exec playwright install chromium   (once)
//   pnpm verify [http://localhost:3000]
//
// 1. Without JavaScript, every route in the sitemap answers 200 and shows its
//    main heading and body text, and the same text and links as with JavaScript.
// 2. At 360 px no page scrolls sideways, and nothing in <main> sticks out past
//    the screen (main clips overflow, so a page can hide it instead of scrolling).
// 3. Lighthouse, mobile, on the home page, one long post with code and
//    images, /art and one painting's page, 3 runs each. The bar is 95 for performance, accessibility and SEO.
//    What fails the check is the median of the 3 runs, per score, below 95
//    (a single run is noisy). Every run's scores are printed, and a run under
//    95 is flagged "below 95", so a low run is visible even when the median
//    passes.
// 4. The first screen: at 390 × 844 the home page shows, without scrolling,
//    everything marked data-first-screen (the name, the role line, the
//    availability line and the two buttons).
// 5. Screenshots at 390 px and 1440 px into docs/screenshots/ (JPEG, the
//    first 10,000 px of a longer page: a browser cannot capture much more).
//    The home page at 1440 px is its first screen, then one per section
//    (home-<section>-1440.jpg).
// 6. The home page's showcase (src/widgets/showcase, a list with the
//    selected item's figure beside it), at 1440 × 900 and 1280 × 720: one row
//    per item of content/showcase.ts; a click on a row shows its figure and
//    only that one, names it in the hash and does not scroll the page. An
//    item's address opens on it, and so do the old home sections' (#work,
//    #experience); #contact opens on Contact. At 768, 1024, 1280, 1440, 1920
//    and 2560 px wide, 720 and 900 high, nothing in the showcase passes its
//    right edge and the page does not scroll sideways. Without JavaScript the
//    first figure shows, and an item's address shows its own; at 390 px the
//    figure opens under its row.
// 7. Wide screens: the home page, /work, a work page, /art, a painting's page,
//    /blog, a long post, an MDX post (where drafts are built), /about and
//    /cv, at 1920,
//    2560 and 3440 px wide (900 high): nothing visible in <main> is cut at the
//    screen's edges or by a box that clips it (scripts/lib/edge-clip.mjs), and
//    the page does not scroll sideways.
// 8. The art section: every painting's page offers the enquiry exactly when
//    its twin says it is available, and fan art never shows an enquiry or a
//    print link. On the newest painting's page the close-up viewer's code is
//    not in the first load; choosing the Lamp, then the Layers, loads it
//    and draws (the time to the first frame is printed). Then, on the newest
//    painting with both effects, at 1440 and 390 px, in a headless Chromium on
//    the GPU (Metal; its name is printed),
//    every change of mode (None, Lamp, Layers) moves nothing: the toolbar, the
//    painting and the facts stay put to 1 px, the well keeps its colour, the
//    controls stay inside the toolbar, and the layout-shift score is 0
//    (scripts/lib/viewer-shift.mjs).
//
// Exits 1 if any check fails. SKIP_LIGHTHOUSE=1 skips step 3.

import { mkdirSync } from "node:fs";
import lighthouse from "lighthouse";
import { chromium } from "playwright";
import { clippedAt } from "./lib/edge-clip.mjs";
import { measureViewerShift, shiftProblems, VIEWER_BROWSER_ARGS } from "./lib/viewer-shift.mjs";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const SITE = "https://jrlgs.dev";
// Long, with code, images and the longest code line of any post (239 characters).
const POST = "/blog/how-to-and-why-go-serverless";
const SHOT_DIR = "docs/screenshots";
const SHOT_MAX_HEIGHT = 10_000;

const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.log(`  FAIL ${msg}`);
};

async function sitemapRoutes() {
  const res = await fetch(`${base}/sitemap.xml`);
  if (!res.ok) throw new Error(`/sitemap.xml answered ${res.status}; is the server running at ${base}?`);
  const xml = await res.text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(SITE, "") || "/");
}

/** The page's text and links (header, main, footer). */
function readPage() {
  const root = document.body.cloneNode(true);
  root.querySelectorAll("script, style, noscript, template").forEach((el) => el.remove());
  const text = (root.textContent ?? "").replace(/\s+/g, " ").trim();
  const links = [...root.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
  const h1 = document.querySelector("main h1");
  const main = document.querySelector("main");
  return {
    text,
    links,
    h1: h1 && h1.checkVisibility() ? (h1.textContent ?? "").trim() : "",
    mainText: main ? main.innerText.replace(/\s+/g, " ").trim() : "",
  };
}

/** Elements in <main> whose right edge passes the screen, outside any scrolling box. */
function overflowing() {
  const width = document.documentElement.clientWidth;
  const out = [];
  for (const el of document.querySelectorAll("main *")) {
    if (el.closest("[aria-hidden='true']")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.right <= width + 1) continue;
    let scroller = false;
    for (let p = el.parentElement; p && p.tagName !== "MAIN"; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") scroller = true;
    }
    if (!scroller) out.push(`${el.tagName.toLowerCase()}${el.className ? "." + String(el.className).split(" ")[0] : ""} → ${Math.round(r.right)} px`);
  }
  return {
    scrollWidth: document.documentElement.scrollWidth,
    width,
    out: out.slice(0, 5),
  };
}

/** The showcase's state: its items, the ones marked, the figures showing, the hash, the scroll. */
function showcaseState() {
  const items = [...document.querySelectorAll(".sc-item")];
  const showing = items.filter((i) => getComputedStyle(i.querySelector(".sc-fig")).display !== "none");
  return {
    ids: items.map((i) => i.id),
    marked: items.filter((i) => i.hasAttribute("data-current")).map((i) => i.id),
    showing: showing.map((i) => i.id),
    hash: location.hash,
    scrollY: Math.round(scrollY),
    top: Math.round(document.querySelector(".sc")?.getBoundingClientRect().top ?? NaN),
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
}

const routes = await sitemapRoutes();
// The newest painting: the first on /art, as the sitemap lists them.
const PAINTING = routes.find((r) => r.startsWith("/art/")) ?? "/art";
const LIGHTHOUSE_PAGES = ["/", POST, "/art", PAINTING];
const LIGHTHOUSE_MIN = 95;
const LIGHTHOUSE_RUNS = 3;
const SCREENSHOTS = [
  ["home", "/"],
  ["blog", "/blog"],
  ["post", POST],
  ["work", "/work"],
  ["work-page", "/work/twinteraction"],
  ["art", "/art"],
  ["painting", PAINTING],
  ["about", "/about"],
];
// Step 7: the wide screens.
const WIDE = [1920, 2560, 3440];
const WIDE_PAGES = ["/", "/work", "/work/twinteraction", "/art", PAINTING, "/blog", POST, "/blog/learning-by-guided-building-with-ai", "/about", "/cv"];
// The debugging port is how Lighthouse drives the same browser.
const browser = await chromium.launch({ args: ["--remote-debugging-port=9223"] });

console.log(`\n— 1. JavaScript off: ${routes.length} routes from the sitemap`);
{
  const off = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });
  const on = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const [pOff, pOn] = [await off.newPage(), await on.newPage()];
  for (const route of routes) {
    const res = await pOff.goto(base + route, { waitUntil: "load" });
    if (res?.status() !== 200) {
      fail(`${route}: answered ${res?.status()} without JavaScript`);
      continue;
    }
    const a = await pOff.evaluate(readPage);
    if (!a.h1) fail(`${route}: no visible <h1> in <main> without JavaScript`);
    if (a.mainText.length - a.h1.length < 150) fail(`${route}: <main> holds only ${a.mainText.length} characters without JavaScript`);
    await pOn.goto(base + route, { waitUntil: "networkidle" });
    const b = await pOn.evaluate(readPage);
    if (a.text !== b.text) {
      let i = 0;
      while (a.text[i] === b.text[i]) i++;
      fail(`${route}: text differs with JavaScript off at "…${a.text.slice(i, i + 50)}" vs "…${b.text.slice(i, i + 50)}"`);
    }
    const missing = b.links.filter((href) => !a.links.includes(href));
    if (missing.length) fail(`${route}: links missing without JavaScript: ${missing.join(", ")}`);
  }
  await off.close();
  await on.close();
  console.log(`  checked ${routes.length} routes`);
}

console.log("\n— 2. 360 px: no sideways scroll");
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await ctx.newPage();
  for (const route of routes) {
    await page.goto(base + route, { waitUntil: "networkidle" });
    const r = await page.evaluate(overflowing);
    if (r.scrollWidth > r.width) fail(`${route}: scrolls sideways (${r.scrollWidth} px wide at ${r.width} px)`);
    if (r.out.length) fail(`${route}: sticks out at 360 px: ${r.out.join("; ")}`);
  }
  await ctx.close();
  console.log(`  checked ${routes.length} routes, ${POST} among them`);
}

console.log("\n— 3. Lighthouse, mobile");
if (process.env.SKIP_LIGHTHOUSE) {
  console.log("  skipped (SKIP_LIGHTHOUSE)");
} else {
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  for (const route of LIGHTHOUSE_PAGES) {
    const runs = [];
    for (let i = 0; i < LIGHTHOUSE_RUNS; i++) {
      const result = await lighthouse(base + route, { port: 9223, logLevel: "error", output: "json" });
      const c = result.lhr.categories;
      const a = result.lhr.audits;
      runs.push({
        performance: c.performance.score * 100,
        accessibility: c.accessibility.score * 100,
        "best-practices": c["best-practices"].score * 100,
        seo: c.seo.score * 100,
        lcp: a["largest-contentful-paint"].displayValue,
        cls: a["cumulative-layout-shift"].displayValue,
        tbt: a["total-blocking-time"].displayValue,
      });
    }
    const m = Object.fromEntries(
      ["performance", "accessibility", "best-practices", "seo"].map((k) => [k, median(runs.map((r) => r[k]))]),
    );
    console.log(`  ${route}: perf ${m.performance}, a11y ${m.accessibility}, best practices ${m["best-practices"]}, SEO ${m.seo} (median of ${LIGHTHOUSE_RUNS})`);
    runs.forEach((r, i) => {
      const low = ["performance", "accessibility", "seo"].filter((k) => r[k] < LIGHTHOUSE_MIN);
      const flag = low.length ? `  below ${LIGHTHOUSE_MIN}: ${low.join(", ")}` : "";
      console.log(
        `    run ${i + 1}: perf ${r.performance}, a11y ${r.accessibility}, best practices ${r["best-practices"]}, SEO ${r.seo}  LCP ${r.lcp}  TBT ${r.tbt}  CLS ${r.cls}${flag}`,
      );
    });
    for (const k of ["performance", "accessibility", "seo"]) {
      if (m[k] < LIGHTHOUSE_MIN) fail(`${route}: Lighthouse ${k} ${m[k]} < ${LIGHTHOUSE_MIN}`);
    }
  }
}

console.log("\n— 4. First screen at 390 × 844");
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await ctx.newPage();
  await page.goto(base + "/", { waitUntil: "load" });
  const items = await page.evaluate(() =>
    [...document.querySelectorAll("[data-first-screen]")].map((el) => {
      const r = el.getBoundingClientRect();
      return { text: (el.textContent ?? "").trim().slice(0, 40), bottom: Math.round(r.bottom), visible: r.height > 0 };
    }),
  );
  if (items.length < 5) fail(`/: only ${items.length} elements marked data-first-screen (expected name, role, availability, two buttons)`);
  for (const item of items) {
    if (!item.visible || item.bottom > 844) fail(`/: "${item.text}" ends at ${item.bottom} px, below the first screen (844 px)`);
  }
  console.log(`  ${items.length} elements, lowest ends at ${Math.max(...items.map((i) => i.bottom))} px`);
  await ctx.close();
}

console.log(`\n— 5. Screenshots into ${SHOT_DIR}/`);
{
  mkdirSync(SHOT_DIR, { recursive: true });
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    for (const [name, route] of SCREENSHOTS) {
      await page.goto(base + route, { waitUntil: "networkidle" });
      // Scroll through, so lazy images load and a post's figures mount.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);
      // The home page's showcase shows one figure at a time: its first
      // screen, then each item through its row, then the sections after it.
      if (await page.locator(".sc-row").count()) {
        await page.screenshot({ path: `${SHOT_DIR}/${name}-${width}.jpg`, quality: 80 });
        for (const id of await page.$$eval(".sc-item", (els) => els.map((e) => e.id))) {
          await page.click(`#${id} > .sc-row`);
          await page.evaluate((id) => document.getElementById(id).querySelector(".sc-row").scrollIntoView({ block: "start", behavior: "instant" }), id);
          await page.waitForTimeout(600);
          await page.screenshot({ path: `${SHOT_DIR}/${name}-${id}-${width}.jpg`, quality: 80 });
        }
        for (const id of await page.$$eval(".doc > .cell .sec[id]", (els) => els.filter((e) => e.id !== "showcase").map((e) => e.id))) {
          await page.evaluate((id) => document.getElementById(id).scrollIntoView({ block: "start", behavior: "instant" }), id);
          await page.waitForTimeout(600);
          await page.screenshot({ path: `${SHOT_DIR}/${name}-${id}-${width}.jpg`, quality: 80 });
        }
        continue;
      }
      const height = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), SHOT_MAX_HEIGHT);
      await page.screenshot({
        path: `${SHOT_DIR}/${name}-${width}.jpg`,
        quality: 80,
        fullPage: true,
        clip: { x: 0, y: 0, width, height },
      });
    }
    await ctx.close();
  }
  console.log(`  ${SCREENSHOTS.length * 2} screenshots`);
}

console.log("\n— 6. The home page's showcase");
{
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ]) {
    const size = `${width} × ${height}`;
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage();
    await page.goto(base + "/", { waitUntil: "networkidle" });
    const first = await page.evaluate(showcaseState);
    if (first.ids.length < 2 || first.showing.join() !== first.ids[0]) {
      fail(`/ at ${size}: the showcase does not open on its first item (${JSON.stringify(first)})`);
      await ctx.close();
      continue;
    }
    // Each row: its figure and only that one, named in the hash, the page where it was.
    await page.evaluate(() => scrollTo({ top: document.querySelector(".sc").getBoundingClientRect().top + scrollY - 80, behavior: "instant" }));
    await page.waitForTimeout(300);
    for (const id of [...first.ids].reverse()) {
      const before = await page.evaluate(showcaseState);
      // Clicked in the page: Playwright's own click first scrolls the row into view.
      await page.evaluate((id) => document.querySelector(`#${id} > .sc-row`).click(), id);
      await page.waitForTimeout(200);
      const s = await page.evaluate(showcaseState);
      if (s.showing.join() !== id || s.marked.join() !== id || s.hash !== `#${id}`)
        fail(`/ at ${size}: row ${id} shows ${s.showing}, marks ${s.marked}, hash ${s.hash}`);
      if (Math.abs(s.scrollY - before.scrollY) > 1) fail(`/ at ${size}: choosing ${id} scrolled the page from ${before.scrollY} to ${s.scrollY} px`);
    }
    await ctx.close();
    console.log(`  ${size}: ${first.ids.length} rows, each shows its own figure, the page stays put`);
  }
  // Opened on an item (and an old section's address), and on Contact.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(base + "/", { waitUntil: "networkidle" });
    const work = await page.evaluate(() => document.querySelector(".sc-item[data-kind=work]")?.id);
    for (const [address, id] of [
      ["/#work-twinteraction", "work-twinteraction"],
      ["/#work", work],
      ["/#experience", work],
    ]) {
      await page.goto(base + "/blog", { waitUntil: "networkidle" });
      await page.goto(base + address, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      const s = await page.evaluate(showcaseState);
      const row = await page.evaluate((id) => Math.round(document.querySelector(`#${id} > .sc-row`).getBoundingClientRect().top), id);
      if (s.showing.join() !== id || row < 0 || row > 200) fail(`${address} opens on ${s.showing}, its row at ${row} px`);
    }
    await page.goto(base + "/blog", { waitUntil: "networkidle" });
    await page.goto(base + "/#contact", { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    const c = await page.evaluate(() => ({ top: Math.round(document.getElementById("contact").getBoundingClientRect().top), hash: location.hash }));
    // At its top, or as high as the end of the page lets it go.
    const atEnd = await page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2);
    if (c.top < -2 || (c.top > 2 && !atEnd) || c.hash !== "#contact") fail(`/#contact opens with Contact at ${c.top} px (hash ${c.hash})`);
    await ctx.close();
  }
  // Nothing in the showcase is wider than it.
  {
    let checked = 0;
    for (const width of [768, 1024, 1280, 1440, 1920, 2560]) {
      for (const height of [720, 900]) {
        const ctx = await browser.newContext({ viewport: { width, height } });
        const page = await ctx.newPage();
        await page.goto(base + "/", { waitUntil: "networkidle" });
        for (const id of await page.$$eval(".sc-item", (els) => els.map((e) => e.id))) {
          await page.click(`#${id} > .sc-row`);
          const r = await page.evaluate(() => {
            const box = document.querySelector(".sc").getBoundingClientRect();
            const past = [...document.querySelectorAll(".sc *")]
              .map((el) => [el, el.getBoundingClientRect()])
              .filter(([el, r]) => r.width > 1 && r.right > box.right + 0.5 && !el.closest(".sr-only"))
              .map(([el, r]) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} by ${Math.round(r.right - box.right)} px`);
            return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, past: past.slice(0, 3) };
          });
          const where = `/ at ${width} × ${height}, ${id}`;
          if (r.past.length) fail(`${where}: past the showcase's right edge: ${r.past.join("; ")}`);
          if (r.page > 0) fail(`${where}: the page scrolls sideways by ${r.page} px`);
          checked++;
        }
        await ctx.close();
      }
    }
    console.log(`  nothing wider than the showcase: ${checked} items at 12 sizes`);
  }
  // Without JavaScript: the first figure, then an item's own through its address.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(base + "/", { waitUntil: "networkidle" });
    const first = await page.evaluate(showcaseState);
    await page.goto(base + `/#${first.ids[1]}`, { waitUntil: "networkidle" });
    const second = await page.evaluate(showcaseState);
    if (first.showing.join() !== first.ids[0] || second.showing.join() !== first.ids[1])
      fail(`/ with no JavaScript: shows ${first.showing} first, ${second.showing} at #${first.ids[1]}`);
    else console.log("  no JavaScript: the first figure, then an item's own at its address");
    await ctx.close();
  }
  // At 390 px: a row's figure opens under it.
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(base + "/", { waitUntil: "networkidle" });
    const { ids } = await page.evaluate(showcaseState);
    await page.click(`#${ids[1]} > .sc-row`);
    await page.waitForTimeout(200);
    const r = await page.evaluate((id) => {
      const item = document.getElementById(id);
      const row = item.querySelector(".sc-row").getBoundingClientRect();
      const fig = item.querySelector(".sc-fig").getBoundingClientRect();
      return { under: fig.height > 0 && fig.top >= row.bottom - 1, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    }, ids[1]);
    const s = await page.evaluate(showcaseState);
    if (!r.under || r.sideways > 0 || s.showing.join() !== ids[1]) fail(`/ at 390 px: the figure is not under its row (${JSON.stringify(r)}, showing ${s.showing})`);
    else console.log("  390 px: a row's figure opens under it");
    await ctx.close();
  }
}

console.log("\n— 7. Wide screens: nothing cut at the edges");
{
  const pages = WIDE_PAGES;
  let checked = 0;
  for (const width of WIDE) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    for (const route of pages) {
      const res = await page.goto(base + route, { waitUntil: "load" });
      if (res?.status() !== 200) continue; // a draft, where drafts are not built
      await page.waitForTimeout(500);
      const r = await clippedAt(page);
      if (r.scrollWidth > r.width) fail(`${route} at ${width} px: scrolls sideways (${r.scrollWidth} px wide)`);
      if (r.cut.length) fail(`${route} at ${width} px: ${r.cut.length} cut at the edges: ${r.cut.slice(0, 3).join("; ")}`);
      checked++;
    }
    await ctx.close();
  }
  console.log(`  checked ${checked} pages at ${WIDE.join(", ")} px`);
}

console.log("\n— 8. The art section: the close-up only when chosen, enquiries only where offered");
{
  // A string only the viewer's shaders have.
  const VIEWER_MARK = "D_Charlie";
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const scripts = [];
  page.on("response", (res) => {
    if (res.url().endsWith(".js")) scripts.push(res.text().then((t) => t.includes(VIEWER_MARK), () => false));
  });
  await page.goto(base + PAINTING, { waitUntil: "networkidle" });
  if ((await Promise.all(scripts)).some(Boolean)) fail(`${PAINTING}: the viewer's code is in the first load`);
  const effects = (await page.locator(".inspect-mode button").allTextContents()).filter((name) => name !== "None");
  for (const name of effects) {
    const t = Date.now();
    await page.locator(".inspect-mode").getByRole("button", { name, exact: true }).click();
    const live = await page.waitForSelector("canvas.viewer-canvas[data-live]", { timeout: 30_000 }).then(() => true, () => false);
    if (!live) fail(`${PAINTING}: the ${name} never drew (${await page.locator(".inspect-tools").textContent()})`);
    else console.log(`  ${PAINTING}: ${name} drawn ${Date.now() - t} ms after the click`);
  }
  if (!(await Promise.all(scripts)).some(Boolean)) fail(`${PAINTING}: choosing an effect did not load the viewer's code`);
  await ctx.close();

  // Choosing a mode moves nothing, in a browser on the GPU, on the newest painting with both effects (Lamp and Layers).
  let viewerPage = PAINTING;
  for (const route of routes.filter((r) => /^\/art\/[^/]+$/.test(r))) {
    if ((await (await fetch(base + route)).text()).includes(">Layers</button>")) {
      viewerPage = route;
      break;
    }
  }
  const gpuBrowser = await chromium.launch({ args: VIEWER_BROWSER_ARGS });
  for (const width of [1440, 390]) {
    const r = await measureViewerShift(gpuBrowser, base + viewerPage, width);
    const worst = Math.max(...Object.values(r.moved));
    console.log(`  ${viewerPage} at ${width} px (${r.gpu}): ${r.states.length - 1} mode changes, largest movement ${worst.toFixed(1)} px, layout shift ${r.score.toFixed(4)}`);
    for (const p of shiftProblems(r)) fail(`${viewerPage}: ${p}`);
  }
  await gpuBrowser.close();

  for (const route of routes.filter((r) => /^\/art\/[^/]+$/.test(r))) {
    const twin = await (await fetch(`${base}${route}.md`)).text();
    const page = await (await fetch(base + route)).text();
    const available = twin.includes("\n- Available: yes");
    const fan = twin.includes("\n- Fan art: yes");
    if (page.includes("data-enquiry") !== available) fail(`${route}: enquiry ${available ? "missing" : "shown"} (twin says ${available ? "" : "not "}available)`);
    if (fan && (page.includes("data-enquiry") || page.includes("data-prints"))) fail(`${route}: fan art with an enquiry or a print link`);
  }
  console.log("  enquiries and print links checked on every painting");
}

for (const p of await (await import("./lib/pigment-drawer.mjs")).checkDrawer(browser, base + "/art")) fail(p); // 8, /art: opening, switching and closing a paint's sheet moves nothing (scripts/lib/pigment-drawer.mjs)
await browser.close();
console.log(failures.length ? `\nverify failed: ${failures.length} problem(s)` : "\nverify passed");
process.exit(failures.length ? 1 : 0);
