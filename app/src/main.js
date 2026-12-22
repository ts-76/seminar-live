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
let state;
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
    "<h2>投影に接続中…</h2><p>このウィンドウは開いたまま資料に戻ってください。閉じると投影が終了します。</p>";
  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, join, { width: 176, margin: 3 });
  qrPixels = canvas
    .getContext("2d")
    .getImageData(0, 0, canvas.width, canvas.height);
} else if (stage) {
  document.title = "投影";
  document.body.className = "stage";
  main.innerHTML =
    '<iframe title="セミナー資料" sandbox="allow-scripts allow-same-origin allow-forms allow-presentation" referrerpolicy="no-referrer"></iframe><canvas hidden></canvas><section id="results" hidden></section>';
  qr();
} else if (host) {
  main.innerHTML = `
 <header><h1>セミナー設定</h1><strong id="presence">参加者 —</strong><small>接続中</small></header>
 <div class="layout"><div>
 <section><h2>投影画面</h2>
 <form id="page"><label>表示するページ<input type="url" required maxlength="4096" placeholder="https://" id="url"></label><button>反映</button></form>
 <a target="_blank" rel="noopener" href="/?screen=${id}">投影画面を開く ↗</a>
 <div class="bookmark">
 <h2>開いているページに重ねる</h2>
 <a id="bookmark" draggable="true">セミナー投影</a>
 <p>このリンクをブックマークバーにドラッグし、資料のページで選ぶと投影を開始・終了できます。投影中は小窓を開いたままにしてください。</p>
 <small>新しいセミナーを作成したら、登録し直してください。</small>
 </div></section>
 <section><h2>アンケート</h2><div id="results"></div>
 <div id="controls" hidden><button id="toggle"></button><button id="close" class="light">締め切る</button></div>
 <form id="poll"><label>質問<input id="question" maxlength="120" required placeholder="今日の内容はいかがでしたか？"></label>
 <label>選択肢（1行に1つ、2〜6件）<textarea rows="4" required placeholder="よく理解できた&#10;もう少し聞きたい"></textarea></label>
 <button id="start">投票を開始</button></form></section></div>
 <aside><section><h2>参加用リンク</h2><canvas></canvas>
 <input readonly aria-label="参加用URL" id="link"><button class="light" id="copy">URLをコピー</button>
 <label><input type="checkbox" id="qr"> QRコードを投影</label>
 <label><input type="checkbox" id="reactions"> リアクションを受け付ける</label></section>
 <button id="new" class="light">新しいセミナーを作成</button></aside></div>`;
  qr();
  const link = $("#bookmark");
  link.href = bookmark(location.origin + "/?screen=" + id + "&relay=1");
  link.onclick = (event) => {
    event.preventDefault();
    alert("リンクをブックマークバーにドラッグして登録してください。");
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
  $("#new").onclick = () => {
    if (
      confirm(
        "現在の設定画面には戻れなくなります。新しい参加用URLを発行しますか？",
      )
    ) {
      localStorage.removeItem("hostKey");
      location.replace("/");
    }
  };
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
      return alert("外部ページのHTTPS URLを指定してください。");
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
      return alert(
        "質問と、重複しない選択肢を2〜6件（各60文字以内）入力してください。",
      );
    admin("start", { question, options });
  };
} else {
  document.title = "セミナーに参加";
  main.className = "guest";
  main.innerHTML =
    '<header><h1>セミナーに参加</h1><small>接続中</small></header><section id="emoji"><h2>リアクション</h2><div></div></section><section id="ballot"></section><section id="results" hidden></section>';
  for (const emoji of emojis) {
    const b = node("button", emoji);
    b.onclick = () => {
      send({ type: "react", emoji });
      b.animate([{ transform: "translateY(-8px)" }, {}], 250);
    };
    $("#emoji div").append(b);
  }
}

const socket = connect("/live/[id]", { params: { id } });
function send(event) {
  if (socket.status.state === "open") socket.send(event);
}
function admin(action, values = {}) {
  send({ type: "admin", key, action, ...values });
}
socket.on("status", ({ state: status }) => {
  const online = status === "open";
  if (relay && !online) $("h2").textContent = "再接続中…";
  if (!stage) {
    $("small").textContent = online ? "● 接続中" : "再接続中…";
    main.querySelectorAll("section").forEach((el) => (el.inert = !online));
  }
  if (host && !online) $("#presence").textContent = "参加者 —";
  if (host && online) admin("init");
  if (!host && !stage && online) send({ type: "join", user });
});
socket.on("message", ({ type, data }) => {
  if (type === "presence") {
    if (host) $("#presence").textContent = "参加者 " + data + "人";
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
          { transform: "translateY(-58vh)", opacity: 0 },
        ],
        2200,
      )
      .finished.then(() => icon.remove());
  } else if (type === "accepted") {
    localStorage["vote:" + data.id] = data.index;
    render();
  } else if (data) {
    state = data;
    render();
  } else if (relay) $("h2").textContent = "セミナーが見つかりません";
  else if (!host && !stage)
    $("#ballot").textContent = "セミナーが見つかりません";
});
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
    $("canvas").hidden = !state.qr;
  } else if (host) {
    if ($("#url") !== document.activeElement && $("#url").defaultValue !== url)
      $("#url").value = $("#url").defaultValue = url;
    for (const name of ["qr", "reactions"]) $("#" + name).checked = state[name];
    $("#controls").hidden = !p;
    $("#close").hidden = !p?.open;
    $("#toggle").textContent = p?.visible ? "結果を隠す" : "結果を表示";
    $("#poll").hidden = !!p?.open;
    $("#start").textContent = p ? "次の投票を開始" : "投票を開始";
  } else {
    $("#emoji").hidden = !state.reactions;
    const box = $("#ballot");
    const choice = p && localStorage["vote:" + p.id];
    box.replaceChildren(node("h2", p?.question ?? "アンケート開始前です"));
    if (p && choice != null)
      box.append(node("p", "回答済み　" + p.options[choice]));
    else if (p?.open)
      p.options.forEach((o, index) => {
        const b = node("button", o);
        b.onclick = () => send({ type: "vote", user, index, poll: p.id });
        box.append(b);
      });
    else if (p) box.append(node("p", "投票は終了しました"));
  }
  const result = $("#results");
  result.hidden = !p || (!host && !p.visible);
  if (result.hidden) return;
  const total = p.counts.reduce((a, b) => a + b, 0);
  result.replaceChildren(
    node("h2", p.question),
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
