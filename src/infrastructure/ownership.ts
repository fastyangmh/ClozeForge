import type { Claim } from "../features/practice/persistence";
import { liveQuery } from "dexie";
import { newId } from "./random";
import type { Database } from "./database";

const discardedToken = "discarded";
export type Writer = { id: string; token: string; documentId: string };
export class OwnershipConflict extends Error {
  constructor() {
    super("Another tab owns this Practice Session");
  }
}

export class SessionWriters {
  constructor(
    private readonly db: Database,
    readonly token: string,
  ) {}
  // The database enforces exclusivity. The browser lock only tells readers
  // when a tab has gone away, even if the owner crashed without pagehide.
  private channel?: BroadcastChannel;
  private lockName(token: string) {
    return this.db.name + "/tab/" + token;
  }
  connect(flush: (id: string) => Promise<boolean>) {
    const life = new AbortController();
    const locks = window.navigator.locks;
    if (locks)
      void locks
        .request(
          this.lockName(this.token),
          { signal: life.signal },
          () =>
            new Promise<void>((resolve) => {
              if (life.signal.aborted) resolve();
              else
                life.signal.addEventListener("abort", () => resolve(), {
                  once: true,
                });
            }),
        )
        .catch(() => {
          /* Explicit takeover still works when locks are unavailable. */
        });
    const channel =
      window.BroadcastChannel &&
      new window.BroadcastChannel(this.db.name + "/handoff");
    this.channel = channel;
    if (channel)
      channel.onmessage = async ({ data }) => {
        if (
          typeof data?.session !== "string" ||
          typeof data?.request !== "string"
        )
          return;
        if (!(await flush(data.session))) return;
        if (!life.signal.aborted) channel.postMessage({ ready: data.request });
      };
    return () => {
      life.abort();
      channel?.close();
      delete this.channel;
    };
  }
  async requestFlush(id: string) {
    const channel = this.channel;
    if (!channel) return;
    const request = newId();
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timeout);
        channel.removeEventListener("message", receive);
        resolve();
      };
      const receive = ({ data }: MessageEvent) => {
        if (data?.ready === request) done();
      };
      const timeout = setTimeout(done, 650);
      channel.addEventListener("message", receive);
      channel.postMessage({ session: id, request });
    });
  }
  watch(id: string, changed: (expired?: string) => void, error: () => void) {
    let waiting: AbortController | undefined;
    let previous: string | undefined;
    const listener = liveQuery(() => this.db.writers.get({ id })).subscribe({
      next: (row) => {
        const owner = row?.token;
        if (owner === previous) return;
        previous = owner;
        waiting?.abort();
        if (owner === this.token) return;
        changed();
        const locks = window.navigator.locks;
        if (!owner || owner === discardedToken || !locks) return;
        waiting = new AbortController();
        const { signal } = waiting;
        void locks
          .request(this.lockName(owner), { signal }, () => {
            if (!signal.aborted) changed(owner);
          })
          .catch(() => {
            /* Superseded or unsupported. */
          });
      },
      error,
    });
    return () => {
      listener.unsubscribe();
      waiting?.abort();
    };
  }
  async claim(id: string, documentId: string, claim: Claim = { kind: "open" }) {
    const { writers } = this.db;
    const owner = await writers.get({ id });
    if (owner?.token === this.token) return true;
    if (
      owner &&
      (claim.kind === "open" ||
        (claim.kind === "recover" && claim.owner !== owner.token))
    )
      return false;
    if (owner) await writers.delete([id, owner.token]);
    await writers.add({ id, documentId, token: this.token });
    return true;
  }
  async restart(id: string, documentId: string) {
    await this.db.writers.delete([id, discardedToken]);
    await this.require(id, documentId);
  }
  async require(id: string, documentId: string) {
    if (!(await this.claim(id, documentId))) throw new OwnershipConflict();
  }
  // Deleting just our key, then inserting under the unique session index,
  // checks ownership without waiting for a read callback during pagehide.
  guard(tx: IDBTransaction, id: string, documentId: string) {
    const writers = tx.objectStore(this.db.writers.name);
    writers.delete([id, this.token]);
    writers.add({ id, documentId, token: this.token });
  }
  async finish(id: string, documentId: string, discarded = false) {
    await this.require(id, documentId);
    await this.db.writers.delete([id, this.token]);
    // A discard has no Settlement. Fence out late writes from the old round.
    if (discarded)
      await this.db.writers.add({ id, documentId, token: discardedToken });
  }
}
