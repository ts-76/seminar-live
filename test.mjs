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
    const p = await (await browser.newContext()).newPage();
    p.setDefaultTimeout(12000);
    p.on("pageerror", console.error);
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 180));
    });
    await p.goto(url);
    return p;
  };
  const base = process.env.TEST_URL ?? "http://localhost:5179";
  const adminKey = process.env.TEST_ADMIN_KEY;
  const call = (path, method = "GET", key = adminKey) =>
    fetch(new URL("/api/sessions" + path, base), {
      method,
      headers: { Authorization: "Bearer " + key },
    });
  const sessions = async () => {
    const rows = [];
    let next = "";
    do {
      const data = await (await call("?after=" + next)).json();
      rows.push(...data.rows);
      next = data.next;
    } while (next);
    return rows;
  };
  const before = adminKey ? (await sessions()).map((r) => r.id) : [];
  const h = await page(base);
  await h.waitForSelector("#reactions:checked");
  const join = await h.inputValue("#link");
  const s = await page(join.replace("join=", "screen="));
  const a = await page(join),
    b = await page(join);
  const count = (n) =>
    h.getByText("参加者 " + n + "人", { exact: true }).waitFor();
  await count(2);
  const duplicate = await a.context().newPage();
  await duplicate.goto(join);
  await duplicate.waitForSelector("#emoji");
  await duplicate.close();
  await count(2);
  const api = new URL("/api/sessions", join);
  if (process.env.TEST_ADMIN_KEY) {
    assert.equal((await fetch(api)).status, 401);
    const admin = await page(new URL("/admin", join).href);
    await admin.fill("input", "wrong");
    await admin.click("form button");
    await admin.getByText("管理キーを確認してください。").waitFor();
    await admin.fill("input", process.env.TEST_ADMIN_KEY);
    await admin.click("form button");
    await admin
      .locator("tbody tr")
      .filter({ hasText: "接続中" })
      .filter({ hasText: "2人" })
      .first()
      .waitFor();
    await admin.click("#out");
    assert.equal(await admin.locator("tbody tr").count(), 0);
    await admin.close();
  }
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
  const popup = target.waitForEvent("popup");
  await toggle();
  const relay = await popup;
  await relay.getByText("投影中", { exact: true }).waitFor({ timeout: 12000 });
  const overlay = target.locator("[data-seminar-live]");
  await overlay.waitFor();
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
  await a.getByText("回答済み：A").waitFor();
  await h.click("#close");
  await s.getByText("受付終了 ・ 2票").waitFor();
  assert.equal(await slide.textContent(), "2");
  await overlay.getByText("受付終了 ・ 2票").waitFor();
  await toggle();
  await target.locator("[data-seminar-live]").waitFor({ state: "detached" });
  const reopened = target.waitForEvent("popup");
  await toggle();
  await (await reopened).getByText("投影中", { exact: true }).waitFor();
  await h.reload();
  await h.getByText("受付終了 ・ 2票").waitFor();
  await count(2);
  await b.close();
  await count(1);

  // A raw socket shows what the server allows regardless of the page code.
  const probe = (query, message) =>
    new Promise((resolve) => {
      const url = new URL("/live/" + join.split("join=")[1] + query, base);
      url.protocol = url.protocol.replace("http", "ws");
      const ws = new WebSocket(url);
      const seen = [];
      const finish = (code) => {
        clearTimeout(timer);
        ws.close();
        resolve({ code, seen });
      };
      const timer = setTimeout(() => finish(null), 2500);
      ws.onopen = () => message && ws.send(JSON.stringify(message));
      ws.onmessage = (e) => seen.push(JSON.parse(e.data).type);
      ws.onclose = (e) => finish(e.code);
    });
  const shots = process.env.SHOTS;
  const shot = async (p, name) =>
    shots && p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  await shot(h, "host");
  await shot(a, "guest");
  const confirm = (p) => p.click("dialog [value=ok]");

  // Host: cancel, end, reload, resume.
  await h.click("#end");
  await shot(h, "host-confirm");
  await h.click('dialog [value=""]');
  await count(1);
  await h.click("#end");
  await confirm(h);
  await h.getByText("セミナーは終了しました").waitFor();
  await a.getByText("セミナーは終了しました").waitFor();
  await s.locator("#results").waitFor({ state: "hidden" });
  assert.equal(await s.isVisible("canvas"), false);
  assert.equal(await slide.textContent(), "2");
  await target.locator("[data-seminar-live]").waitFor({ state: "detached" });
  await shot(h, "host-ended");
  await shot(a, "guest-ended");
  assert.deepEqual(await probe(""), { code: 4001, seen: ["stopped"] });
  assert.deepEqual(
    await probe("?host", { type: "admin", key: "wrong", action: "resume" }),
    { code: null, seen: [] },
  );
  await a.reload();
  await a.getByText("セミナーは終了しました").waitFor();
  await h.reload();
  await h.getByText("受付終了 ・ 2票").waitFor();
  await h.click("#resume");
  await count(0);
  await a.click("#reload");
  await count(1);
  await a.getByText("回答済み：A").waitFor();
  await s.reload();
  await s.getByText("受付終了 ・ 2票").waitFor();

  if (adminKey) {
    // Only ever touch the session this run created.
    const created = (await sessions()).filter((r) => !before.includes(r.id));
    assert.equal(created.length, 1);
    const { id } = created[0];
    for (const [path, method] of [
      [`/${id}/stop`, "POST"],
      [`/${id}/resume`, "POST"],
      [`/${id}`, "DELETE"],
    ])
      assert.equal((await call(path, method, "wrong")).status, 401);
    assert.equal((await call(`/${id}/stop`)).status, 405);
    assert.equal((await call("/" + "0".repeat(64), "DELETE")).status, 404);
    const admin = await page(new URL("/admin", base).href);
    await admin.fill("input", adminKey);
    await admin.click("form button");
    const row = admin.locator(`tr[data-id="${id}"]`);
    await row.getByRole("button", { name: "停止" }).click();
    await confirm(admin);
    await row.getByText("停止中").waitFor();
    await h.getByText("このセミナーは停止されています").waitFor();
    await a.getByText("このセミナーは停止されています").waitFor();
    await shot(h, "host-stopped");
    if (!process.env.TEST_URL?.startsWith("https")) {
      await shot(admin, "admin");
      await admin.setViewportSize({ width: 390, height: 844 });
      await shot(admin, "admin-mobile");
    }
    for (const query of ["", "?host"])
      assert.deepEqual(await probe(query), { code: 4001, seen: ["stopped"] });
    await h.reload();
    await h.getByText("このセミナーは停止されています").waitFor();
    await row.getByRole("button", { name: "再開" }).click();
    await row.getByText("接続なし").waitFor();
    await h.reload();
    await h.getByText("受付終了 ・ 2票").waitFor();
    await a.click("#reload");
    await count(1);
    await row.getByRole("button", { name: "削除" }).click();
    await confirm(admin);
    await row.waitFor({ state: "detached" });
    await h.getByText("このセミナーは削除されました").waitFor();
    await a.getByText("このセミナーは削除されました").waitFor();
    assert.ok(!(await sessions()).some((r) => r.id === id));
    await a.reload();
    await a.getByText("セミナーが見つかりません").waitFor();
    // Leaves a new, empty session behind only if the host opens it again.
    await h.click("#new");
    await confirm(h);
    await h.waitForSelector("#reactions:checked");
    assert.notEqual(await h.inputValue("#link"), join);
    await shot(h, "host-new");
    await h.setViewportSize({ width: 390, height: 844 });
    await h.check('[value="overlay"]', { force: true });
    await shot(h, "host-mobile");
    const [fresh] = (await sessions()).filter((r) => !before.includes(r.id));
    assert.equal((await call("/" + fresh.id, "DELETE")).status, 200);
  }
  console.log("passed");
} finally {
  fixture.close();
  await browser.close();
}
