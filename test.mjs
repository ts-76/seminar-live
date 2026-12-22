import { chromium } from "playwright";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const fixture = createServer((_, response) => {
  response.setHeader("Content-Type", "text/html");
  response.end('<button onclick="this.textContent=2">1</button>');
});
try {
  const page = async (url) => {
    const p = await browser.newPage();
    p.setDefaultTimeout(12000);
    p.on("pageerror", console.error);
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 180));
    });
    await p.goto(url);
    return p;
  };
  const h = await page(process.env.TEST_URL ?? "http://localhost:5179");
  await h.waitForSelector("#reactions:checked");
  const join = await h.inputValue("#link");
  const s = await page(join.replace("join=", "screen="));
  const a = await page(join),
    b = await page(join);
  await s.route("https://slides.example/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<button onclick="this.textContent=2">1</button>',
    }),
  );
  await h.fill("#url", "https://slides.example/");
  await h.click("#page button");
  const slide = s.frameLocator("iframe").locator("button");
  await s.bringToFront();
  await slide.click();
  await slide
    .getByText("2")
    .or(slide.filter({ hasText: "2" }))
    .first()
    .waitFor();
  const bookmark = await h.getAttribute("#bookmark", "href");
  assert.ok(bookmark.startsWith("javascript:"));
  const target = await browser.newPage();
  await new Promise((resolve) => fixture.listen(0, "127.0.0.1", resolve));
  await target.goto(`http://127.0.0.1:${fixture.address().port}/`);
  const toggle = () =>
    target.evaluate((url) => {
      location.href = url;
    }, bookmark);
  await toggle();
  const overlay = target.frameLocator("iframe[data-seminar-live]");
  await overlay.locator("output").waitFor({ timeout: 12000 });
  assert.equal(await overlay.locator("iframe").count(), 0);
  assert.equal(
    await overlay
      .locator("main")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  await target.click("button");
  assert.equal(await target.textContent("button"), "2");
  await h.click("#qr");
  await s.waitForSelector("canvas:visible");
  await overlay.locator("canvas").waitFor();
  await a.click("#emoji button");
  await overlay.locator("span").waitFor();
  await s.waitForSelector("span");
  await h.fill("#question", "Q");
  await h.fill("textarea", "A\nB");
  await h.click("#start");
  await Promise.all([
    a.click("#ballot button"),
    b.click("#ballot button:last-child"),
  ]);
  await h.getByText("受付中 ・ 2票").waitFor();
  assert.equal(await s.isVisible("#results"), false);
  await h.click("#toggle");
  await s.getByText("受付中 ・ 2票").waitFor();
  await s.reload();
  await s.getByText("受付中 ・ 2票").waitFor();
  await s.bringToFront();
  await slide.click();
  await slide
    .getByText("2")
    .or(slide.filter({ hasText: "2" }))
    .first()
    .waitFor();
  await a.reload();
  await a.getByText("回答済み　A").waitFor();
  await h.click("#close");
  await s.getByText("受付終了 ・ 2票").waitFor();
  assert.equal(await slide.textContent(), "2");
  await overlay.getByText("受付終了 ・ 2票").waitFor();
  await toggle();
  await target
    .locator("iframe[data-seminar-live]")
    .waitFor({ state: "detached" });
  await h.reload();
  await h.getByText("受付終了 ・ 2票").waitFor();
  console.log("passed");
} finally {
  fixture.close();
  await browser.close();
}
