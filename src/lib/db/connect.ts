import mongoose from 'mongoose';
import { env } from '@/lib/env';
import { logger } from '@/lib/logger';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

// Cached on `global` so Next.js dev-mode hot reloads and serverless
// function reuse don't open a new connection pool per invocation.
declare global {
  // eslint-disable-next-line no-var
  var __pisignMongooseCache: MongooseCache | undefined;
}

const cache: MongooseCache = global.__pisignMongooseCache ?? { conn: null, promise: null };
global.__pisignMongooseCache = cache;

export async function connectToDatabase(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(env.MONGODB_URI, {
        bufferCommands: false,
      })
      .then((m) => {
        logger.info({ msg: 'mongodb.connected' });
        return m;
      });
  }

  try {
    cache.conn = await cache.promise;
  } catch (err) {
    cache.promise = null;
    throw err;
  }

  return cache.conn;
}
