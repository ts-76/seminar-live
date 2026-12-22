// Serialized into a bookmark. Keep this function independent of module scope.
function toggleProjection(url) {
  const old = document.querySelector("iframe[data-seminar-live]");
  if (old) {
    old.remove();
    if (old.src === url) return;
  }
  const frame = document.createElement("iframe");
  frame.dataset.seminarLive = "";
  frame.title = "セミナー投影";
  frame.tabIndex = -1;
  frame.referrerPolicy = "no-referrer";
  frame.style.cssText =
    "all:initial!important;position:fixed!important;inset:0!important;width:100%!important;height:100%!important;border:0!important;pointer-events:none!important;z-index:2147483647!important;background:transparent!important;";
  frame.src = url;
  function ready(event) {
    if (
      event.source !== frame.contentWindow ||
      event.origin !== new URL(url).origin ||
      event.data !== "seminar-live:ready"
    )
      return;
    clearTimeout(timer);
    window.removeEventListener("message", ready);
  }
  const timer = setTimeout(() => {
    window.removeEventListener("message", ready);
    if (!frame.isConnected) return;
    frame.remove();
    alert(
      "投影に接続できませんでした。セミナーの設定と、このサイトの埋め込み制限を確認してください。",
    );
  }, 15000);
  window.addEventListener("message", ready);
  document.body.append(frame);
}
export function bookmark(url) {
  return (
    "javascript:" +
    encodeURIComponent(
      "void (" + toggleProjection.toString() + ")(" + JSON.stringify(url) + ")",
    )
  );
}
