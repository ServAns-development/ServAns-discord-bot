import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { AuditEntry, TicketMessage, TicketRecord, TicketStatus } from "./types";
import { getMongoDb } from "./mongo";

export type TicketFilter = {
  status?: TicketStatus;
  hasTranscript?: boolean;
  /** Discord user id of the member who opened the ticket. */
  openedBy?: string;
  /** Discord user id of the staff member currently claiming the ticket. */
  claimedBy?: string;
  /** Premade tag id attached to the ticket. */
  tag?: string;
  /** Free-text match against the ticket id/number, users, claimer and category. */
  query?: string;
};

export type TicketPageOptions = TicketFilter & {
  limit: number;
  offset: number;
};

export type AuditFilter = {
  actorId?: string;
  action?: string;
  /** Free-text match against the actor, summary and target label. */
  query?: string;
};

export type AuditPageOptions = AuditFilter & {
  limit: number;
  offset: number;
};

export type TicketReadState = {
  ticketId: string;
  userId: string;
  lastReadAt: number;
};

export type TicketStore = {
  readonly kind: "file" | "mongo";
  init(): Promise<void>;
  nextNumber(guildId: string): Promise<number>;
  insertTicket(ticket: TicketRecord): Promise<void>;
  updateTicket(id: string, patch: Partial<TicketRecord>): Promise<TicketRecord | null>;
  getTicket(id: string): Promise<TicketRecord | null>;
  listTickets(): Promise<TicketRecord[]>;
  countTickets(filter?: TicketFilter): Promise<number>;
  listTicketsPage(options: TicketPageOptions): Promise<TicketRecord[]>;
  findOpenForUser(guildId: string, userId: string): Promise<TicketRecord[]>;
  addMessage(message: TicketMessage): Promise<void>;
  listMessages(ticketId: string): Promise<TicketMessage[]>;
  markTicketRead(ticketId: string, userId: string, lastReadAt?: number): Promise<void>;
  listReadAt(userId: string, ticketIds: string[]): Promise<Record<string, number>>;
  countUnreadTickets(userId: string): Promise<number>;
  setTranscript(id: string, html: string): Promise<void>;
  getTranscript(id: string): Promise<string | null>;
  insertAudit(entry: AuditEntry): Promise<void>;
  listAudit(options: AuditPageOptions): Promise<AuditEntry[]>;
  countAudit(filter?: AuditFilter): Promise<number>;
};

/**
 * A ticket is unread when it has activity newer than the viewer's last visit.
 * Tickets the viewer has never opened fall back to the creation time, so old
 * tickets without any new activity stay quiet.
 */
export function isTicketUnread(
  ticket: TicketRecord,
  lastReadAt: number | undefined,
  viewerId: string,
): boolean {
  if (ticket.status !== "open") return false;
  const activityAt = ticket.lastMessageAt ?? ticket.createdAt;
  const readAt = lastReadAt ?? ticket.createdAt;
  return activityAt > readAt && ticket.lastMessageAuthorId !== viewerId;
}

export function newTicketId(): string {
  return randomUUID();
}

function matchesFilter(ticket: TicketRecord, filter: TicketFilter): boolean {
  if (filter.status && ticket.status !== filter.status) return false;
  if (filter.hasTranscript && !ticket.hasTranscript) return false;
  if (filter.openedBy && ticket.userId !== filter.openedBy) return false;
  if (filter.claimedBy && ticket.claimedBy !== filter.claimedBy) return false;
  if (filter.tag && !(ticket.tags ?? []).includes(filter.tag)) return false;
  if (filter.query) {
    const needle = filter.query.toLowerCase();
    const haystack = [
      ticket.id,
      String(ticket.number),
      String(ticket.number).padStart(4, "0"),
      `#${String(ticket.number).padStart(4, "0")}`,
      ticket.username,
      ticket.userId,
      ticket.claimedBy ?? "",
      ticket.claimedByName ?? "",
      ticket.categoryLabel,
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function matchesAuditFilter(entry: AuditEntry, filter: AuditFilter): boolean {
  if (filter.actorId && entry.actorId !== filter.actorId) return false;
  if (filter.action && entry.action !== filter.action) return false;
  if (filter.query) {
    const needle = filter.query.toLowerCase();
    const haystack = [
      entry.actorName,
      entry.summary,
      entry.targetLabel ?? "",
      entry.targetId ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dataDir(): string {
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR?.trim() || "data");
}

type FileData = {
  tickets: TicketRecord[];
  counters: Record<string, number>;
  messages: TicketMessage[];
  reads: TicketReadState[];
  audit: AuditEntry[];
};

class FileStore implements TicketStore {
  readonly kind = "file" as const;
  private readonly dir = dataDir();
  private readonly file = path.join(this.dir, "tickets.json");
  private readonly lockFile = path.join(this.dir, ".tickets.lock");

  async init(): Promise<void> {
    await fs.mkdir(path.join(this.dir, "transcripts"), { recursive: true });
  }

  private async readData(): Promise<FileData> {
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<FileData>;
      return {
        tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
        counters: parsed.counters && typeof parsed.counters === "object" ? parsed.counters : {},
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        reads: Array.isArray(parsed.reads) ? parsed.reads : [],
        audit: Array.isArray(parsed.audit) ? parsed.audit : [],
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return { tickets: [], counters: {}, messages: [], reads: [], audit: [] };
      }
      console.error("[store] Could not read tickets.json:", error);
      return { tickets: [], counters: {}, messages: [], reads: [], audit: [] };
    }
  }

  private async writeData(data: FileData): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
    const temporary = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`, "utf8");
    await fs.rename(temporary, this.file);
  }

  /**
   * The web dashboard and the bot are separate processes. A tiny lock file
   * keeps their reads-modify-writes from clobbering each other when the local
   * JSON store is used.
   */
  private async withLock<T>(work: () => Promise<T>): Promise<T> {
    await this.init();
    const started = Date.now();
    let handle: Awaited<ReturnType<typeof fs.open>> | null = null;
    while (!handle) {
      try {
        handle = await fs.open(this.lockFile, "wx");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
          throw error;
        }
        try {
          const stat = await fs.stat(this.lockFile);
          if (Date.now() - stat.mtimeMs > 30_000) {
            await fs.unlink(this.lockFile).catch(() => undefined);
            continue;
          }
        } catch {
          continue;
        }
        if (Date.now() - started > 8_000) {
          throw new Error("Timed out waiting for the local ticket store lock");
        }
        await new Promise((resolve) => setTimeout(resolve, 25 + Math.random() * 25));
      }
    }
    try {
      return await work();
    } finally {
      await handle.close().catch(() => undefined);
      await fs.unlink(this.lockFile).catch(() => undefined);
    }
  }

  async nextNumber(guildId: string): Promise<number> {
    return this.withLock(async () => {
      const data = await this.readData();
      const next = (data.counters[guildId] ?? 0) + 1;
      data.counters[guildId] = next;
      await this.writeData(data);
      return next;
    });
  }

  async insertTicket(ticket: TicketRecord): Promise<void> {
    await this.withLock(async () => {
      const data = await this.readData();
      data.tickets = data.tickets.filter((entry) => entry.id !== ticket.id);
      data.tickets.unshift({ ...ticket });
      await this.writeData(data);
    });
  }

  async updateTicket(id: string, patch: Partial<TicketRecord>): Promise<TicketRecord | null> {
    return this.withLock(async () => {
      const data = await this.readData();
      const index = data.tickets.findIndex((ticket) => ticket.id === id);
      if (index === -1) {
        return null;
      }
      data.tickets[index] = { ...data.tickets[index], ...patch, id };
      await this.writeData(data);
      return structuredClone(data.tickets[index]);
    });
  }

  async getTicket(id: string): Promise<TicketRecord | null> {
    const data = await this.readData();
    const found = data.tickets.find((ticket) => ticket.id === id);
    return found ? structuredClone(found) : null;
  }

  async listTickets(): Promise<TicketRecord[]> {
    const data = await this.readData();
    return data.tickets
      .slice()
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((ticket) => structuredClone(ticket));
  }

  async countTickets(filter: TicketFilter = {}): Promise<number> {
    const data = await this.readData();
    return data.tickets.filter((ticket) => matchesFilter(ticket, filter)).length;
  }

  async listTicketsPage({ limit, offset, ...filter }: TicketPageOptions): Promise<TicketRecord[]> {
    const data = await this.readData();
    return data.tickets
      .filter((ticket) => matchesFilter(ticket, filter))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(offset, offset + limit)
      .map((ticket) => structuredClone(ticket));
  }

  async findOpenForUser(guildId: string, userId: string): Promise<TicketRecord[]> {
    const data = await this.readData();
    return data.tickets
      .filter(
        (ticket) =>
          ticket.status === "open" && ticket.guildId === guildId && ticket.userId === userId,
      )
      .map((ticket) => structuredClone(ticket));
  }

  async addMessage(message: TicketMessage): Promise<void> {
    await this.withLock(async () => {
      const data = await this.readData();
      data.messages = data.messages.filter((entry) => entry.id !== message.id);
      data.messages.push({ ...message });
      data.messages.sort((a, b) => a.createdAt - b.createdAt);
      await this.writeData(data);
    });
  }

  async listMessages(ticketId: string): Promise<TicketMessage[]> {
    const data = await this.readData();
    return data.messages
      .filter((message) => message.ticketId === ticketId)
      .sort((a, b) => a.createdAt - b.createdAt)
      .map((message) => structuredClone(message));
  }

  async markTicketRead(
    ticketId: string,
    userId: string,
    lastReadAt = Date.now(),
  ): Promise<void> {
    await this.withLock(async () => {
      const data = await this.readData();
      const existing = data.reads.find(
        (read) => read.ticketId === ticketId && read.userId === userId,
      );
      if (existing) {
        existing.lastReadAt = Math.max(existing.lastReadAt, lastReadAt);
      } else {
        data.reads.push({ ticketId, userId, lastReadAt });
      }
      await this.writeData(data);
    });
  }

  async listReadAt(userId: string, ticketIds: string[]): Promise<Record<string, number>> {
    if (ticketIds.length === 0) return {};
    const data = await this.readData();
    const wanted = new Set(ticketIds);
    const result: Record<string, number> = {};
    for (const read of data.reads) {
      if (read.userId === userId && wanted.has(read.ticketId)) {
        result[read.ticketId] = Math.max(result[read.ticketId] ?? 0, read.lastReadAt);
      }
    }
    return result;
  }

  async countUnreadTickets(userId: string): Promise<number> {
    const tickets = (await this.listTickets()).filter((ticket) => ticket.status === "open");
    const readAt = await this.listReadAt(userId, tickets.map((ticket) => ticket.id));
    return tickets.filter((ticket) => isTicketUnread(ticket, readAt[ticket.id], userId)).length;
  }

  async setTranscript(id: string, html: string): Promise<void> {
    const target = path.join(this.dir, "transcripts", `${id}.html`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, html, "utf8");
    await this.updateTicket(id, { hasTranscript: true });
  }

  async getTranscript(id: string): Promise<string | null> {
    try {
      return await fs.readFile(path.join(this.dir, "transcripts", `${id}.html`), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }
      throw error;
    }
  }

  async insertAudit(entry: AuditEntry): Promise<void> {
    await this.withLock(async () => {
      const data = await this.readData();
      data.audit = data.audit.filter((row) => row.id !== entry.id);
      data.audit.unshift({ ...entry });
      // Keep the local store bounded; the Mongo store is the long-term log.
      data.audit = data.audit.slice(0, 5000);
      await this.writeData(data);
    });
  }

  async listAudit({ limit, offset, ...filter }: AuditPageOptions): Promise<AuditEntry[]> {
    const data = await this.readData();
    return data.audit
      .filter((entry) => matchesAuditFilter(entry, filter))
      .sort((a, b) => b.at - a.at)
      .slice(offset, offset + limit)
      .map((entry) => structuredClone(entry));
  }

  async countAudit(filter: AuditFilter = {}): Promise<number> {
    const data = await this.readData();
    return data.audit.filter((entry) => matchesAuditFilter(entry, filter)).length;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
class MongoStore implements TicketStore {
  readonly kind = "mongo" as const;

  private async db(): Promise<any> {
    return getMongoDb();
  }

  async init(): Promise<void> {
    const db = await this.db();
    await Promise.all([
      db.collection("tickets").createIndex({ id: 1 }, { unique: true }),
      db.collection("tickets").createIndex({ guildId: 1, userId: 1, status: 1 }),
      db.collection("tickets").createIndex({ createdAt: -1 }),
      db.collection("tickets").createIndex({ status: 1, createdAt: -1 }),
      db.collection("tickets").createIndex({ hasTranscript: 1, createdAt: -1 }),
      db.collection("ticket_messages").createIndex({ ticketId: 1, createdAt: 1 }),
      db.collection("ticket_reads").createIndex({ ticketId: 1, userId: 1 }, { unique: true }),
      db.collection("ticket_reads").createIndex({ userId: 1, lastReadAt: 1 }),
      db.collection("audit_log").createIndex({ id: 1 }, { unique: true }),
      db.collection("audit_log").createIndex({ at: -1 }),
      db.collection("audit_log").createIndex({ actorId: 1, at: -1 }),
      db.collection("audit_log").createIndex({ action: 1, at: -1 }),
    ]);
  }

  async nextNumber(guildId: string): Promise<number> {
    const db = await this.db();
    const result = await db.collection("counters").findOneAndUpdate(
      { _id: `ticket:${guildId}` },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    return Number(result?.value ?? 1);
  }

  async insertTicket(ticket: TicketRecord): Promise<void> {
    const db = await this.db();
    await db.collection("tickets").insertOne({ ...ticket });
  }

  async updateTicket(id: string, patch: Partial<TicketRecord>): Promise<TicketRecord | null> {
    const db = await this.db();
    const updated = await db.collection("tickets").findOneAndUpdate(
      { id },
      { $set: { ...patch, id } },
      { returnDocument: "after", projection: { _id: 0 } },
    );
    return (updated as TicketRecord | null) ?? null;
  }

  async getTicket(id: string): Promise<TicketRecord | null> {
    const db = await this.db();
    return (await db.collection("tickets").findOne({ id }, { projection: { _id: 0 } })) as
      | TicketRecord
      | null;
  }

  async listTickets(): Promise<TicketRecord[]> {
    const db = await this.db();
    return (await db
      .collection("tickets")
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray()) as TicketRecord[];
  }

  private filterQuery({
    status,
    hasTranscript,
    openedBy,
    claimedBy,
    tag,
    query,
  }: TicketFilter): Record<string, unknown> {
    const conditions: Record<string, unknown>[] = [];
    if (status) conditions.push({ status });
    if (hasTranscript) conditions.push({ hasTranscript: true });
    if (openedBy) conditions.push({ userId: openedBy });
    if (claimedBy) conditions.push({ claimedBy });
    if (tag) conditions.push({ tags: tag });
    if (query) {
      const match = new RegExp(escapeRegex(query), "i");
      const or: Record<string, unknown>[] = [
        { id: match },
        { username: match },
        { userId: match },
        { claimedBy: match },
        { claimedByName: match },
        { categoryLabel: match },
      ];
      const number = Number.parseInt(query.replace(/^#/, ""), 10);
      if (Number.isFinite(number)) or.push({ number });
      conditions.push({ $or: or });
    }
    return conditions.length > 0 ? { $and: conditions } : {};
  }

  async countTickets(filter: TicketFilter = {}): Promise<number> {
    const db = await this.db();
    return db.collection("tickets").countDocuments(this.filterQuery(filter));
  }

  async listTicketsPage({ limit, offset, ...filter }: TicketPageOptions): Promise<TicketRecord[]> {
    const db = await this.db();
    return (await db
      .collection("tickets")
      .find(this.filterQuery(filter), { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .skip(offset)
      .limit(limit)
      .toArray()) as TicketRecord[];
  }

  async findOpenForUser(guildId: string, userId: string): Promise<TicketRecord[]> {
    const db = await this.db();
    return (await db
      .collection("tickets")
      .find(
        { guildId, userId, status: "open" },
        { projection: { _id: 0 } },
      )
      .toArray()) as TicketRecord[];
  }

  async addMessage(message: TicketMessage): Promise<void> {
    const db = await this.db();
    await db.collection("ticket_messages").replaceOne(
      { _id: message.id },
      { ...message },
      { upsert: true },
    );
  }

  async listMessages(ticketId: string): Promise<TicketMessage[]> {
    const db = await this.db();
    return (await db
      .collection("ticket_messages")
      .find({ ticketId }, { projection: { _id: 0 } })
      .sort({ createdAt: 1 })
      .toArray()) as TicketMessage[];
  }

  async markTicketRead(
    ticketId: string,
    userId: string,
    lastReadAt = Date.now(),
  ): Promise<void> {
    const db = await this.db();
    await db
      .collection("ticket_reads")
      .updateOne(
        { ticketId, userId },
        { $max: { lastReadAt } },
        { upsert: true },
      );
  }

  async listReadAt(userId: string, ticketIds: string[]): Promise<Record<string, number>> {
    if (ticketIds.length === 0) return {};
    const db = await this.db();
    const rows = (await db
      .collection("ticket_reads")
      .find(
        { userId, ticketId: { $in: ticketIds } },
        { projection: { _id: 0, ticketId: 1, lastReadAt: 1 } },
      )
      .toArray()) as { ticketId: string; lastReadAt: number }[];
    const result: Record<string, number> = {};
    for (const row of rows) {
      result[row.ticketId] = Math.max(result[row.ticketId] ?? 0, Number(row.lastReadAt) || 0);
    }
    return result;
  }

  async countUnreadTickets(userId: string): Promise<number> {
    const tickets = (await this.listTickets()).filter((ticket) => ticket.status === "open");
    const readAt = await this.listReadAt(userId, tickets.map((ticket) => ticket.id));
    return tickets.filter((ticket) => isTicketUnread(ticket, readAt[ticket.id], userId)).length;
  }

  async setTranscript(id: string, html: string): Promise<void> {
    const db = await this.db();
    await db.collection("transcripts").replaceOne({ _id: id }, { _id: id, html }, { upsert: true });
    await this.updateTicket(id, { hasTranscript: true });
  }

  async getTranscript(id: string): Promise<string | null> {
    const db = await this.db();
    const row = await db.collection("transcripts").findOne({ _id: id });
    return row && typeof row.html === "string" ? row.html : null;
  }

  private auditQuery({ actorId, action, query }: AuditFilter): Record<string, unknown> {
    const filter: Record<string, unknown> = {};
    if (actorId) filter.actorId = actorId;
    if (action) filter.action = action;
    if (query) {
      const pattern = { $regex: escapeRegex(query), $options: "i" };
      filter.$or = [
        { actorName: pattern },
        { summary: pattern },
        { targetLabel: pattern },
        { targetId: pattern },
      ];
    }
    return filter;
  }

  async insertAudit(entry: AuditEntry): Promise<void> {
    const db = await this.db();
    await db.collection("audit_log").insertOne({ ...entry, _id: entry.id });
  }

  async listAudit({ limit, offset, ...filter }: AuditPageOptions): Promise<AuditEntry[]> {
    const db = await this.db();
    return (await db
      .collection("audit_log")
      .find(this.auditQuery(filter), { projection: { _id: 0 } })
      .sort({ at: -1 })
      .skip(offset)
      .limit(limit)
      .toArray()) as AuditEntry[];
  }

  async countAudit(filter: AuditFilter = {}): Promise<number> {
    const db = await this.db();
    return db.collection("audit_log").countDocuments(this.auditQuery(filter));
  }
}

const globalStore = globalThis as typeof globalThis & {
  __servansTicketStore?: TicketStore;
};

export function getStore(): TicketStore {
  if (!globalStore.__servansTicketStore) {
    globalStore.__servansTicketStore = process.env.MONGODB_URI?.trim()
      ? new MongoStore()
      : new FileStore();
  }
  return globalStore.__servansTicketStore;
}

export function storeKindLabel(): string {
  return process.env.MONGODB_URI?.trim() ? "MongoDB" : "Local JSON";
}
