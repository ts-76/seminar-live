type Props = { online: boolean; started: boolean };

export function Status({ online, started }: Props) {
  return (
    <small id="status" class={online ? "online" : ""}>
      {online ? "接続中" : started ? "再接続中…" : "接続中…"}
    </small>
  );
}
