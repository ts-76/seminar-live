/** One line of the operator's list, sent by the Worker. */
export type SessionRow = {
  id: string;
  name: string;
  status: "active" | "idle" | "ended" | "stopped";
  connections: number;
  guests: number;
  last: number;
  expires: number;
};
