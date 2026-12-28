import mongoose from 'mongoose';
import { env, isProd } from '#config/env.js';
import { logger, startupLogger } from '#shared/logger/logger.js';

/**
 * Note on `sanitizeFilter`: it wraps every `{ $op: ... }` value in `$eq`, which breaks
 * legitimate operator queries built by repositories. Instead, every request input is
 * validated by a strict Zod schema (primitive types only), so user data can never
 * carry query operators into a filter.
 */
export async function connectMongo() {
  mongoose.set('strictQuery', true);
  mongoose.connection.on('disconnected', () => startupLogger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => startupLogger.info('MongoDB reconnected'));
  await mongoose.connect(env.MONGO_URI, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    autoIndex: env.NODE_ENV !== 'production',
  });
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  supportsTransactions = Boolean(hello['setName']);
  if (!supportsTransactions) {
    // Expected on a local standalone server, so only production gets a visible warning.
    logger[isProd ? 'warn' : 'info']('MongoDB is not a replica set — multi-document transactions are disabled (dev fallback)');
  }
  startupLogger.info(`MongoDB connected (${mongoose.connection.name})`);
  return mongoose.connection;
}

/** Set on connect: transactions need a replica set (docker-compose.db.yml starts one). */
let supportsTransactions = false;

/** Multi-document transaction helper (requires a replica set — see docker-compose.db.yml). */
export async function withMongoTransaction<T>(fn: (session?: mongoose.ClientSession) => Promise<T>): Promise<T> {
  // Standalone dev servers: run the same writes without a session (not atomic, but functional).
  if (!supportsTransactions) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export async function pingMongo(): Promise<boolean> {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}
