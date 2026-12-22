import "./style.css";
import { bookmark } from "./bookmark";
import { connect } from "void/ws";
import QRCode from "qrcode";
import { roomId, emojis } from "../shared";

const $ = (s) => document.querySelector(s);
const main = $("main");
const params = new URLSearchParams(location.search);
const stage = params.has("screen"),
  relay = stage && params.has("relay"),
  host = !stage && !params.has("join");
const key = host ? (localStorage.hostKey ??= crypto.randomUUID()) : "";
const id = host ? await roomId(key) : params.get(stage ? "screen" : "join");
const join = location.origin + "/?join=" + id;
const userKey = "user:" + id;
const user =
  host || stage ? "" : (localStorage[userKey] ??= crypto.randomUUID());
const emojiNames = ["拍手", "いいね", "ハート", "笑顔", "ひらめき", "ばんざい"];
const calm = matchMedia("(prefers-reduced-motion: reduce)");
let state, stopped, guests;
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
 <section class="live"><h2>資料の投影</h2>
 <fieldset class="modes"><legend>投影方法</legend>
 <label><input type="radio" name="mode" value="url" checked>URLを指定</label>
 <label><input type="radio" name="mode" value="overlay">ページに重ねる</label></fieldset>
 <div id="mode-url">
 <form id="page" novalidate><label>資料のURL<input type="url" maxlength="4096" placeholder="https://" id="url" aria-describedby="page-note"></label><button>反映</button></form>
 <p id="page-note" class="note" role="status"></p>
 <a class="button light" target="_blank" rel="noopener" href="/?screen=${id}">投影画面を開く</a>
 <p class="note">資料が表示されないときは、資料側が埋め込みを禁止している場合があります。「ページに重ねる」を使ってください。</p></div>
 <div id="mode-overlay" hidden>
 <ol><li>PCのブラウザで、下のボタンをブックマークバーにドラッグして登録します。</li><li>資料のページを開き、登録したブックマークを選ぶと投影が始まります。もう一度選ぶと終わります。</li></ol>
 <a id="bookmark" draggable="true">セミナー投影</a>
 <p id="bookmark-note" class="note" role="status">投影中に開く小窓は、閉じずにそのままにしてください。新しいセミナーを作成したら、登録し直してください。</p></div></section>
 <section id="survey"><h2>アンケート</h2><div id="results"></div>
 <div id="controls" class="actions" hidden><button id="toggle"></button><button id="close" class="light">投票を締め切る</button></div>
 <form id="poll" class="live" novalidate><h3 id="next" hidden>次のアンケート</h3><label>質問<input id="question" maxlength="120" placeholder="今日の内容はいかがでしたか？"></label>
 <label>選択肢（1行に1つ、2〜6件）<textarea rows="4" placeholder="よく理解できた&#10;もう少し聞きたい"></textarea></label>
 <p id="poll-note" class="note error" role="alert"></p>
 <button id="start">投票を開始</button></form></section></div>
 <aside class="live"><section><h2>参加者の招待</h2><canvas></canvas>
 <input readonly aria-label="参加用URL" id="link"><button class="light" id="copy">URLをコピー</button></section>
 <section><h2>投影の表示</h2>
 <label class="check"><input type="checkbox" id="qr">参加用QRコードを表示</label>
 <label class="check"><input type="checkbox" id="reactions">リアクションを受け付ける</label></section></aside></div>
 <dialog aria-labelledby="ask-title"><form method="dialog"><h2 id="ask-title"></h2><p></p><div class="actions"><button value="">キャンセル</button><button value="ok" class="danger"></button></div></form></dialog>`;
  qr();
  const link = $("#bookmark");
  link.href = bookmark(location.origin + "/?screen=" + id + "&relay=1");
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
    if (
      await ask(
        "新しいセミナーを作成しますか？",
        "参加用URLが新しくなります。このセミナーの設定と結果は、この画面から開けなくなります。",
        "作成する",
      )
    ) {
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
    admin("start", { question, options });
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

function ask(title, body, label) {
  const dialog = $("dialog");
  $("dialog h2").textContent = title;
  $("dialog p").textContent = body;
  $("dialog [value=ok]").textContent = label;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "ok");
  });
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
  } else if (relay) $("h2").textContent = "セミナーが見つかりません";
  else if (stage) blank("セミナーが見つかりません");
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
  if (state.poll && state.poll.id !== previous.poll?.id) $("#poll").reset();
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
    $("#survey").hidden = ended && !p;
    if ($("#url") !== document.activeElement && $("#url").defaultValue !== url)
      $("#url").value = $("#url").defaultValue = url;
    for (const name of ["qr", "reactions"]) $("#" + name).checked = state[name];
    $("#controls").hidden = !p || ended;
    $("#close").hidden = !p?.open;
    $("#toggle").textContent = p?.visible ? "投影の結果を隠す" : "結果を投影";
    $("#poll").hidden = !!p?.open;
    $("#next").hidden = !p;
  } else {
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
  const total = p.counts.reduce((a, b) => a + b, 0);
  result.replaceChildren(
    node("h2", host || stage ? p.question : "アンケートの結果"),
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
