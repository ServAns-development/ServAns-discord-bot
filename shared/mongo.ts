import type { Db, MongoClient } from "mongodb";

export function mongoUri(): string {
  return process.env.MONGODB_URI?.trim() ?? "";
}

export function mongoEnabled(): boolean {
  return mongoUri().length > 0;
}

type MongoState = {
  uri: string;
  clientPromise: Promise<MongoClient> | null;
};

const globalMongo = globalThis as typeof globalThis & {
  __servansMongo?: MongoState;
};

/**
 * Reuses one MongoClient per process (and across Next.js hot reloads). The
 * ticket store, configuration, messages and image uploads all share it.
 */
export async function getMongoDb(): Promise<Db> {
  const uri = mongoUri();
  if (!uri) {
    throw new Error("MONGODB_URI is not set.");
  }
  if (!globalMongo.__servansMongo || globalMongo.__servansMongo.uri !== uri) {
    globalMongo.__servansMongo = { uri, clientPromise: null };
  }
  const state = globalMongo.__servansMongo;
  if (!state.clientPromise) {
    state.clientPromise = (async () => {
      const { MongoClient } = await import("mongodb");
      const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
      await client.connect();
      return client;
    })();
  }
  try {
    const client = await state.clientPromise;
    return client.db(process.env.MONGODB_DB?.trim() || undefined);
  } catch (error) {
    state.clientPromise = null;
    throw error;
  }
}
