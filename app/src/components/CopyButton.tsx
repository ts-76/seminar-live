import { useState } from "preact/hooks";

type Props = {
  id?: string;
  text: string;
  label: string;
  onBlocked?: () => void;
};

export function CopyButton({ id, text, label, onBlocked }: Props) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onBlocked?.();
    }
  };
  return (
    <button type="button" id={id} onClick={copy}>
      {copied ? "コピーしました" : label}
    </button>
  );
}
