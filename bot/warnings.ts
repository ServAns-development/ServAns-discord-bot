import { promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { getMongoDb, mongoEnabled } from "../shared/mongo";

export type WarningRecord = {
  id: string;
  guildId: string;
  userId: string;
  username: string;
  moderatorId: string;
  moderatorName: string;
  reason: string;
  createdAt: number;
};

const WARNING_COLLECTION = "warnings";

function warningFile(): string {
  return path.resolve(
    process.cwd(),
    process.env.DATA_DIR?.trim() || "data",
    "warnings.json",
  );
}

async function readFileWarnings(): Promise<WarningRecord[]> {
  try {
    const raw = await fs.readFile(warningFile(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as WarningRecord[]) : [];
  } catch {
    return [];
  }
}

async function writeFileWarnings(records: WarningRecord[]): Promise<void> {
  const file = warningFile();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(records, null, 2), "utf8");
}

export type NewWarning = Omit<WarningRecord, "id" | "createdAt">;

/** Adds a warning and returns the new record. */
export async function addWarning(input: NewWarning): Promise<WarningRecord> {
  const record: WarningRecord = {
    ...input,
    reason: input.reason.slice(0, 500),
    id: randomUUID(),
    createdAt: Date.now(),
  };
  if (mongoEnabled()) {
    const collection = (await getMongoDb()).collection<WarningRecord>(WARNING_COLLECTION);
    await collection.insertOne(record);
    return record;
  }
  const records = await readFileWarnings();
  records.push(record);
  await writeFileWarnings(records);
  return record;
}

/** Newest warnings first. */
export async function listWarnings(guildId: string, userId: string): Promise<WarningRecord[]> {
  if (mongoEnabled()) {
    const collection = (await getMongoDb()).collection<WarningRecord>(WARNING_COLLECTION);
    return await collection.find({ guildId, userId }).sort({ createdAt: -1 }).toArray();
  }
  const records = await readFileWarnings();
  return records
    .filter((record) => record.guildId === guildId && record.userId === userId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Removes every warning for one member and returns how many were removed. */
export async function clearWarnings(guildId: string, userId: string): Promise<number> {
  if (mongoEnabled()) {
    const collection = (await getMongoDb()).collection<WarningRecord>(WARNING_COLLECTION);
    const result = await collection.deleteMany({ guildId, userId });
    return result.deletedCount ?? 0;
  }
  const records = await readFileWarnings();
  const kept = records.filter(
    (record) => record.guildId !== guildId || record.userId !== userId,
  );
  await writeFileWarnings(kept);
  return records.length - kept.length;
}
