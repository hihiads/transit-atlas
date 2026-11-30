import User from '../models/User.js';

// Sesija se produljuje aktivnošću (rolling), pa bi ukradeni kolačić vrijedio zauvijek. Ovo je najdulje trajanje od prijave.
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function sessionExpired(session, now = Date.now()) {
  const authenticatedAt = session?.authenticatedAt;
  return Number.isFinite(authenticatedAt) && now - authenticatedAt > SESSION_MAX_AGE_MS;
}

export function matchesSessionVersion(user, session) {
  return Boolean(user && (user.sessionVersion || 0) === (session.sessionVersion || 0));
}

export async function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Niste prijavljeni' });
  }
  // Sesije otvorene prije uvođenja ovog pravila dobivaju početak odbrojavanja pri prvom zahtjevu
  if (!Number.isFinite(req.session.authenticatedAt)) req.session.authenticatedAt = Date.now();
  if (sessionExpired(req.session)) {
    return req.session.destroy(() => res.status(401).json({ error: 'Sesija je istekla. Prijavite se ponovno.' }));
  }
  try {
    const user = await User.findById(req.session.userId).select('sessionVersion');
    if (!matchesSessionVersion(user, req.session)) {
      return res.status(401).json({ error: 'Sesija je istekla. Prijavite se ponovno.' });
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function attachUser(req, res, next) {
  req.user = req.session?.userId ? { id: req.session.userId } : null;
  next();
}
