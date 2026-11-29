import User from '../models/User.js';

export function matchesSessionVersion(user, session) {
  return Boolean(user && (user.sessionVersion || 0) === (session.sessionVersion || 0));
}

export async function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({ error: 'Niste prijavljeni' });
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
