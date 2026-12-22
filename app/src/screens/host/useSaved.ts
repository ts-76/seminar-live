import { useEffect, useRef, useState } from "preact/hooks";

/** A text field that follows the saved value unless it is being edited. */
export function useField(saved: string) {
  const ref = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(saved);
  useEffect(() => {
    if (ref.current !== document.activeElement) setValue(saved);
  }, [saved]);
  return { ref, value, setValue };
}
/** Reports success only once the server has answered with a new state. */
export function useSaving(answer: unknown) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => {
    setStatus((now) => (now === "saving" ? "saved" : now));
  }, [answer]);
  return [status, setStatus] as const;
}
