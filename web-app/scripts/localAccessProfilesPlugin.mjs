import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HS_DIR = path.resolve(__dirname, '..', '..', '05_Health_and_Safety');
const ACCESS_PROFILES_PATH = path.join(HS_DIR, 'access_profiles.json');
const ACCESS_AUDIT_PATH = path.join(HS_DIR, 'access_audit_log.json');

function defaultPermsForTier(tier) {
  if (tier === 'owner') {
    return {
      fridge_log: true,
      fridge_verify: true,
      hs_read: true,
      hs_manage: true,
      hs_questions: true,
      hs_signoff: true,
      hs_verify_signoff: true,
      wdb_workbook: true,
      wdb: true,
      menu: true,
      pnl: true,
      forecast: true,
      debt: true,
      drivers: true,
      payroll: true,
      suppliers: true,
      ledger: true,
      audit: true,
      access_admin: true,
    };
  }
  if (tier === 'manager') {
    return {
      fridge_log: true,
      fridge_verify: true,
      hs_read: true,
      hs_manage: false,
      hs_questions: false,
      hs_signoff: true,
      hs_verify_signoff: true,
      wdb_workbook: true,
      wdb: true,
      menu: false,
      pnl: false,
      forecast: false,
      debt: false,
      drivers: false,
      payroll: false,
      suppliers: false,
      ledger: false,
      audit: false,
      access_admin: true,
    };
  }
  if (tier === 'supervisor') {
    return {
      fridge_log: true,
      fridge_verify: true,
      hs_read: true,
      hs_manage: false,
      hs_questions: false,
      hs_signoff: true,
      hs_verify_signoff: true,
      wdb_workbook: true,
      wdb: false,
      menu: false,
      pnl: false,
      forecast: false,
      debt: false,
      drivers: false,
      payroll: false,
      suppliers: false,
      ledger: false,
      audit: false,
      access_admin: false,
    };
  }
  return {
    fridge_log: true,
    fridge_verify: false,
    hs_read: true,
    hs_manage: false,
    hs_questions: false,
    hs_signoff: true,
    hs_verify_signoff: false,
    wdb_workbook: false,
    wdb: false,
    menu: false,
    pnl: false,
    forecast: false,
    debt: false,
    drivers: false,
    payroll: false,
    suppliers: false,
    ledger: false,
    audit: false,
    access_admin: false,
  };
}

function atomicWriteJson(targetPath, payload) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmp = `${targetPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmp, targetPath);
}

export function localAccessProfilesPlugin() {
  return {
    name: 'stb-local-access-profiles',
    configureServer(server) {
      server.middlewares.use('/api/access-profiles', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}');
            if (!Array.isArray(parsed.profiles)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid profiles array' }));
              return;
            }
            let existing = {
              version: 1,
              allowSelfRegister: true,
              activeProfileId: 'owner',
              isPreviewMode: false,
              ownerPinIsDefault: false,
              profiles: [],
            };
            const existingById = new Map();
            if (fs.existsSync(ACCESS_PROFILES_PATH)) {
              try {
                const raw = JSON.parse(fs.readFileSync(ACCESS_PROFILES_PATH, 'utf-8'));
                if (raw && typeof raw === 'object') {
                  existing = raw;
                  for (const item of Array.isArray(raw.profiles) ? raw.profiles : []) {
                    if (item && typeof item === 'object' && typeof item.id === 'string') {
                      existingById.set(item.id, item);
                    }
                  }
                }
              } catch {
                // ignore malformed existing file
              }
            }

            const mapped = parsed.profiles.map((p) => {
              const prev = existingById.get(String(p.id || '')) || {};
              const tier = String(p.tier || 'server');
              const isOwner = tier === 'owner';
              const basePerms = defaultPermsForTier(tier);
              const incomingPerms =
                p.permissions && typeof p.permissions === 'object' ? p.permissions : {};
              const mergedPerms = isOwner
                ? defaultPermsForTier('owner')
                : {
                    ...basePerms,
                    ...(prev.perms && typeof prev.perms === 'object' ? prev.perms : {}),
                    ...incomingPerms,
                    hs_manage: Boolean(incomingPerms.fridge_verify ?? incomingPerms.hs_verify_signoff ?? false),
                  };

              return {
                ...prev,
                id: String(p.id || `staff_${Date.now()}`),
                name: String(p.name || 'Team Member'),
                role: String(p.role || (isOwner ? 'Owner' : tier === 'manager' ? 'Café Manager' : tier)),
                tier,
                jobTitle: String(p.jobTitle || p.role || 'Team Member'),
                branch: String(p.branch || (isOwner ? 'All' : 'Battlefield')),
                email: String(p.email || ''),
                phone: String(p.phone || ''),
                pin: String(p.pin || '0000').replace(/\D/g, '').slice(0, 4).padStart(4, '0'),
                isOwner,
                active: p.active !== false,
                pendingReview: false,
                createdAt: String(p.createdAt || prev.createdAt || new Date().toISOString()),
                perms: mergedPerms,
              };
            });

            atomicWriteJson(ACCESS_PROFILES_PATH, {
              ...existing,
              profiles: mapped,
            });

            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: mapped.length }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });

      server.middlewares.use('/api/access-audit', (req, res, next) => {
        if (req.method !== 'POST') return next();
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}');
            if (!Array.isArray(parsed.entries)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid entries array' }));
              return;
            }
            atomicWriteJson(ACCESS_AUDIT_PATH, {
              updatedAt: new Date().toISOString(),
              count: parsed.entries.length,
              entries: parsed.entries,
            });
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, count: parsed.entries.length }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
        });
      });
    },
  };
}
