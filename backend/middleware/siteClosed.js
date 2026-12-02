import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Zatvaranje stranice za sve posjetitelje (admin: Održavanje i status → "Zatvori stranicu").
// Admin host i admin API ostaju dostupni da se stranica može opet otvoriti.

const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');
const maintenancePage = join(publicDir, 'maintenance.html');
const maintenanceAssets = new Set(['/maintenance.css', '/maintenance.js']);
// Health check mora ostati dostupan (render.yaml), a status stranica služi i otvorenim tabovima za provjeru
const openPaths = new Set(['/api/health', '/api/system/status', '/api/transit-status']);
const apiPath = /^\/(?:hzpp-)?api(?:\/|$)/i;
const adminApiPath = /^\/api\/admin(?:\/|$)/i;

export function createSiteClosedGate({ readSettings, adminHost = '' }) {
  const admin = adminHost.trim().toLowerCase();

  return async function siteClosedGate(req, res, next) {
    try {
      if (admin && req.get('host')?.toLowerCase() === admin) return next();
      const { siteClosed } = await readSettings();
      if (!siteClosed) return next();

      const path = req.path;
      const lower = path.toLowerCase();
      if (openPaths.has(lower) || adminApiPath.test(path)) return next();

      res.set('Cache-Control', 'no-store');
      if (maintenanceAssets.has(lower)) return res.sendFile(join(publicDir, lower.slice(1)));

      res.set('Retry-After', '300');
      if (apiPath.test(path)) {
        return res.status(503).json({ error: 'Stranica je privremeno zatvorena zbog radova.', siteClosed: true });
      }
      if ((req.method === 'GET' || req.method === 'HEAD') && req.accepts('html')) {
        return res.status(503).sendFile(maintenancePage);
      }
      return res.status(503).type('text/plain').send('Radovi u tijeku');
    } catch (error) {
      next(error);
    }
  };
}
