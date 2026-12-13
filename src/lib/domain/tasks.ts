import { DAY_KEYS, type DayKey } from './types';

export type InspectionMode = 'adaptive' | 'always' | 'none';
export type InspectionVerdict = 'clean' | 'notes_minor' | 'rework_required';
export type WorkflowStatus = 'submitted' | 'awaiting_inspection' | 'rework_required' | 'completed';
export type SkillGrade = 0 | 1 | 2 | 3;
export type AssignmentTargetType = 'shift_pattern' | 'role' | 'shift_role' | 'individual';
export type InspectionReason =
	| 'none'
	| 'mandatory_task'
	| 'trainee_100pct'
	| 'refresher_audit'
	| 'periodic_audit'
	| 'skip_lot_exempt';

export interface InspectionPointDef {
	id: string;
	label: string;
	required: boolean;
}

export type TutorialStepIcon =
	| 'checklist'
	| 'shield'
	| 'sparkles'
	| 'clock'
	| 'thermometer'
	| 'award';

export interface TutorialStepDef {
	title: string;
	body: string;
	tip?: string;
	icon?: TutorialStepIcon;
}

export interface SkillGradeMeta {
	grade: SkillGrade;
	label: string;
	shortLabel: string;
	cadence: number;
	cadenceLabel: string;
	cleanToPromote: number | null;
	canInspectOthers: boolean;
	description: string;
}

export const SKILL_GRADES: Record<SkillGrade, SkillGradeMeta> = {
	0: {
		grade: 0,
		label: 'Learning',
		shortLabel: 'Grade 0 · Learning',
		cadence: 1,
		cadenceLabel: 'Inspected every time',
		cleanToPromote: 3,
		canInspectOthers: false,
		description: 'Checked every time until 3 clean passes.'
	},
	1: {
		grade: 1,
		label: 'Practicing',
		shortLabel: 'Grade 1 · Practicing',
		cadence: 2,
		cadenceLabel: 'Inspected every 2 times',
		cleanToPromote: 3,
		canInspectOthers: false,
		description: 'Checked every 2nd time; 3 clean passes move to Confident.'
	},
	2: {
		grade: 2,
		label: 'Confident',
		shortLabel: 'Grade 2 · Confident',
		cadence: 3,
		cadenceLabel: 'Inspected every 3 times',
		cleanToPromote: 3,
		canInspectOthers: false,
		description: 'Checked every 3rd time; 3 clean passes move to Trusted.'
	},
	3: {
		grade: 3,
		label: 'Trusted',
		shortLabel: 'Grade 3 · Trusted',
		cadence: 5,
		cadenceLabel: 'Inspected every 5 times',
		cleanToPromote: null,
		canInspectOthers: true,
		description: 'Checked every 5th time and can inspect others on this task.'
	}
};

export interface SkillGradeOverride {
	label?: string;
	cadence?: number;
	cleanToPromote?: number | null;
}

export type SkillGradeConfig = Partial<Record<'0' | '1' | '2' | '3', SkillGradeOverride>>;

export function formatCadenceLabel(cadence: number): string {
	return cadence <= 1 ? 'Inspected every time' : `Inspected every ${cadence} times`;
}

export function mergeSkillGrades(
	overrides?: SkillGradeConfig | null
): Record<SkillGrade, SkillGradeMeta> {
	const result = {} as Record<SkillGrade, SkillGradeMeta>;
	for (const g of [0, 1, 2, 3] as const) {
		const base = SKILL_GRADES[g];
		const ov = overrides?.[String(g) as '0' | '1' | '2' | '3'];
		const cadence =
			ov?.cadence !== undefined && Number.isFinite(ov.cadence)
				? Math.max(1, Math.min(30, Math.round(ov.cadence)))
				: base.cadence;
		const cleanToPromote =
			g === 3
				? null
				: ov?.cleanToPromote !== undefined && ov.cleanToPromote !== null && Number.isFinite(ov.cleanToPromote)
					? Math.max(1, Math.min(20, Math.round(ov.cleanToPromote)))
					: base.cleanToPromote;
		const label = ov?.label?.trim() || base.label;

		result[g] = {
			...base,
			label,
			shortLabel: `Grade ${g} · ${label.split(' ')[0]}`,
			cadence,
			cadenceLabel: formatCadenceLabel(cadence),
			cleanToPromote
		};
	}
	return result;
}

export const DEFAULT_TASK_QUICK_NOTES: readonly string[] = [
	'Completed to standard',
	'Extra deep clean done',
	'Low supplies — restock needed',
	'Equipment issue spotted',
	'Handed over to next shift'
];

export const DEFAULT_INSPECTION_PRESETS: readonly string[] = [
	'Spotless — great standard',
	'Seals, corners & edges checked',
	'Needs re-wipe / missed spot',
	'Restock or date labelling incomplete',
	'Corrective action required'
];

const URGENT_ISSUE_PATTERNS = [
	/\bpest\b/i,
	/\bcallout\b/i,
	/\burgent\b/i,
	/\bbroken\b/i,
	/\bhazard\b/i,
	/\bleak\b/i,
	/\babove\b/i,
	/\bout of service\b/i
];

const CAUTION_ISSUE_PATTERNS = [
	/\bdamaged\b/i,
	/\bneeds\b/i,
	/\bmissing\b/i,
	/\brepair\b/i,
	/\breplacement\b/i,
	/\bunblocking\b/i,
	/\blow\b/i,
	/\bissue\b/i,
	/\bexpired\b/i,
	/\bflagged\b/i,
	/\bfailed\b/i,
	/\bwarm\b/i
];

const CLEAN_CONFIRM_PATTERNS = [
	/\ball\s+clear\b/i,
	/\bno\s+pest\b/i,
	/\bzero\s+pest\b/i,
	/\bin\s+range\b/i
];

export function classifyQuickNote(text: string): 'note' | 'caution' | 'fail' {
	const clean = text.trim();
	if (!clean) return 'note';
	if (CLEAN_CONFIRM_PATTERNS.some((re) => re.test(clean))) return 'note';
	if (URGENT_ISSUE_PATTERNS.some((re) => re.test(clean))) return 'fail';
	if (CAUTION_ISSUE_PATTERNS.some((re) => re.test(clean))) return 'caution';
	return 'note';
}

export const DEFAULT_TASK_TUTORIAL_STEPS: readonly TutorialStepDef[] = [
	{
		title: 'Read the task & criteria first',
		body: 'Check the shift slot, checklist items, and any inspection points listed on the card before you start.',
		tip: 'Knowing the inspection points up front saves rework later.',
		icon: 'checklist'
	},
	{
		title: 'Complete & tap quick notes',
		body: 'Log your result using the 1-tap buttons and pre-canned notes—no long typing needed during service.',
		tip: 'If anything is out of spec, log a clear corrective action right away.',
		icon: 'sparkles'
	},
	{
		title: 'Build your Skill Grade',
		body: 'Every clean inspection builds your streak. Reach 3 clean inspections to step up a grade and reduce routine checks.',
		tip: 'Grade 3 Proficient staff can also inspect teammates on this task.',
		icon: 'award'
	}
];

export const DEFAULT_INSPECTION_TUTORIAL_STEPS: readonly TutorialStepDef[] = [
	{
		title: 'Walk the physical standard',
		body: 'Check each listed inspection point in person—edges, seals, labels, and cleanliness—not just from memory.',
		tip: 'Tap each point on screen as you verify it.',
		icon: 'shield'
	},
	{
		title: 'Choose the honest verdict',
		body: 'Pick Clean Pass when flawless, Pass with Notes for minor coaching, or Needs Rework if the task must be redone.',
		tip: 'Rework opens the task back up for the team member and protects food safety.',
		icon: 'clock'
	},
	{
		title: 'Coaching drives Lean quality',
		body: 'Clean passes advance the team member’s Skill Grade; self-inspections are allowed on solo shifts but never raise grades.',
		tip: 'Use pre-canned feedback chips for crisp, actionable notes.',
		icon: 'award'
	}
];

export const DEFAULT_SHIFT_PATTERNS: readonly {
	code: string;
	name: string;
	startTime: string;
	endTime: string;
	daysOfWeek: DayKey[];
	sortOrder: number;
}[] = [
	{
		code: 'OPEN',
		name: 'Opening Shift',
		startTime: '07:00',
		endTime: '12:00',
		daysOfWeek: [...DAY_KEYS],
		sortOrder: 10
	},
	{
		code: 'MID',
		name: 'Midday Service',
		startTime: '11:00',
		endTime: '16:00',
		daysOfWeek: [...DAY_KEYS],
		sortOrder: 20
	},
	{
		code: 'CLOSE',
		name: 'Closing Shift',
		startTime: '15:00',
		endTime: '19:00',
		daysOfWeek: [...DAY_KEYS],
		sortOrder: 30
	}
];

export function clampSkillGrade(raw: number | null | undefined): SkillGrade {
	if (raw === 1) return 1;
	if (raw === 2) return 2;
	if (raw === 3) return 3;
	return 0;
}

export function normalizeInspectionMode(raw: string | null | undefined): InspectionMode {
	if (raw === 'always' || raw === 'none') return raw;
	return 'adaptive';
}

export function normalizeInspectionPoints(
	raw: unknown
): InspectionPointDef[] {
	if (!Array.isArray(raw)) return [];
	const out: InspectionPointDef[] = [];
	for (let i = 0; i < raw.length; i++) {
		const item = raw[i];
		if (typeof item === 'string') {
			const label = item.trim();
			if (label) out.push({ id: `pt-${i + 1}`, label, required: true });
		} else if (item && typeof item === 'object') {
			const rec = item as Record<string, unknown>;
			const label = String(rec.label ?? '').trim();
			if (!label) continue;
			const id = String(rec.id ?? `pt-${i + 1}`).trim() || `pt-${i + 1}`;
			out.push({ id, label, required: rec.required !== false });
		}
	}
	return out;
}

export function evaluateInspectionRequirement(input: {
	inspectionMode: InspectionMode;
	skill: {
		grade: number;
		turnsSinceInspection: number;
		lastCompletedAt?: Date | string | null;
	};
	gradeTable?: Record<SkillGrade, SkillGradeMeta>;
	now?: Date;
	refresherDays?: number;
}): { required: boolean; reason: InspectionReason } {
	const mode = normalizeInspectionMode(input.inspectionMode);
	if (mode === 'none') {
		return { required: false, reason: 'none' };
	}
	if (mode === 'always') {
		return { required: true, reason: 'mandatory_task' };
	}

	const table = input.gradeTable ?? SKILL_GRADES;
	const grade = clampSkillGrade(input.skill.grade);
	if (grade === 0 && table[0].cadence <= 1) {
		return { required: true, reason: 'trainee_100pct' };
	}

	const now = input.now ?? new Date();
	const refresherDays = input.refresherDays ?? 60;
	if (input.skill.lastCompletedAt) {
		const lastMs =
			input.skill.lastCompletedAt instanceof Date
				? input.skill.lastCompletedAt.getTime()
				: Date.parse(input.skill.lastCompletedAt);
		if (Number.isFinite(lastMs)) {
			const diffDays = (now.getTime() - lastMs) / 86_400_000;
			if (diffDays > refresherDays) {
				return { required: true, reason: 'refresher_audit' };
			}
		}
	}

	const cadence = table[grade].cadence;
	const nextTurn = Math.max(0, input.skill.turnsSinceInspection) + 1;
	if (nextTurn >= cadence) {
		return { required: true, reason: 'periodic_audit' };
	}
	return { required: false, reason: 'skip_lot_exempt' };
}

export function applyInspectionOutcomeToSkill(input: {
	currentGrade: number;
	currentConsecutiveClean: number;
	verdict: InspectionVerdict;
	isSelfInspection: boolean;
	gradeTable?: Record<SkillGrade, SkillGradeMeta>;
}): {
	nextGrade: SkillGrade;
	nextConsecutiveClean: number;
	nextTurnsSinceInspection: number;
	promoted: boolean;
	demoted: boolean;
} {
	const table = input.gradeTable ?? SKILL_GRADES;
	const grade = clampSkillGrade(input.currentGrade);
	const streak = Math.max(0, input.currentConsecutiveClean);

	if (input.verdict === 'rework_required') {
		const nextGrade = clampSkillGrade(Math.max(0, grade - 1));
		return {
			nextGrade,
			nextConsecutiveClean: 0,
			nextTurnsSinceInspection: 0,
			promoted: false,
			demoted: nextGrade < grade
		};
	}

	if (input.verdict === 'notes_minor') {
		return {
			nextGrade: grade,
			nextConsecutiveClean: 0,
			nextTurnsSinceInspection: 0,
			promoted: false,
			demoted: false
		};
	}

	// Clean pass
	if (input.isSelfInspection) {
		return {
			nextGrade: grade,
			nextConsecutiveClean: streak,
			nextTurnsSinceInspection: 0,
			promoted: false,
			demoted: false
		};
	}

	const cleanToPromote = table[grade].cleanToPromote;
	const incremented = streak + 1;
	if (cleanToPromote !== null && incremented >= cleanToPromote && grade < 3) {
		const nextGrade = clampSkillGrade(grade + 1);
		return {
			nextGrade,
			nextConsecutiveClean: 0,
			nextTurnsSinceInspection: 0,
			promoted: true,
			demoted: false
		};
	}

	return {
		nextGrade: grade,
		nextConsecutiveClean: cleanToPromote === null ? incremented : incremented,
		nextTurnsSinceInspection: 0,
		promoted: false,
		demoted: false
	};
}

export function canUserInspectTemplate(input: {
	hasInspectPermission: boolean;
	skillGradeForTemplate?: number | null;
}): boolean {
	if (input.hasInspectPermission) return true;
	return clampSkillGrade(input.skillGradeForTemplate) >= 3;
}

export function shouldShowTutorial(input: {
	mode: 'task' | 'inspection';
	lastCompletedAt?: Date | string | null;
	lastInspectedAt?: Date | string | null;
	lastTutorialSeenAt?: Date | string | null;
	lastInspectionTutorialSeenAt?: Date | string | null;
	now?: Date;
	staleDays?: number;
}): boolean {
	const nowMs = (input.now ?? new Date()).getTime();
	const staleMs = (input.staleDays ?? 30) * 86_400_000;

	const toMs = (val: Date | string | null | undefined): number | null => {
		if (!val) return null;
		const ms = val instanceof Date ? val.getTime() : Date.parse(val);
		return Number.isFinite(ms) ? ms : null;
	};

	const lastActionMs =
		input.mode === 'inspection' ? toMs(input.lastInspectedAt) : toMs(input.lastCompletedAt);
	const lastSeenMs =
		input.mode === 'inspection'
			? toMs(input.lastInspectionTutorialSeenAt)
			: toMs(input.lastTutorialSeenAt);

	// If user already viewed/dismissed this tutorial recently, keep it quiet
	if (lastSeenMs !== null && nowMs - lastSeenMs <= staleMs) {
		return false;
	}

	// Never done it before -> show tutorial
	if (lastActionMs === null) {
		return true;
	}

	// Haven't done it in > staleDays -> show refresher tutorial
	return nowMs - lastActionMs > staleMs;
}

export function getDayKeyFromISODate(isoDate: string): DayKey {
	const [y, m, d] = isoDate.split('-').map((n) => Number(n));
	if (!y || !m || !d) return 'Mon';
	const dt = new Date(Date.UTC(y, m - 1, d));
	// JS getUTCDay: 0=Sun, 1=Mon, ... 6=Sat -> map to DAY_KEYS Mon..Sun
	const idx = (dt.getUTCDay() + 6) % 7;
	return DAY_KEYS[idx] ?? 'Mon';
}

export interface AssignmentResolutionShiftPattern {
	id: string;
	code: string;
	name: string;
	startTime: string;
	endTime: string;
	daysOfWeek: DayKey[];
	active: boolean;
}

export interface AssignmentResolutionItem {
	id: string;
	templateId: string;
	targetType: AssignmentTargetType;
	shiftPatternId: string | null;
	roleLabel: string;
	assignedUserId: string | null;
	daysOfWeek: DayKey[];
	active: boolean;
}

export interface AssignmentResolutionRotaEntry {
	staffUserId: string | null;
	staffName: string;
	roleLabel: string;
	shifts: Record<DayKey, string>;
}

export interface ResolvedTaskObligation {
	assignmentId: string;
	templateId: string;
	targetType: AssignmentTargetType;
	precedenceRank: number;
	shiftPatternId: string | null;
	shiftPatternCode: string | null;
	shiftPatternName: string | null;
	roleLabel: string;
	assignedUserId: string | null;
	assignedStaffName: string | null;
	isOrphaned: boolean;
	orphanReason: string | null;
	matchedShiftStaffNames: string[];
}

const TARGET_PRECEDENCE: Record<AssignmentTargetType, number> = {
	individual: 4,
	shift_role: 3,
	shift_pattern: 2,
	role: 1
};

function isAbsentShiftText(raw: string): boolean {
	const v = raw.trim().toLowerCase();
	return !v || v === 'off' || v === 'hol' || v === 'holiday' || v === 'sick' || v === '-';
}

function matchesShiftPatternOnRota(
	rawShift: string,
	pattern: AssignmentResolutionShiftPattern | undefined
): boolean {
	if (isAbsentShiftText(rawShift)) return false;
	if (!pattern) return true;
	const clean = rawShift.trim().toUpperCase();
	const code = pattern.code.trim().toUpperCase();
	if (clean.includes(code)) return true;

	// Fallback: match start hour HH:MM if rota uses "07:00-15:00" format
	const m = clean.match(/^(\d{1,2})[:.]?(\d{2})?/);
	if (!m) return false;
	const rotaStartMins = Number(m[1]) * 60 + Number(m[2] ?? '0');
	const [psH, psM] = pattern.startTime.split(':').map(Number);
	const [peH, peM] = pattern.endTime.split(':').map(Number);
	if (!Number.isFinite(psH) || !Number.isFinite(peH)) return false;
	const patStartMins = psH * 60 + (psM || 0);
	const patEndMins = peH * 60 + (peM || 0);
	return rotaStartMins >= patStartMins - 90 && rotaStartMins <= patEndMins - 60;
}

export function resolveAssignmentsForDate(input: {
	dateIso: string;
	shiftPatterns: readonly AssignmentResolutionShiftPattern[];
	assignments: readonly AssignmentResolutionItem[];
	activeTemplateIds: ReadonlySet<string>;
	rotaEntries?: readonly AssignmentResolutionRotaEntry[];
	staffNamesById?: ReadonlyMap<string, string>;
}): ResolvedTaskObligation[] {
	const dayKey = getDayKeyFromISODate(input.dateIso);
	const patternById = new Map(input.shiftPatterns.map((p) => [p.id, p]));
	const rotaEntries = input.rotaEntries ?? [];
	const hasRota = rotaEntries.length > 0;

	const results: ResolvedTaskObligation[] = [];

	for (const a of input.assignments) {
		if (!a.active) continue;
		if (!input.activeTemplateIds.has(a.templateId)) continue;
		if (a.daysOfWeek.length > 0 && !a.daysOfWeek.includes(dayKey)) continue;

		const pattern = a.shiftPatternId ? patternById.get(a.shiftPatternId) : undefined;
		if (pattern) {
			if (!pattern.active) continue;
			if (pattern.daysOfWeek.length > 0 && !pattern.daysOfWeek.includes(dayKey)) continue;
		}

		const targetType: AssignmentTargetType =
			a.targetType === 'individual' ||
			a.targetType === 'shift_role' ||
			a.targetType === 'role' ||
			a.targetType === 'shift_pattern'
				? a.targetType
				: 'shift_pattern';

		let isOrphaned = false;
		let orphanReason: string | null = null;
		const matchedShiftStaffNames: string[] = [];

		if (hasRota) {
			for (const entry of rotaEntries) {
				const rawShift = entry.shifts?.[dayKey] ?? '';
				const roleMatches =
					!a.roleLabel ||
					entry.roleLabel.trim().toLowerCase() === a.roleLabel.trim().toLowerCase();
				const shiftMatches = matchesShiftPatternOnRota(rawShift, pattern);

				if (targetType === 'individual') {
					if (a.assignedUserId && entry.staffUserId === a.assignedUserId) {
						if (isAbsentShiftText(rawShift)) {
							isOrphaned = true;
							orphanReason = `${entry.staffName} is ${rawShift || 'Off'} on ${dayKey}`;
						} else {
							matchedShiftStaffNames.push(entry.staffName);
						}
					}
				} else if (targetType === 'shift_role') {
					if (roleMatches && shiftMatches) matchedShiftStaffNames.push(entry.staffName);
				} else if (targetType === 'shift_pattern') {
					if (shiftMatches) matchedShiftStaffNames.push(entry.staffName);
				} else if (targetType === 'role') {
					if (roleMatches && !isAbsentShiftText(rawShift)) {
						matchedShiftStaffNames.push(entry.staffName);
					}
				}
			}

			if (targetType === 'individual' && a.assignedUserId && !isOrphaned && matchedShiftStaffNames.length === 0) {
				const hasUserInRota = rotaEntries.some((r) => r.staffUserId === a.assignedUserId);
				if (hasUserInRota) {
					isOrphaned = true;
					const staffName = input.staffNamesById?.get(a.assignedUserId) ?? 'Assigned staff';
					orphanReason = `${staffName} has no active shift on ${dayKey}`;
				}
			}
		}

		results.push({
			assignmentId: a.id,
			templateId: a.templateId,
			targetType,
			precedenceRank: TARGET_PRECEDENCE[targetType],
			shiftPatternId: a.shiftPatternId,
			shiftPatternCode: pattern?.code ?? null,
			shiftPatternName: pattern?.name ?? null,
			roleLabel: a.roleLabel,
			assignedUserId: a.assignedUserId,
			assignedStaffName: a.assignedUserId
				? (input.staffNamesById?.get(a.assignedUserId) ?? null)
				: null,
			isOrphaned,
			orphanReason,
			matchedShiftStaffNames
		});
	}

	// Sort by precedence descending (individual > shift_role > shift_pattern > role), then pattern sortOrder
	return results.sort((x, y) => y.precedenceRank - x.precedenceRank);
}
