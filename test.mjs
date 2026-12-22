import { chromium } from "playwright";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { overage, usageOf } from "./app/src/cost.ts";

// The worked examples on Cloudflare's Durable Objects pricing page.
const none = {
  connections: 0,
  requests: 0,
  duration: 0,
  rowsRead: 0,
  rowsWritten: 0,
};
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
near(overage({ ...none, requests: 1_500_000, duration: 128_000 }), 0.15);
near(overage({ ...none, requests: 3_750_000, duration: 11_059_200 }), 137.95);
assert.deepEqual(usageOf({ people: 100, hours: 2, reactions: 20, polls: 3 }), {
  connections: 102,
  requests: 322,
  duration: 921.6,
  rowsRead: 14000,
  rowsWritten: 900,
});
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
  // The bookmark finds the seminar through this browser's storage.
  const target = await h.context().newPage();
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
  await h.fill("#name", "説明会");
  await h.click("#naming button");
  await h.getByText("保存しました。").waitFor();
  await a.getByRole("heading", { name: "説明会" }).waitFor();
  // Everything participants receive, to prove drafts and past results stay out.
  const received = [];
  const spy = await a.context().newPage();
  spy.on("websocket", (ws) =>
    ws.on("framereceived", (f) => received.push(String(f.payload))),
  );
  await spy.goto(join);
  await spy.getByRole("heading", { name: "説明会" }).waitFor();
  const add = async (question, options) => {
    await h.fill("#question", question);
    await h.fill("textarea", options);
    await h.click("#save");
    await h.locator("#queue li").filter({ hasText: question }).waitFor();
    assert.equal(await h.inputValue("#question"), "");
  };
  const start = (question) =>
    h.getByRole("button", { name: "開始：" + question, exact: true });
  await add("下書き", "あ\nい");
  await add("Q", "A\nB");
  await h.getByRole("button", { name: "編集：下書き" }).click();
  await h.fill("#question", "二問目");
  await h.click("#save");
  await start("二問目").waitFor();
  assert.equal(await h.locator("#queue li").count(), 2);
  await start("Q").click();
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
  assert.equal(await start("二問目").isDisabled(), true);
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
  // Like the page, retry when the connection never opened.
  const probe = (query, message, retries = 2) =>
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
      let opened = false;
      ws.onopen = () => {
        opened = true;
        if (message) ws.send(JSON.stringify(message));
      };
      ws.onmessage = (e) => seen.push(JSON.parse(e.data).type);
      ws.onclose = (e) => {
        if (opened || !retries) return finish(e.code);
        clearTimeout(timer);
        resolve(probe(query, message, retries - 1));
      };
    });
  const shots = process.env.SHOTS;
  const shot = async (p, name) =>
    shots && p.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
  // Starting the next question moves Q to the past results.
  await start("二問目").click();
  await a.getByRole("button", { name: "あ", exact: true }).click();
  await h.getByText("受付中 ・ 1票").waitFor();
  await h.click("#history summary");
  await h.locator("#history").getByText("受付終了 ・ 2票").waitFor();
  await add("三問目", "はい\nいいえ");
  await h.getByRole("button", { name: "削除：三問目" }).click();
  await h.click("dialog [value=ok]");
  await h.getByText("先に質問を追加しておくと").waitFor();
  await add("四問目", "はい\nいいえ");
  await spy.getByRole("heading", { name: "二問目" }).waitFor();
  assert.ok(received.length > 3);
  for (const secret of ["下書き", "三問目", "四問目", "library", "history"])
    assert.ok(!received.some((f) => f.includes(secret)), secret);
  await spy.close();
  await h.click("#toggle");
  await s.getByText("受付中 ・ 1票").waitFor();
  await shot(h, "host");
  await shot(a, "guest");
  const confirm = (p) => p.click("dialog [value=ok]");

  // The embedding header names this origin, and the estimate follows its inputs.
  assert.equal(await h.isVisible("#embedding code"), false);
  await shot(h, "host-embedding-closed");
  await h.click("#embedding summary");
  await h.locator("#embedding code").waitFor();
  const [header, policy] = (await h.textContent("#embedding code")).split(": ");
  assert.equal(header, "Content-Security-Policy");
  assert.equal(policy, "frame-ancestors 'self' " + new URL(base).origin);
  const framed = await page(join.replace("join=", "screen="));
  for (const [allowed, text] of [
    ["frame-ancestors 'self'", 0],
    [policy, 1],
  ]) {
    await framed.route("https://slides.example/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: { [header]: allowed },
        body: "<p>embedded</p>",
      }),
    );
    const loaded = framed.waitForResponse("https://slides.example/");
    await framed.reload();
    await loaded;
    await framed.waitForTimeout(500);
    const slides = framed.frameLocator("iframe").getByText("embedded");
    assert.equal(await slides.count(), text, allowed);
  }
  await framed.close();
  const cost = h.locator("#cost");
  await cost.locator("> summary").click();
  await cost.getByText("200人時").waitFor();
  await cost.getByText("1日の無料枠内").waitFor();
  await cost.getByText("$0（基本料金の範囲内）").waitFor();
  await shot(h, "host-cost");
  await cost.locator("[name=hours]").fill("");
  await cost.locator("[name=hours]").pressSequentially("1.5");
  await cost.getByText("150人時").waitFor();
  await cost.locator("[name=hours]").fill("2");
  await cost.locator("[name=people]").fill("20000");
  await cost.getByText("40,000人時").waitFor();
  await cost.getByText("1日の無料枠を超過（書き込み）").waitFor();

  // Host: cancel, end, reload, resume.
  await h.click("#end");
  await shot(h, "host-confirm");
  await h.click("dialog [value=cancel]");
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
  await h.getByText("受付終了 ・ 1票").waitFor();
  await h.click("#history summary");
  await h.locator("#history").getByText("受付終了 ・ 2票").waitFor();
  await h.click("#resume");
  await count(0);
  await start("四問目").waitFor();
  await a.click("#reload");
  await count(1);
  await a.getByText("回答済み：あ").waitFor();
  await s.reload();
  await s.getByText("受付終了 ・ 1票").waitFor();
  // Bookmarks registered before the shared one still open their seminar.
  const old = await page(join.replace("join=", "relay=1&screen="));
  await old.getByText("資料のページから起動してください").waitFor();
  await old.close();
  // Another site cannot open the popup without this browser's token.
  const guess = await h.context().newPage();
  await guess.goto(new URL("/?relay=1", base).href);
  await guess.getByText("セミナーが見つかりません").waitFor();
  await guess.close();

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
    await row.getByText("説明会").waitFor();
    await row.getByRole("button", { name: "停止" }).click();
    await confirm(admin);
    await row.getByText("停止中").waitFor();
    await h.getByText("このセミナーは停止されています").waitFor();
    await a.getByText("このセミナーは停止されています").waitFor();
    assert.equal(await h.isVisible("#toggle"), false);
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
    await h.getByText("受付終了 ・ 1票").waitFor();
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
    await h.getByText("質問を引き継ぐ（3件）").waitFor();
    await shot(h, "host-carry");
    await confirm(h);
    await h.waitForSelector("#reactions:checked");
    assert.notEqual(await h.inputValue("#link"), join);
    // The bookmark registered for the first seminar now shows this one.
    const followed = target.waitForEvent("popup");
    await toggle();
    await (await followed).getByText("投影中", { exact: true }).waitFor();
    assert.equal(await overlay.locator("canvas").isVisible(), false);
    await h.click("#qr");
    await overlay.locator("canvas").waitFor();
    await toggle();
    await overlay.waitFor({ state: "detached" });
    // Asked questions come first, in order, without their results.
    const questions = h.locator("#queue li strong");
    await start("Q").waitFor();
    assert.deepEqual(await questions.allTextContents(), [
      "Q",
      "二問目",
      "四問目",
    ]);
    assert.equal(await h.isVisible("#history"), false);
    await h.reload();
    await start("Q").waitFor();
    assert.equal(await questions.count(), 3);
    const [carried] = (await sessions()).filter((r) => !before.includes(r.id));
    // Declining starts empty.
    await h.click("#end");
    assert.equal(await h.isVisible("#carry"), false);
    await confirm(h);
    await h.click("#new");
    await h.uncheck("#carry input");
    await confirm(h);
    await h.getByText("先に質問を追加しておくと").waitFor();
    assert.equal(await questions.count(), 0);
    assert.equal((await call("/" + carried.id, "DELETE")).status, 200);
    await add(
      "今日の内容はいかがでしたか？",
      "よく理解できた\nもう少し聞きたい",
    );
    await add("次に聞きたいテーマは？", "使い方\n事例\n料金");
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
