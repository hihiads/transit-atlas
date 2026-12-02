import { hasStrongAdminPassword, isDev } from '../config/env.js';
import { createHash, timingSafeEqual, randomBytes, randomUUID } from 'crypto';
import express from 'express';
import { body, validationResult } from 'express-validator';
import { getRuntimeSettings, isAuthenticationEnabled, missingAuthenticationEnvironment, saveRuntimeSettings } from '../config/runtimeSettings.js';
import { activateAuthentication, listSignedInAccounts } from '../services/authRuntime.js';
import { adminLimiter, adminTotpLimiter, asyncRoute } from '../middleware/security.js';
import { requireTrustedOrigin } from '../config/origins.js';
import { requireAdminAccess } from '../middleware/adminAccess.js';
import { adminTotp, rareVehiclesTotp } from '../middleware/adminTotp.js';
import { verifyAdminPassword } from '../utils/crypto.js';
import dashboardRoutes, { addRareVehicle } from './dashboard.js';
import { vehiclePhotoUploads } from './vehiclePhotos.js';
import { auditDashboard } from '../services/dashboard.js';
import { busFleetSource, getBusFleetEntry } from '../services/busRegistrations.js';
import { readAnnouncement, publishAnnouncement, unpublishAnnouncement } from '../services/siteAnnouncement.js';

import { connectDatabase } from '../config/database.js';
import { usageSummary } from '../services/activity.js';
import { announcementStatus, queueAnnouncement } from '../services/announcements.js';

const router = express.Router();
const contributorPasswordHash = process.env.ADMIN_RARE_VEHICLES_PASSWORD_HASH?.trim();
const cookieName = 'transit-admin';
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: !isDev, path: '/api/admin', maxAge: 30 * 60 * 1000 };

const adminSessions = new Map();

function sessionKey(req) {
  const token = (req.headers.cookie || '').split(/;\s*/).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? createHash('sha256').update(token).digest('hex') : undefined;
}

function requireAdminSession(req, res, next) {
  const key = sessionKey(req);
  const session = adminSessions.get(key);
  if (!session || session.expiresAt <= Date.now()) {
    adminSessions.delete(key);
    return res.status(401).json({ error: 'Prijavite se u administratorski panel.' });
  }
  req.adminSessionKey = key;
  res.locals.adminRole = session.role;
  next();
}

router.use(requireAdminAccess);
router.use((req, res, next) => {
  if (isDev) return requireTrustedOrigin(req, res, next);
  const origin = req.get('origin');
  if (origin === `https://${process.env.ADMIN_HOST?.trim().toLowerCase()}` ||
      (!origin && ['GET', 'HEAD', 'OPTIONS'].includes(req.method))) return next();
  res.sendStatus(403);
});
router.use(express.json({ limit: '10kb' }), express.urlencoded({ extended: true, limit: '10kb' }));

router.post('/login', adminLimiter,
  body('username').optional().isString().bail().trim().isLength({ max: 64 }),
  body('password').isString().bail().isLength({ min: 1, max: 256 }),
  asyncRoute(async (req, res, next) => {
    const valid = validationResult(req).isEmpty();
    const username = valid ? (req.body.username || 'admin').toLowerCase() : '';
    const contributor = username === 'rijetka-vozila';
    let matches = false;
    if (contributor && contributorPasswordHash && rareVehiclesTotp.configured) {
      try {
        matches = await verifyAdminPassword(req.body.password, contributorPasswordHash);
      } catch {
        return res.status(503).json({ error: 'Administratorska prijava nije konfigurirana.' });
      }
    } else if (username === 'admin') {
      if (!adminTotp.configured || !hasStrongAdminPassword()) {
        return res.status(503).json({ error: 'Administratorska prijava nije konfigurirana.' });
      }
      const supplied = createHash('sha256').update(req.body.password).digest();
      const expected = createHash('sha256').update(process.env.ADMIN_PANEL_PASSWORD).digest();
      matches = timingSafeEqual(supplied, expected);
    }
    if (!matches) {
      console.info(JSON.stringify({ event: 'admin.login', outcome: 'failure' }));
      return res.status(401).json({ error: 'Prijava nije uspjela.' });
    }
    res.locals.adminRole = contributor ? 'rare-vehicles' : 'admin';
    next();
  }), adminTotpLimiter, (req, res) => {
  const role = res.locals.adminRole;
  const totp = role === 'rare-vehicles' ? rareVehiclesTotp : adminTotp;
  if (!totp.consume(req.body.code)) {
    console.info(JSON.stringify({ event: 'admin.login', outcome: 'failure' }));
    return res.status(401).json({ error: 'Kod iz aplikacije za autentifikaciju nije ispravan ili je već iskorišten.' });
  }
  const now = Date.now();
  for (const [key, session] of adminSessions) {
    if (session.expiresAt <= now) adminSessions.delete(key);
  }
  adminSessions.delete(sessionKey(req));
  if (adminSessions.size >= 100) {
    return res.status(503).json({ error: 'Previše aktivnih administratorskih sesija.' });
  }
  const token = randomBytes(32).toString('hex');
  adminSessions.set(createHash('sha256').update(token).digest('hex'), {
    id: randomUUID(),
    role,
    createdAt: now,
    browser: (req.get('user-agent') || '').slice(0, 160),
    expiresAt: now + cookieOptions.maxAge
  });
  console.info(JSON.stringify({ event: 'admin.login', outcome: 'success' }));
  res.cookie(cookieName, token, cookieOptions).json({ message: 'Prijavljeni ste.' });
});

router.use(requireAdminSession);
router.get('/session', (_req, res) => res.json({ role: res.locals.adminRole }));
router.post('/logout', (req, res) => {
  if (adminSessions.delete(sessionKey(req))) {
    console.info(JSON.stringify({ event: 'admin.logout', outcome: 'success' }));
  }
  const { maxAge, ...clearOptions } = cookieOptions;
  res.clearCookie(cookieName, clearOptions).json({ message: 'Odjavljeni ste.' });
});
router.post('/dashboard/rare-vehicles', requireDatabase, addRareVehicle);
router.use('/vehicle-photo-uploads', vehiclePhotoUploads);
// Autofill for the rare-vehicle and photo forms: the bus model from the forum fleet list.
router.get('/vehicle-lookup/:id', asyncRoute(async (req, res) => {
  if (!/^\d{1,8}$/.test(req.params.id)) return res.sendStatus(400);
  const bus = await getBusFleetEntry(req.params.id);
  res.json({ bus: bus && { garageNumber: req.params.id, model: bus.model, depot: bus.depot,
    registrationNumber: bus.registrationNumber, source: busFleetSource } });
}));
router.use((_req, res, next) => {
  if (res.locals.adminRole !== 'admin') return res.sendStatus(403);
  next();
});
router.use('/dashboard', dashboardRoutes);

router.get('/sessions', (req, res) => {
  const now = Date.now();
  res.json([...adminSessions].filter(([, session]) => session.expiresAt > now).map(([key, session]) => ({
    ...session, current: key === req.adminSessionKey
  })));
});

router.delete('/sessions/others', asyncRoute(async (req, res) => {
  for (const [key] of adminSessions) if (key !== req.adminSessionKey) adminSessions.delete(key);
  await auditDashboard('sessions.revoke_others');
  res.sendStatus(204);
}));

router.delete('/sessions/:id', asyncRoute(async (req, res) => {
  const pair = [...adminSessions].find(([, session]) => session.id === req.params.id);
  if (!pair) return res.sendStatus(404);
  adminSessions.delete(pair[0]);
  if (pair[0] === req.adminSessionKey) {
    const { maxAge, ...clearOptions } = cookieOptions;
    res.clearCookie(cookieName, clearOptions);
  }
  await auditDashboard('sessions.revoke');
  res.sendStatus(204);
}));

router.get('/announcement', asyncRoute(async (req, res) => {
  res.json({ announcement: await readAnnouncement() });
}));

router.put('/announcement',
  body('text').isString().bail().trim().isLength({ min: 1, max: 280 }),
  body('level').isString().bail().isIn(['info', 'warning']),
  body('expiresAt').custom(value => value === null || (typeof value === 'string' && Date.parse(value) > Date.now())),
  asyncRoute(async (req, res) => {
    if (!validationResult(req).isEmpty()) return res.status(400).json({ error: 'Unesite poruku i odaberite vrijeme isteka u budućnosti.' });
    if (!process.env.MONGODB_URI) return res.status(503).json({ error: 'Za objavu najava potrebna je MongoDB veza.' });
    const announcement = await publishAnnouncement(req.body);
    await auditDashboard('announcement.publish');
    console.info(JSON.stringify({ event: 'admin.announcement_published' }));
    res.json({ announcement });
  })
);

router.delete('/announcement', asyncRoute(async (req, res) => {
  if (!process.env.MONGODB_URI) return res.status(503).json({ error: 'Za objavu najava potrebna je MongoDB veza.' });
  await unpublishAnnouncement();
  await auditDashboard('announcement.withdraw');
  console.info(JSON.stringify({ event: 'admin.announcement_unpublished' }));
  res.json({ announcement: null });
}));

router.get('/settings', (req, res) => res.json({
  settings: getRuntimeSettings(),
  authenticationActive: isAuthenticationEnabled(),
  missingEnvironment: []
}));

async function requireDatabase(req, res, next) {
  try {
    await connectDatabase();
    next();
  } catch {
    res.status(503).json({ error: 'MongoDB nije dostupan. Provjerite MONGODB_URI i vezu s bazom.' });
  }
}

router.get('/overview', requireDatabase, asyncRoute(async (req, res) => {
  const [signedIn, usage, email] = await Promise.all([listSignedInAccounts(), usageSummary(), announcementStatus()]);
  res.json({ signedIn, ...usage, email });
}));

router.get('/announcements', requireDatabase, asyncRoute(async (req, res) => {
  res.json(await announcementStatus());
}));

router.post('/announcements', requireDatabase,
  body('id').isUUID(4),
  body('subject').isString().bail().trim().isLength({ min: 1, max: 150 }).bail().not().matches(/[\r\n]/),
  body('text').isString().bail().trim().isLength({ min: 1, max: 2000 }),
  body('recipients').custom(value => Number.isSafeInteger(value) && value > 0),
  asyncRoute(async (req, res) => {
    if (!validationResult(req).isEmpty()) return res.status(400).json({ error: 'Provjerite naslov, tekst i broj primatelja.' });
    try {
      const campaign = await queueAnnouncement(req.body);
      console.info(JSON.stringify({ event: 'admin.announcement_requested', id: campaign._id, recipients: campaign.recipients }));
      res.status(202).json({ campaign });
    } catch (error) {
      if (!error.status) throw error;
      res.status(error.status).json({ error: error.message });
    }
  })
);

router.patch('/settings',
  body('loginEnabled').isBoolean({ strict: true }),
  body('registrationEnabled').isBoolean({ strict: true }),
  body('googleEnabled').isBoolean({ strict: true }),
  async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty() || Object.values(req.body).some(value => typeof value !== 'boolean')) return res.status(400).json({ error: 'Postavke nisu valjane.' });
    const next = { loginEnabled: req.body.loginEnabled, registrationEnabled: req.body.registrationEnabled, googleEnabled: req.body.googleEnabled };
    if (next.loginEnabled || next.registrationEnabled) {
      const missing = missingAuthenticationEnvironment();
      if (missing.length) return res.status(409).json({ error: 'Prijava se ne može uključiti dok nedostaju ove postavke.', missingEnvironment: missing });
      try {
        await activateAuthentication();
      } catch (error) {
        console.error('Admin authentication activation failed:', error.name);
        return res.status(503).json({ error: 'Ne mogu povezati bazu podataka.' });
      }
    }
    try {
      const settings = await saveRuntimeSettings(next);
      await auditDashboard('auth.settings');
      console.info(JSON.stringify({ event: 'admin.settings_changed', settings }));
      res.json({ settings, authenticationActive: next.loginEnabled || next.registrationEnabled });
    } catch (error) {
      console.error('Admin settings save failed:', error.name);
      res.status(500).json({ error: 'Postavke nisu spremljene.' });
    }
  }
);

export default router;
