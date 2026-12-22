export const emojis = ["👏", "👍", "❤️", "😄", "💡", "🙌"] as const;
export const limits = { queue: 20, history: 50 };
export async function roomId(key: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
