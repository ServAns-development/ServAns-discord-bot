import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getMongoDb, mongoEnabled } from "./mongo";

export const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;

export type StoredUpload = {
  id: string;
  filename: string;
  contentType: string;
  data: Buffer;
};

function uploadsDir(): string {
  const base = path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env.DATA_DIR?.trim() || "data");
  return path.join(base, "uploads");
}

export async function saveUpload(
  filename: string,
  contentType: string,
  data: Buffer,
): Promise<{ id: string; filename: string; contentType: string }> {
  const id = randomUUID();
  const cleanName = filename.replace(/[^\w.\-]+/g, "-").slice(0, 120) || "image";
  if (mongoEnabled()) {
    const db = await getMongoDb();
    await db
      .collection<{
        _id: string;
        filename: string;
        contentType: string;
        data: string;
        createdAt: Date;
      }>("uploads")
      .insertOne({
        _id: id,
        filename: cleanName,
        contentType,
        data: data.toString("base64"),
        createdAt: new Date(),
      });
  } else {
    const dir = uploadsDir();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${id}.bin`), data);
    await fs.writeFile(
      path.join(dir, `${id}.json`),
      JSON.stringify({ filename: cleanName, contentType }),
      "utf8",
    );
  }
  return { id, filename: cleanName, contentType };
}

export async function getUpload(id: string): Promise<StoredUpload | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return null;
  }
  if (mongoEnabled()) {
    const db = await getMongoDb();
    const row = (await db
      .collection<{ _id: string; filename?: string; contentType?: string; data?: string }>("uploads")
      .findOne({ _id: id })) as
      | { filename?: string; contentType?: string; data?: string }
      | null;
    if (!row || typeof row.data !== "string") {
      return null;
    }
    return {
      id,
      filename: row.filename || "image",
      contentType: row.contentType || "application/octet-stream",
      data: Buffer.from(row.data, "base64"),
    };
  }
  try {
    const dir = uploadsDir();
    const [data, meta] = await Promise.all([
      fs.readFile(path.join(dir, `${id}.bin`)),
      fs.readFile(path.join(dir, `${id}.json`), "utf8").catch(() => "{}"),
    ]);
    const parsed = JSON.parse(meta) as { filename?: string; contentType?: string };
    return {
      id,
      filename: parsed.filename || "image",
      contentType: parsed.contentType || "application/octet-stream",
      data,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}
