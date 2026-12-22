import "./style.css";
import { bookmark } from "./bookmark";
import { connect } from "void/ws";
import QRCode from "qrcode";
import { roomId, emojis, limits } from "../shared";

const $ = (s) => document.querySelector(s);
const main = $("main");
const params = new URLSearchParams(location.search);
const relay = params.has("relay"),
  stage = relay || params.has("screen"),
  host = !stage && !params.has("join");
const key = host ? (localStorage.hostKey ??= crypto.randomUUID()) : "";
const id = host
  ? await roomId(key)
  : (params.get(stage ? "screen" : "join") ?? (await currentRoom()));
const join = location.origin + "/?join=" + id;
const userKey = "user:" + id;
const user =
  host || stage ? "" : (localStorage[userKey] ??= crypto.randomUUID());
const emojiNames = ["拍手", "いいね", "ハート", "笑顔", "ひらめき", "ばんざい"];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let state, library, stopped, guests, editing, saving;
// The bookmark names no seminar, so one registration follows the latest one made
// in this browser. The token keeps other sites from opening this popup to read it.
async function currentRoom() {
  const { hostKey, relayToken } = localStorage;
  return hostKey && relayToken && params.get("relay") === relayToken
    ? roomId(hostKey)
    : "none";
}
function node(tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}
function qr() {
  QRCode.toCanvas($("canvas"), join, { width: 176, margin: 3 });
}
function project(payload) {
  window.opener?.postMessage({ type: "seminar-live", ...payload }, "*");
}
let qrPixels;
if (relay) {
  document.title = "セミナー投影";
  main.innerHTML =
    "<h2>投影に接続中…</h2><p id='hint'>このウィンドウは開いたまま資料に戻ってください。閉じると投影が終了します。</p>";
  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, join, { width: 176, margin: 3 });
  qrPixels = canvas
    .getContext("2d")
    .getImageData(0, 0, canvas.width, canvas.height);
} else if (stage) {
  document.title = "投影";
  document.body.className = "stage";
  main.innerHTML =
    '<iframe title="セミナー資料" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" referrerpolicy="no-referrer" hidden></iframe><p id="blank" hidden></p><canvas hidden></canvas><section id="results" hidden></section>';
  qr();
} else if (host) {
  main.innerHTML = `
 <header><h1>セミナー設定</h1><strong id="presence">参加者 —</strong><small id="status">接続中…</small><button id="end" class="danger" hidden>セミナーを終了</button></header>
 <section id="closed" hidden><h2></h2><p></p>
 <div class="actions"><button id="resume">セミナーを再開</button><button id="new" class="light">新しいセミナーを作成</button></div></section>
 <div class="layout"><div>
 <section class="live"><form id="naming" class="line"><label>セミナー名<input id="name" maxlength="60" placeholder="例：第3回 使い方説明会" aria-describedby="name-note"></label><button>保存</button></form>
 <p id="name-note" class="note" role="status">参加者の画面にも表示されます。</p></section>
 <section class="live"><h2>資料の投影</h2>
 <fieldset class="modes"><legend>投影方法</legend>
 <label><input type="radio" name="mode" value="url" checked>URLを指定</label>
 <label><input type="radio" name="mode" value="overlay">ページに重ねる</label></fieldset>
 <div id="mode-url">
 <form id="page" class="line" novalidate><label>資料のURL<input type="url" maxlength="4096" placeholder="https://" id="url" aria-describedby="page-note"></label><button>反映</button></form>
 <p id="page-note" class="note" role="status"></p>
 <a class="button light" target="_blank" rel="noopener" href="/?screen=${id}">投影画面を開く</a>
 <p class="note">資料が表示されないときは、資料側が埋め込みを禁止している場合があります。「ページに重ねる」を使ってください。</p></div>
 <div id="mode-overlay" hidden>
 <ol><li>PCのブラウザで、下のボタンをブックマークバーにドラッグして登録します。</li><li>資料のページを開き、登録したブックマークを選ぶと投影が始まります。もう一度選ぶと終わります。</li></ol>
 <a id="bookmark" draggable="true">セミナー投影</a>
 <p id="bookmark-note" class="note" role="status">登録は初回だけです。このブラウザで最後に作成したセミナーが投影されます。投影中に開く小窓は、閉じずにそのままにしてください。</p></div></section>
 <section id="survey"><h2>アンケート</h2><div id="results"></div>
 <div id="controls" class="actions" hidden><button id="toggle"></button><button id="close" class="light">投票を締め切る</button></div>
 <div class="live"><h3>用意した質問</h3><p id="queue-note" class="note" role="status"></p><ul id="queue"></ul>
 <form id="poll" novalidate><h3></h3><label>質問<input id="question" maxlength="120" placeholder="今日の内容はいかがでしたか？"></label>
 <label>選択肢（1行に1つ、2〜6件）<textarea rows="4" placeholder="よく理解できた&#10;もう少し聞きたい"></textarea></label>
 <p id="poll-note" class="note error" role="alert"></p>
 <div class="actions"><button id="save"></button><button type="button" id="cancel" class="light">編集をやめる</button></div></form></div>
 <details id="history" hidden><summary></summary><div></div></details></section></div>
 <aside class="live"><section><h2>参加者の招待</h2><canvas></canvas>
 <input readonly aria-label="参加用URL" id="link"><button class="light" id="copy">URLをコピー</button></section>
 <section><h2>投影の表示</h2>
 <label class="check"><input type="checkbox" id="qr">参加用QRコードを表示</label>
 <label class="check"><input type="checkbox" id="reactions">リアクションを受け付ける</label></section></aside></div>
 <dialog aria-labelledby="ask-title"><form method="dialog"><h2 id="ask-title"></h2><p></p><label class="check" id="carry" hidden><input type="checkbox"><span></span></label><div class="actions"><button value="">キャンセル</button><button value="ok" class="danger"></button></div></form></dialog>`;
  qr();
  const link = $("#bookmark");
  link.href = bookmark(
    location.origin +
      "/?relay=" +
      (localStorage.relayToken ??= crypto.randomUUID()),
  );
  link.onclick = (event) => {
    event.preventDefault();
    $("#bookmark-note").textContent =
      "ここではクリックせず、ブックマークバーにドラッグして登録してください。";
  };
  $("#link").value = join;
  $("#copy").onclick = async (e) => {
    try {
      await navigator.clipboard.writeText(join);
      $("#copy").textContent = "コピーしました";
      setTimeout(() => ($("#copy").textContent = "URLをコピー"), 1600);
    } catch {
      $("#link").select();
    }
  };
  $("#new").onclick = async () => {
    // An ended or stopped seminar has no live connections left to lose.
    const drafts = reusable();
    const kept = drafts.slice(0, limits.queue);
    $("#carry input").checked = true;
    $("#carry span").textContent =
      "質問を引き継ぐ（" +
      (drafts.length > kept.length ? "最初の" : "") +
      kept.length +
      "件）";
    if (
      await ask(
        "新しいセミナーを作成しますか？",
        "参加用URLが新しくなります。このセミナーの設定と結果は、この画面から開けなくなります。",
        "作成する",
        kept.length > 0,
      )
    ) {
      if (kept.length && $("#carry input").checked)
        localStorage.carry = JSON.stringify(kept);
      else localStorage.removeItem("carry");
      localStorage.removeItem("hostKey");
      location.replace("/");
    }
  };
  $("#end").onclick = async () => {
    if (
      await ask(
        "セミナーを終了しますか？",
        (guests ? "参加者" + guests + "人の接続と" : "参加者の受付と") +
          "投影を止め、受付中の投票を締め切ります。設定と結果は残り、あとで再開できます。",
        "終了する",
      )
    )
      admin("end");
  };
  $("#resume").onclick = () => admin("resume");
  const modes = document.querySelectorAll("[name=mode]");
  const showMode = (mode) => {
    for (const input of modes) {
      input.checked = input.value === mode;
      $("#mode-" + input.value).hidden = !input.checked;
    }
  };
  for (const input of modes)
    input.onchange = () => {
      localStorage.projection = input.value;
      showMode(input.value);
    };
  showMode(localStorage.projection === "overlay" ? "overlay" : "url");
  $("#url").oninput = () => pageNote("");
  $("#naming").onsubmit = (e) => {
    e.preventDefault();
    $("#name-note").textContent = "保存中…";
    admin("name", { name: $("#name").value });
  };
  $("#cancel").onclick = () => edit(null);
  edit(null);
  for (const action of ["toggle", "close", "reactions", "qr"])
    $("#" + action).onclick = () => admin(action);
  $("#page").onsubmit = (e) => {
    e.preventDefault();
    const url = URL.parse($("#url").value);
    if (
      !url ||
      url.protocol !== "https:" ||
      url.origin === location.origin ||
      url.username ||
      url.password
    )
      return pageNote(
        "https:// で始まる外部ページのURLを入力してください。",
        true,
      );
    pageNote("反映中…");
    admin("page", { url: url.href });
  };
  $("#poll").onsubmit = (e) => {
    e.preventDefault();
    const options = $("textarea")
      .value.split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const question = $("#question").value.trim();
    if (
      !question ||
      options.length < 2 ||
      options.length > 6 ||
      options.some((o) => o.length > 60) ||
      new Set(options).size !== options.length
    )
      return ($("#poll-note").textContent =
        "質問と、重複しない選択肢を2〜6件（各60文字以内）入力してください。");
    $("#poll-note").textContent = "";
    // Reuse the ID until the server confirms, so a double click adds one item.
    saving = editing ?? saving ?? crypto.randomUUID();
    admin("save", { item: saving, question, options });
  };
} else {
  document.title = "セミナーに参加";
  main.className = "guest";
  main.innerHTML =
    '<header><h1>セミナーに参加</h1><small id="status">接続中…</small></header><section id="closed" hidden><h2></h2><p></p><div class="actions"><button id="reload" class="light">開き直す</button></div></section><section id="emoji"><h2>リアクション</h2><div></div></section><section id="ballot" aria-live="polite"></section><section id="results" hidden></section>';
  $("#reload").onclick = () => location.reload();
  for (const [i, emoji] of emojis.entries()) {
    const b = node("button", emoji);
    b.ariaLabel = emojiNames[i];
    b.onclick = () => {
      send({ type: "react", emoji });
      if (!calm.matches)
        b.animate([{ transform: "translateY(-8px)" }, {}], 250);
    };
    $("#emoji div").append(b);
  }
}

// Every question of this seminar, asked ones first, without its results.
function reusable() {
  const { queue = [], history = [] } = library ?? {};
  const drafts = [...history, state?.poll, ...queue]
    .filter(Boolean)
    .map(({ question, options }) => ({ question, options }));
  return [...new Map(drafts.map((d) => [JSON.stringify(d), d])).values()];
}
function ask(title, body, label, carry = false) {
  const dialog = $("dialog");
  $("#carry").hidden = !carry;
  $("dialog h2").textContent = title;
  $("dialog p").textContent = body;
  $("dialog [value=ok]").textContent = label;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "ok");
  });
}
function edit(draft) {
  editing = draft?.id;
  $("#poll").reset();
  $("#poll-note").textContent = "";
  $("#poll h3").textContent = draft ? "質問を編集" : "質問を追加";
  $("#save").textContent = draft ? "変更を保存" : "質問を追加";
  $("#cancel").hidden = !draft;
  gate();
  if (!draft) return;
  $("#question").value = draft.question;
  $("textarea").value = draft.options.join("\n");
  $("#question").focus();
}
function sync(input, value) {
  if (input.defaultValue === value) return;
  if (input !== document.activeElement) input.value = value;
  input.defaultValue = value;
}
function pageNote(text, error = false) {
  $("#page-note").textContent = text;
  $("#page-note").classList.toggle("error", error);
  $("#url").ariaInvalid = String(error);
}

const socket = connect("/live/[id]" + (host ? "?host" : ""), {
  params: { id },
});
function send(event) {
  if (socket.status.state === "open") socket.send(event);
}
function admin(action, values = {}) {
  send({ type: "admin", key, action, ...values });
}
// The server refuses this session, so do not reconnect.
function stop(reason) {
  const projected = !!state;
  stopped = reason;
  socket.close();
  const [title, body] = {
    ended: [
      "セミナーは終了しました",
      "ご参加ありがとうございました。再開の案内があったら、開き直してください。",
    ],
    operator: [
      "このセミナーは停止されています",
      "運営者が接続を停止しました。設定と結果は残っています。再開されたら、このページを開き直してください。",
    ],
    deleted: [
      "このセミナーは削除されました",
      "運営者が設定と結果を削除しました。",
    ],
  }[reason];
  if (relay) {
    project({ poll: null, code: null });
    $("h2").textContent = title;
    $("#hint").textContent = "このウィンドウは閉じてかまいません。";
    // Closing the popup also removes the overlay from the page.
    if (projected && window.opener) window.close();
  } else if (stage) {
    // Keep the slides up. Only the overlay goes away.
    $("canvas").hidden = $("#results").hidden = true;
    if (!projected) blank(title);
  } else {
    $("dialog")?.close();
    main.classList.add("ended", "refused");
    $("#closed").hidden = false;
    $("#closed h2").textContent = title;
    $("#closed p").textContent = body;
    $("#status").textContent = "";
    if (host) {
      $("#presence").textContent = "";
      $("#end").hidden = $("#resume").hidden = true;
    } else if (reason === "deleted") $("#reload").hidden = true;
  }
}
function showGuests() {
  $("#presence").textContent = state?.ended
    ? ""
    : "参加者 " + (guests ?? "—") + (guests == null ? "" : "人");
}
function blank(text) {
  $("#blank").textContent = text;
  $("#blank").hidden = !text;
}
socket.on("status", ({ state: status }) => {
  if (stopped) return;
  const online = status === "open";
  if (relay && !online) $("h2").textContent = "再接続中…";
  if (!stage) {
    $("#status").textContent = online ? "接続中" : "再接続中…";
    $("#status").classList.toggle("online", online);
    main.querySelectorAll("section").forEach((el) => (el.inert = !online));
    if (host) $("#end").disabled = !online;
  }
  if (host && !online) {
    guests = null;
    showGuests();
  }
  if (host && online) admin("init");
  if (!host && !stage && online) send({ type: "join", user });
});
socket.on("message", ({ type, data }) => {
  if (type === "stopped") return stop(data);
  if (type === "presence") {
    guests = data;
    if (host) showGuests();
    return;
  }
  if (type === "library") {
    library = data;
    if (localStorage.carry) {
      // Kept until the server has the questions, in case the connection drops.
      if (library.queue.length || library.history.length || state?.poll)
        localStorage.removeItem("carry");
      else admin("import", { drafts: JSON.parse(localStorage.carry) });
    }
    if (saving && library.queue.some((q) => q.id === saving)) {
      saving = null;
      edit(null);
    }
    return renderLibrary();
  }
  if (type === "react") {
    if (!stage) return;
    if (relay) return project({ emoji: data });
    const icon = node("span", data);
    icon.style.left = 4 + Math.random() * 88 + "%";
    main.append(icon);
    icon
      .animate(
        [
          { transform: "translateY(0)" },
          {
            transform: calm.matches ? "none" : "translateY(-58vh)",
            opacity: 0,
          },
        ],
        2200,
      )
      .finished.then(() => icon.remove());
  } else if (type === "accepted") {
    localStorage["vote:" + data.id] = data.index;
    render();
  } else if (data) {
    const previous = state;
    state = data;
    if (host && previous) settle(previous);
    render();
  } else if (relay) {
    $("h2").textContent = "セミナーが見つかりません";
    $("#hint").textContent =
      "ブックマークを登録したブラウザで設定画面を開いてください。直らないときは、ブックマークを登録し直してください。";
  } else if (stage) blank("セミナーが見つかりません");
  else if (!host) {
    $("#emoji").hidden = true;
    $("#ballot").replaceChildren(
      node("h2", "セミナーが見つかりません"),
      node("p", "参加用URLが正しいか、主催者に確認してください。"),
    );
  }
});
// Confirm a request only once the server has accepted it.
function settle(previous) {
  if ($("#page-note").textContent === "反映中…")
    pageNote("投影画面に反映しました。");
  if ($("#name-note").textContent === "保存中…")
    $("#name-note").textContent = "保存しました。";
}
// Kept out of render(), which runs on every vote and would replace a button
// while it is being pressed.
function renderLibrary() {
  const { queue, history } = library;
  $("#queue").replaceChildren(
    ...queue.map((draft) => {
      const item = node("li", "");
      const text = node("div", "");
      text.append(
        node("strong", draft.question),
        node("small", draft.options.join(" / ")),
      );
      const actions = node("div", "");
      actions.className = "actions";
      for (const [label, style, run] of [
        ["開始", "start", () => admin("start", { item: draft.id })],
        ["編集", "light", () => edit(draft)],
        [
          "削除",
          "danger",
          async () => {
            if (await ask("質問を削除しますか？", draft.question, "削除する")) {
              if (editing === draft.id) edit(null);
              admin("remove", { item: draft.id });
            }
          },
        ],
      ]) {
        const button = node("button", label);
        button.className = style;
        button.ariaLabel = label + "：" + draft.question;
        button.onclick = run;
        actions.append(button);
      }
      item.append(text, actions);
      return item;
    }),
  );
  $("#history").hidden = !history.length;
  $("#history summary").textContent =
    "これまでの結果（" + history.length + "件）";
  $("#history div").replaceChildren(
    ...history.toReversed().map((poll) => {
      const past = node("article", "");
      tally(past, poll, poll.question);
      return past;
    }),
  );
  gate();
}
function gate() {
  if (!library) return;
  const full = library.history.length >= limits.history;
  document
    .querySelectorAll("#queue .start")
    .forEach((b) => (b.disabled = full || !!state?.poll?.open));
  $("#save").disabled = !editing && library.queue.length >= limits.queue;
  $("#queue-note").textContent = full
    ? "結果の保存は" +
      limits.history +
      "件までです。続けるには新しいセミナーを作成してください。"
    : library.queue.length >= limits.queue
      ? "用意できる質問は" + limits.queue + "件までです。"
      : !library.queue.length
        ? "先に質問を追加しておくと、当日は「開始」を押すだけで投票を始められます。"
        : state?.poll?.open
          ? "受付中の投票を締め切ると、次の質問を開始できます。"
          : "";
}
function render() {
  const { poll: p, url } = state;
  if (stage) {
    if (relay) {
      $("h2").textContent = window.opener
        ? "投影中"
        : "資料のページから起動してください";
      return project({
        poll: p?.visible ? p : null,
        code: state.qr ? qrPixels : null,
      });
    }
    if (url && $("iframe").src !== url) $("iframe").src = url;
    $("iframe").hidden = !url;
    blank(url ? "" : "設定画面で資料のURLを指定すると、ここに表示されます。");
    $("canvas").hidden = !state.qr;
  } else if (host) {
    const { ended } = state;
    main.classList.toggle("ended", ended);
    $("#closed").hidden = !ended;
    $("#end").hidden = ended;
    showGuests();
    if (ended) {
      $("#closed h2").textContent = "セミナーは終了しました";
      $("#closed p").textContent =
        "参加者の受付と投影を止めています。再開したら、投影画面と参加者のページを開き直してください。設定と結果は、この画面を最後に閉じてから30日後に自動で削除されます。";
    }
    document.title = (state.name ? state.name + " - " : "") + "セミナー設定";
    $("#survey").hidden = ended && !p;
    sync($("#url"), url);
    sync($("#name"), state.name ?? "");
    for (const name of ["qr", "reactions"]) $("#" + name).checked = state[name];
    $("#controls").hidden = !p || ended;
    $("#close").hidden = !p?.open;
    $("#toggle").textContent = p?.visible ? "投影の結果を隠す" : "結果を投影";
    gate();
  } else {
    document.title = $("h1").textContent = state.name || "セミナーに参加";
    $("#emoji").hidden = !state.reactions;
    const box = $("#ballot");
    const choice = p && localStorage["vote:" + p.id];
    box.replaceChildren(node("h2", p?.question ?? "アンケート"));
    if (!p)
      box.append(
        node("p", "主催者がアンケートを始めると、ここに表示されます。"),
      );
    if (p && choice != null)
      box.append(node("p", "回答済み：" + p.options[choice]));
    else if (p?.open)
      p.options.forEach((o, index) => {
        const b = node("button", o);
        b.onclick = () => {
          send({ type: "vote", user, index, poll: p.id });
          b.classList.add("chosen");
        };
        box.append(b);
      });
    else if (p) box.append(node("p", "投票は締め切られました"));
  }
  const result = $("#results");
  result.hidden = !p || (!host && !p.visible);
  if (result.hidden) return;
  tally(result, p, host || stage ? p.question : "アンケートの結果");
}
function tally(result, p, title) {
  const total = p.counts.reduce((a, b) => a + b, 0);
  result.classList.add("tally");
  result.replaceChildren(
    node(result.id ? "h2" : "h3", title),
    node("small", (p.open ? "受付中" : "受付終了") + " ・ " + total + "票"),
  );
  p.options.forEach((o, i) => {
    const n = p.counts[i] ?? 0,
      rate = total ? Math.round((n * 100) / total) : 0;
    const row = node("div", o);
    row.append(node("strong", n + "票　" + rate + "%"));
    const bar = node("progress", "");
    bar.max = 100;
    bar.value = rate;
    result.append(row, bar);
  });
}
