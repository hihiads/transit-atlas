import { isDev } from '../config/env.js';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { missingAuthenticationEnvironment } from '../config/runtimeSettings.js';
import { ensurePasswordPepper } from '../utils/crypto.js';
import { isNativeAppOrigin } from '../config/origins.js';
import { matchesSessionVersion } from '../middleware/auth.js';
import User from '../models/User.js';

let sessionMiddleware;
let sessionCollection;
const sessionCollectionName = 'sessions';

export function getAuthenticationSessionMiddleware() {
  if (!sessionMiddleware) return undefined;
  return (req, res, next) => sessionMiddleware(req, res, error => {
    if (error) return next(error);
    if (isNativeAppOrigin(req.get('origin')) && req.session) req.session.cookie.sameSite = 'none';
    next();
  });
}

export async function activateAuthentication() {
  const missing = missingAuthenticationEnvironment();
  if (missing.length) throw new Error(`Nedostaju postavke: ${missing.join(', ')}`);
  if (mongoose.connection.readyState !== 1) await connectDatabase();
  await ensurePasswordPepper();
  if (sessionMiddleware) return;
  const store = MongoStore.create({
    clientPromise: Promise.resolve(mongoose.connection.getClient()),
    collectionName: sessionCollectionName,
    touchAfter: 24 * 3600
  });
  sessionCollection = await store.collectionP;
  sessionMiddleware = session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store,
    cookie: { httpOnly: true, secure: !isDev, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 },
    name: 'sessionId',
    rolling: true
  });
}

export async function deleteUserSessions(userId) {
  if (!sessionCollection) return;
  const id = String(userId);
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Invalid user id');
  await sessionCollection.deleteMany({ session: { $regex: `"userId":"${id}"` } });
}

export async function listSignedInAccounts() {
  const sessionsByUser = new Map();
  const sessions = mongoose.connection.db.collection(sessionCollectionName)
    .find({ expires: { $gt: new Date() } }, { projection: { _id: 0, session: 1 } });

  for await (const { session } of sessions) {
    let data;
    try {
      data = typeof session === 'string' ? JSON.parse(session) : session;
    } catch {
      continue;
    }
    if (typeof data?.userId !== 'string' || !mongoose.isObjectIdOrHexString(data.userId)) continue;
    const versions = sessionsByUser.get(data.userId) || new Map();
    const version = data.sessionVersion || 0;
    versions.set(version, (versions.get(version) || 0) + 1);
    sessionsByUser.set(data.userId, versions);
  }

  const userIds = [...sessionsByUser.keys()];
  const accounts = [];
  for (let start = 0; start < userIds.length; start += 1000) {
    const users = await User.find({ _id: { $in: userIds.slice(start, start + 1000) }, emailVerified: true })
      .select('email sessionVersion').lean();
    for (const user of users) {
      for (const [sessionVersion, count] of sessionsByUser.get(String(user._id))) {
        if (matchesSessionVersion(user, { sessionVersion })) accounts.push({ email: user.email, sessions: count });
      }
    }
  }
  return accounts.sort((a, b) => a.email.localeCompare(b.email));
}
