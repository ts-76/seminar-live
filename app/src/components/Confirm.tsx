import type { ComponentChildren } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";

type Props = {
  title: string;
  action: string;
  danger?: boolean;
  children: ComponentChildren;
  onClose: (confirmed: boolean) => void;
};

/** Opens when rendered. The parent removes it in onClose. */
export function Confirm({ title, action, danger, children, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => dialog.current!.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="confirm-title"
      onClose={(e) => onClose(e.currentTarget.returnValue === "ok")}
    >
      <form method="dialog">
        <h2 id="confirm-title">{title}</h2>
        {children}
        <div class="actions">
          <button value="cancel">キャンセル</button>
          <button value="ok" class={danger ? "primary danger" : "primary"}>
            {action}
          </button>
        </div>
      </form>
    </dialog>
  );
}
