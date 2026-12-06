// The solver's thread. It runs the simulation (host.ts) off the page's main
// thread, so a slow step delays the cloth, never the page or its input. Large
// arrays go back to the page as transfers, not copies.

import { SimHost } from "./host";
import type { FromWorker, ToWorker } from "./protocol";

const host = new SimHost();
const scope = self as unknown as { postMessage: (m: FromWorker, transfer: Transferable[]) => void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null };

scope.onmessage = (event) => {
  try {
    for (const reply of host.handle(event.data)) {
      const buffers = new Set<ArrayBufferLike>();
      if (reply.t === "state") [reply.prev, reply.curr, reply.balls, reply.ballsPrev].forEach((a) => buffers.add(a.buffer));
      if (reply.t === "topology") [reply.indices, reply.uv, reply.edges, reply.rest, reply.kinds].forEach((a) => buffers.add(a.buffer));
      scope.postMessage(reply, [...buffers] as Transferable[]);
    }
  } catch (error) {
    scope.postMessage({ t: "error", message: error instanceof Error ? error.message : String(error) }, []);
  }
};
