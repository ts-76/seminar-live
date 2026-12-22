// Serialized into the bookmark. Do not reference module-scoped values here.
function toggleProjection(url: string) {
  const old = document.querySelector("[data-seminar-live]");
  if (old) {
    old.dispatchEvent(new Event("seminar-stop"));
    return;
  }
  const relay = window.open(url, "_blank", "popup,width=360,height=190")!;
  if (!relay) return alert("セミナー投影のポップアップを許可してください。");
  const layer = document.createElement("div");
  layer.dataset.seminarLive = "";
  Object.assign(layer.style, {
    position: "fixed",
    inset: "0",
    pointerEvents: "none",
    zIndex: "2147483647",
  });
  document.body.append(layer);
  const root = layer.attachShadow({ mode: "open" });
  function add<T extends keyof HTMLElementTagNameMap>(
    parent: Node,
    tag: T,
    text: string,
    styles: Partial<CSSStyleDeclaration> = {},
  ) {
    const el = document.createElement(tag);
    el.textContent = text;
    Object.assign(el.style, styles);
    parent.appendChild(el);
    return el;
  }
  const qr = add(root, "canvas", "", {
    position: "absolute",
    bottom: "3vh",
    left: "2vw",
    width: "min(25vw,176px)",
  });
  const box = add(root, "section", "", {
    position: "absolute",
    bottom: "3vh",
    right: "2vw",
    width: "min(68vw,560px)",
    boxSizing: "border-box",
    padding: "20px",
    background: "white",
    color: "#18181b",
    font: "clamp(15px,1.5vw,23px)/1.5 system-ui",
    boxShadow: "0 8px 32px #00000024",
    borderRadius: "12px",
    overflowWrap: "anywhere",
  });
  box.hidden = qr.hidden = true;
  function receive(event: MessageEvent) {
    if (
      event.source !== relay ||
      event.origin !== new URL(url).origin ||
      event.data?.type !== "seminar-live"
    )
      return;
    const { emoji, poll, code } = event.data;
    if (emoji) {
      const icon = add(root, "span", emoji, {
        position: "absolute",
        bottom: "0",
        left: 4 + Math.random() * 88 + "%",
        fontSize: "clamp(36px,5vw,80px)",
      });
      icon
        .animate(
          [
            { transform: "translateY(0)" },
            { transform: "translateY(-58vh)", opacity: 0 },
          ],
          2200,
        )
        .finished.then(() => icon.remove());
      return;
    }
    qr.hidden = !code;
    if (code) {
      qr.width = code.width;
      qr.height = code.height;
      qr.getContext("2d")!.putImageData(code, 0, 0);
    }
    box.replaceChildren();
    box.hidden = !poll;
    if (!poll) return;
    const total = poll.counts.reduce((a: number, b: number) => a + b, 0);
    add(box, "b", poll.question);
    add(
      box,
      "div",
      (poll.open ? "受付中" : "受付終了") + " ・ " + total + "票",
      { color: "#66666d", fontSize: "0.8em" },
    );
    poll.options.forEach((label: string, i: number) => {
      const n = poll.counts[i],
        pct = total ? Math.round((n * 100) / total) : 0;
      const row = add(box, "div", label, {
        display: "flex",
        justifyContent: "space-between",
        gap: "12px",
        marginTop: "10px",
      });
      add(row, "b", n + "票　" + pct + "%", { whiteSpace: "nowrap" });
      add(box, "div", "", {
        height: "6px",
        borderRadius: "4px",
        background:
          "linear-gradient(to right,#18181b " + pct + "%,#f1f1f3 " + pct + "%)",
      });
    });
  }
  function stop() {
    clearInterval(timer);
    window.removeEventListener("message", receive);
    window.removeEventListener("pagehide", stop);
    layer.remove();
    if (!relay.closed) relay.close();
  }
  const timer = setInterval(() => {
    if (relay.closed) stop();
  }, 500);
  layer.addEventListener("seminar-stop", stop);
  window.addEventListener("message", receive);
  window.addEventListener("pagehide", stop);
}
export function bookmark(url: string) {
  return (
    "javascript:" +
    encodeURIComponent(
      "void (" + toggleProjection.toString() + ")(" + JSON.stringify(url) + ")",
    )
  );
}
