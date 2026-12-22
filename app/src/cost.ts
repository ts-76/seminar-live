// Cloudflare list prices in USD, read on 2026-12-22 from
// https://developers.cloudflare.com/durable-objects/platform/pricing/ and
// https://developers.cloudflare.com/workers/platform/pricing/
const million = 1_000_000;
export const prices = {
  connections: { free: 100_000, included: 10 * million, perMillion: 0.3 },
  requests: { free: 100_000, included: million, perMillion: 0.15 },
  duration: { free: 13_000, included: 400_000, perMillion: 12.5 },
  rowsRead: {
    free: 5 * million,
    included: 25_000 * million,
    perMillion: 0.001,
  },
  rowsWritten: { free: 100_000, included: 50 * million, perMillion: 1 },
};
export type Meter = keyof typeof prices;
export type Usage = Record<Meter, number>;
export const meters = Object.keys(prices) as Meter[];

export type Seminar = {
  people: number;
  hours: number;
  /** Per person and hour. */
  reactions: number;
  polls: number;
};
/** What one seminar uses, from what this app does for each participant. */
export function usageOf({ people, hours, reactions, polls }: Seminar): Usage {
  const reacted = reactions * hours;
  // The host and the projection connect too.
  const connections = people + 2;
  // Joining, reacting and voting are one message each. 20 bill as one request.
  const messages = people * (1 + reacted + polls);
  return {
    connections,
    requests: connections + messages / 20,
    // 128 MB for the whole seminar, as if it never slept between messages.
    duration: hours * 3600 * 0.128,
    // Connecting, joining and leaving read 8 rows, a reaction 3, a vote 4.
    rowsRead: people * (8 + 3 * reacted + 4 * polls),
    rowsWritten: people * polls * 3,
  };
}
export function times(usage: Usage, count: number) {
  return Object.fromEntries(
    meters.map((meter) => [meter, usage[meter] * count]),
  ) as Usage;
}
/** Monthly charge on top of the paid plan. Overage bills in whole millions. */
export function overage(month: Usage) {
  return meters.reduce((sum, meter) => {
    const { included, perMillion } = prices[meter];
    const over = Math.max(0, month[meter] - included);
    return sum + Math.ceil(over / million) * perMillion;
  }, 0);
}
/** The same usage at list price, ignoring every allowance. */
export function listPrice(usage: Usage) {
  return meters.reduce(
    (sum, meter) => sum + (usage[meter] / million) * prices[meter].perMillion,
    0,
  );
}
/** Allowances of the free plan that one day would exceed. */
export function beyondFree(day: Usage) {
  return meters.filter((meter) => day[meter] > prices[meter].free);
}
