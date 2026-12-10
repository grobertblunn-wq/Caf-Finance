# Spill The Beans — RBAC & Permissions Specification

**Auth Engine:** Better Auth + `admin` / `createAccessControl` RBAC plugin  
**Canonical Roles:**
1. **`admin`** (*Owner / Director*) — Unrestricted access across all modules, all 12 Finance tabs, both branches (`all`), full Team & Role management, Access Audit Monitor, and Access Review (Impersonation).
2. **`manager`** (*Café Manager / Shift Supervisor*) — Full branch operations: Interactive WDB workbook, Staff Rota management, Fridge Check logging + weekly verification + cold unit naming, H&S Manual & Sign-Off verification, Finance WDB Analytics tab (plus any additional Finance tabs explicitly granted via `customPermissions`), and subordinate (`staff`) team management strictly within their `branchAccess`.
3. **`staff`** (*Keyholder / Server / Barista*) — Daily shift operations within assigned branch: Home Overview (non-financial KPIs), Fridge & Freezer temperature logging + mandatory HACCP corrective actions, H&S Manual + Quizzes, Staff Induction Sign-Off submission, and Read-Only Weekly Staff Rota Board.

**Branch Scopes (`user.branchAccess`):**
- `'all'` — Can switch freely between `battlefield` and `shawlands` (default for `admin`, optional for multi-site `manager`).
- `'battlefield'` — Strictly locked to Battlefield data; attempting to read or mutate `shawlands` records returns HTTP `403 Forbidden`.
- `'shawlands'` — Strictly locked to Shawlands data; attempting to read or mutate `battlefield` records returns HTTP `403 Forbidden`.

---

## 1. Better Auth Access Control Statement (`src/lib/auth/permissions.ts`)

```ts
import { createAccessControl } from 'better-auth/plugins/access';
import { defaultStatements, adminAc } from 'better-auth/plugins/admin/access';

export const statement = {
  ...defaultStatements,
  fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
  manual: ['read', 'takeQuiz', 'manageContent'],
  signoff: ['read', 'submit', 'verify'],
  rota: ['view', 'manage', 'export'],
  wdb: ['read', 'edit', 'reset', 'export'],
  finance: [
    'pnl',
    'wdbAnalytics',
    'menu',
    'forecast',
    'hypothetical',
    'debt',
    'drivers',
    'payroll',
    'suppliers',
    'ledger',
    'bookkeeping',
    'bookkeepingPost',
    'audit',
    'importBankCsv',
    'export',
  ],
  team: ['read', 'createStaff', 'editStaff', 'manageManagers', 'manageAdmins', 'resetPassword', 'impersonate'],
  auditLog: ['read', 'export'],
} as const;

export const ac = createAccessControl(statement);

export const adminRole = ac.newRole({
  ...adminAc.statements,
  fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
  manual: ['read', 'takeQuiz', 'manageContent'],
  signoff: ['read', 'submit', 'verify'],
  rota: ['view', 'manage', 'export'],
  wdb: ['read', 'edit', 'reset', 'export'],
  finance: [
    'pnl', 'wdbAnalytics', 'menu', 'forecast', 'hypothetical', 'debt',
    'drivers', 'payroll', 'suppliers', 'ledger', 'bookkeeping',
    'bookkeepingPost', 'audit', 'importBankCsv', 'export',
  ],
  team: ['read', 'createStaff', 'editStaff', 'manageManagers', 'manageAdmins', 'resetPassword', 'impersonate'],
  auditLog: ['read', 'export'],
});

export const managerRole = ac.newRole({
  fridge: ['read', 'log', 'verify', 'manageUnits', 'export'],
  manual: ['read', 'takeQuiz'],
  signoff: ['read', 'submit', 'verify'],
  rota: ['view', 'manage', 'export'],
  wdb: ['read', 'edit', 'reset', 'export'],
  finance: ['wdbAnalytics', 'export'], // Additional tabs allowed only if explicitly enabled in user.customPermissions
  team: ['read', 'createStaff', 'editStaff', 'resetPassword'], // Strictly staff-role targets within manager's branchAccess
  auditLog: [],
});

export const staffRole = ac.newRole({
  fridge: ['read', 'log', 'export'],
  manual: ['read', 'takeQuiz'],
  signoff: ['read', 'submit'],
  rota: ['view'],
  wdb: [],
  finance: [],
  team: [],
  auditLog: [],
});
```

---

## 2. Route-Level RBAC & Branch Matrix

| Route | `admin` (`all`) | `manager` (`battlefield` / `shawlands` / `all`) | `staff` (`battlefield` / `shawlands`) | Unauthenticated |
| :--- | :---: | :---: | :---: | :---: |
| `/auth/sign-in`, `/auth/sign-up` | Redirect → `/` | Redirect → `/` | Redirect → `/` | Allow |
| `/` (Home Overview) | Allow (all KPIs + Finance balance) | Allow (branch KPIs + WDB; no Bank Balance unless `finance.pnl`) | Allow (branch Fridge, Handbook, Corrective Actions, Sign-Offs) | Redirect → `/auth/sign-in` |
| `/fridge` & `/fridge/print` | Full (log, verify, units, print) | Full for allowed branch(es) | Log temps + CA + view/print weekly sheet (no verify, no unit rename) | Redirect → `/auth/sign-in` |
| `/manual` & `/manual/[sectionId]` | Read + Quiz | Read + Quiz | Read + Quiz | Redirect → `/auth/sign-in` |
| `/signoff` | Submit + Verify all | Submit + Verify branch | Submit own + View branch register (cannot verify) | Redirect → `/auth/sign-in` |
| `/rota` | Full Edit + Schedule Board + Print/CSV | Full Edit + Board for allowed branch(es) | **Read-Only** Schedule Board for assigned branch (`Edit` mode blocked) | Redirect → `/auth/sign-in` |
| `/wdb` | Full 7-tab WDB for all branches | Full 7-tab WDB for allowed branch(es) | **403 Forbidden** (redirect `/` or error page) | Redirect → `/auth/sign-in` |
| `/finance/wdb` | Full (all stores) | Allow (scoped to allowed branch(es)) | **403 Forbidden** | Redirect → `/auth/sign-in` |
| `/finance/pnl`, `/menu`, `/forecast`, `/hypothetical`, `/debt`, `/drivers`, `/payroll`, `/suppliers`, `/ledger`, `/bookkeeping`, `/audit` | Full (all 12 tabs) | **403 Forbidden** by default (Allowed per-tab ONLY if `admin` grants `customPermissions[tab] = true`) | **403 Forbidden** | Redirect → `/auth/sign-in` |
| `/team` | Full: all roles, Audit Log tab, Matrix, Impersonate | Scoped: manage `staff` within own `branchAccess`; NO Audit Log tab; NO editing `admin` or peer `manager` | **403 Forbidden** | Redirect → `/auth/sign-in` |

---

## 3. Form Actions, API Endpoints & Server Store Method Matrix

| Endpoint / Action / Store Method | Required Permission | Branch Enforcement Rule | Additional Hierarchy / Safety Guard |
| :--- | :--- | :--- | :--- |
| `POST /api/branch` (`setActiveBranch`) | Authenticated | Target `branch` must match `user.branchAccess` unless `branchAccess === 'all'` | Writes `stb_branch` HTTP-only cookie + `audit_logs` (`branch_switch`) |
| `fridgeStore.logReading` (`?/logReading`) | `fridge:log` | `branchId` must be within `user.branchAccess` | Server recomputes `status` (`pass`/`caution`/`critical`); rejects non-`pass` if `actionTaken` is empty; inserts `temp_readings` + `corrective_actions` in one DB transaction |
| `fridgeStore.updateUnits` (`?/updateUnits`) | `fridge:manageUnits` | `branchId` within `user.branchAccess` | `admin` & `manager` only |
| `fridgeStore.verifyWeek` (`?/verifyWeek`) | `fridge:verify` | `branchId` within `user.branchAccess` | `admin` & `manager` only; snaps `weekCommencing` to Monday |
| `manualStore.submitQuiz` (`?/submitQuiz`) | `manual:takeQuiz` | Any authenticated | Grades against server DB `manual_quiz_questions.correctOptionIndex` (never trusts client score) |
| `signoffStore.submit` (`?/submitSignOff`) | `signoff:submit` | `branchId` within `user.branchAccess` | Ties `userId = locals.user.id`; snapshots server-verified passed quiz IDs |
| `signoffStore.verify` (`?/verifySignOff`) | `signoff:verify` | Target signoff's `branchId` within `user.branchAccess` | `admin` & `manager` only; cannot self-verify if `staff` |
| `rotaStore.saveShift` / `addRow` / `removeRow` / `copyPrevWeek` / `resetRota` | `rota:manage` | `branchId` within `user.branchAccess` | `admin` & `manager` only; recalculates parent `wdb_weeks` rota rollup totals in transaction |
| `wdbStore.saveDaily` / `saveCategories` / `saveHourly` / `addExpense` / `addWastage` / `addRefund` / `saveGoods` / `resetWeek` | `wdb:edit` (or `wdb:reset`) | `branchId` within `user.branchAccess` | `admin` & `manager` only; snaps `weekEnding` to Sunday; server recomputes all WDB formulas (`computeWdbTotals`) before persisting rollups |
| `financeStore.updateMenuItem` (`?/updateMenuItem`) | `finance:menu` | Company-wide (`admin` or permitted `manager`) | Validates `price >= 0`, `cost >= 0` |
| `financeStore.saveForecastScenario` | `finance:forecast` / `finance:hypothetical` | Company-wide | Validates numeric levers |
| `financeStore.upsertDebt` / `deleteDebt` | `finance:debt` | Company-wide | `admin` (or explicitly permitted `manager`) |
| `financeStore.postManualJournal` (`?/postManualJe`) | `finance:bookkeepingPost` | Company-wide (`admin` ONLY) | **Strict integer-pence invariant:** `SUM(debitPence) === SUM(creditPence)` and `lines.length >= 2`, else `400 Bad Request` |
| `financeStore.importBankCsv` (`?/importCsv`) | `finance:importBankCsv` | Company-wide (`admin` ONLY) | Validates statement chain continuity & deduplicates by external key |
| `GET /api/export/[resource]` | Resource-specific `*:export` + tab perm | Filters exported rows to `user.branchAccess` | Never exports unauthorized branch or finance data |
| `teamStore.createUser` (`?/createUser`) | `team:createStaff` (or `manageManagers`/`manageAdmins`) | Single-branch `manager` can ONLY create users in their own `branchAccess` | `manager` can ONLY create `role = 'staff'`; cannot grant `customPermissions` they do not hold |
| `teamStore.updateUser` / `toggleActive` / `deleteUser` | `team:editStaff` (or higher) | Target user's `branchAccess` must fall inside actor's `branchAccess` | **Anti-escalation & anti-lockout guards:**<br>1. Cannot edit/deactivate/delete self.<br>2. `manager` cannot edit `admin` or peer `manager`.<br>3. Cannot demote/deactivate/delete the last active `admin`.<br>4. Deactivating immediately revokes all Better Auth `session` rows for target user. |
| `teamStore.listAuditLogs` | `auditLog:read` | `admin` ONLY | `manager` and `staff` receive `403` |

---

## 4. UI Navigation & Restricted Control Rules (Hide vs. Disable)

### 4.1 Primary Sidebar & Mobile Bottom Bar
| Nav Item | Route | Visible to `admin` | Visible to `manager` | Visible to `staff` |
| :--- | :--- | :---: | :---: | :---: |
| Home | `/` | Show | Show | Show |
| Business Dashboard | `/finance` | Show (12 tabs) | Show (only permitted tabs; default `2. Daily Ops & Rota`) | **Hide** |
| Weekly Day Book (WDB) | `/wdb` | Show | Show | **Hide** |
| Staff Rota | `/rota` | Show | Show | Show (opens Read-Only Schedule Board) |
| Fridge Checks | `/fridge` | Show (+ alert badge) | Show (+ alert badge) | Show (+ alert badge) |
| H&S Manual | `/manual` | Show | Show | Show |
| Staff Sign-Off | `/signoff` | Show | Show | Show |
| Team & Access | `/team` | Show (all 3 tabs) | Show (Profiles + Matrix only; Audit Monitor hidden) | **Hide** |

### 4.2 Contextual Restricted Controls
- **Branch Switcher (Sidebar & Mobile Top Bar):** Show interactive `Battlefield | Shawlands` toggle ONLY when `user.branchAccess === 'all'`. Otherwise render locked pill (`{Branch} Branch` + `Lock` icon).
- **Fridge Checks (`/fridge`):**
  - `Unit Names` button & `Weekly Manager Verification` sign-off form: **Hide** for `staff` (show passive `"Awaiting weekly verification from Café Manager or Director"` notice).
  - `Save Reading` button inside Temp Modal: **Disable** when `status !== 'pass'` and `actionTaken.trim() === ''`.
- **Staff Rota (`/rota`):**
  - `Edit Shifts & Hours` mode toggle, `Add Staff Row`, `Copy Prev Week`, `Reset`, `CSV`, and row delete icons: **Hide** for `staff`; display `"View Only"` lock pill in banner and highlight the staff member's own row with a `"You"` badge.
- **Staff Sign-Off (`/signoff`):**
  - `Manager Verify` button on pending sign-offs: **Hide** for `staff` (show `"Pending Manager Check"` amber badge instead).
- **Team & Access (`/team`):**
  - `Access & Activity Monitor` tab, `Backup Profiles`, and `Impersonate / Preview` on non-subordinates: **Hide** for `manager`.
  - On peer/higher-rank profile cards (`admin` / other `manager` viewed by a `manager`): **Hide** Edit/Reset/Deactivate/Delete buttons and show `"Protected — Higher or peer position"` lock label.
  - On the user's own card or the last active `admin` card: **Disable/Hide** Deactivate and Delete actions (`"Current session"` / `"Primary owner"`).
- **Finance Bookkeeping (`/finance/bookkeeping`):**
  - `Post Manual Adjusting Entry` submit button: **Disable** whenever `totalDrPence !== totalCrPence` or `totalDrPence === 0`; **Hide** entire form unless `finance:bookkeepingPost` (`admin`).

---

## 5. Server-Side Enforcement Architecture

1. **`src/hooks.server.ts` (Single Entry Point):**
   - Resolves Better Auth session via `auth.api.getSession({ headers: event.request.headers })`.
   - Rejects sessions where `user.active === false` (clears session & redirects to `/auth/sign-in?reason=inactive`).
   - Resolves `event.locals.activeBranch`: if `user.branchAccess !== 'all'`, **forces** `event.locals.activeBranch = user.branchAccess` regardless of cookie value. If `user.branchAccess === 'all'`, reads `stb_branch` cookie (`'battlefield' | 'shawlands'`, default `'battlefield'`).
   - Protects all non-`/auth/*` and non-`/api/auth/*` routes by redirecting unauthenticated requests to `/auth/sign-in?next=...` (or returning `401` for `/api/*`).
2. **`src/lib/server/auth/guards.ts` (Reusable Guards in `+page.server.ts` & `+server.ts`):**
   - `requireAuth(locals)` → returns typed `AuthContext` (`user`, `session`, `activeBranch`) or throws `redirect(303, '/auth/sign-in')`.
   - `requirePermission(locals, resource, action)` → checks Better Auth role statement (`ac`) + `user.customPermissions` (for granular finance tabs); throws `error(403, 'Forbidden')` on failure.
   - `assertBranchAccess(locals, targetBranch)` → throws `error(403, 'Branch access denied')` if `locals.user.branchAccess !== 'all' && locals.user.branchAccess !== targetBranch`.
   - `assertCanManageUser(actor, target)` → enforces strict hierarchy (`admin > manager > staff`), non-self, branch scope, and last-admin protection.
3. **`src/lib/server/stores/*.ts` (Defense-in-Depth Store Layer):**
   - Every store function accepts `ctx: AuthContext` as its first parameter and enforces `requirePermission` + `assertBranchAccess` inside the store itself (not just in `+page.server.ts`), guaranteeing no route or API endpoint can accidentally bypass RBAC or cross-branch isolation.
   - Every mutating store method writes a structured record to `audit_logs` inside the same database transaction (or immediately after commit) with `actorUserId`, `branch`, `eventType`, `severity`, and `detail`.
