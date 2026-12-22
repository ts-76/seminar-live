import QRCode from "qrcode";
import { useEffect, useRef } from "preact/hooks";

export function QrCode({ text }: { text: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    void QRCode.toCanvas(canvas.current, text, { width: 176, margin: 3 });
  }, [text]);
  return <canvas ref={canvas} />;
}
