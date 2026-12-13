import { describe, expect, it } from 'vitest';
import {
	applyInspectionOutcomeToSkill,
	canUserInspectTemplate,
	classifyQuickNote,
	evaluateInspectionRequirement,
	mergeSkillGrades,
	resolveAssignmentsForDate,
	shouldShowTutorial
} from '#lib/domain/tasks';
import { hasPermission, type PermissionSubject } from '#lib/permissions';

describe('adaptive skip-lot inspection evaluation', () => {
	it('always requires inspection for Grade 0 (New) under adaptive mode', () => {
		const res = evaluateInspectionRequirement({
			inspectionMode: 'adaptive',
			skill: { grade: 0, turnsSinceInspection: 0 }
		});
		expect(res).toEqual({ required: true, reason: 'trainee_100pct' });
	});

	it('respects Grade 1 (1 in 2), Grade 2 (1 in 3), and Grade 3 (1 in 5) skip-lot cadences', () => {
		// Grade 1: turn 1 exempt, turn 2 inspected
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 1, turnsSinceInspection: 0 }
			})
		).toEqual({ required: false, reason: 'skip_lot_exempt' });
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 1, turnsSinceInspection: 1 }
			})
		).toEqual({ required: true, reason: 'periodic_audit' });

		// Grade 2: turns 1 & 2 exempt, turn 3 inspected
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 2, turnsSinceInspection: 0 }
			}).required
		).toBe(false);
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 2, turnsSinceInspection: 1 }
			}).required
		).toBe(false);
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 2, turnsSinceInspection: 2 }
			})
		).toEqual({ required: true, reason: 'periodic_audit' });

		// Grade 3: turns 1..4 exempt, turn 5 inspected
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 3, turnsSinceInspection: 3 }
			}).required
		).toBe(false);
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 3, turnsSinceInspection: 4 }
			})
		).toEqual({ required: true, reason: 'periodic_audit' });
	});

	it('triggers a 60-day refresher audit even for Grade 3 staff', () => {
		const now = new Date('2026-12-13T12:00:00Z');
		const old = new Date('2026-09-01T12:00:00Z');
		const res = evaluateInspectionRequirement({
			inspectionMode: 'adaptive',
			skill: { grade: 3, turnsSinceInspection: 0, lastCompletedAt: old },
			now
		});
		expect(res).toEqual({ required: true, reason: 'refresher_audit' });
	});

	it('respects always and none inspection modes regardless of grade', () => {
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'always',
				skill: { grade: 3, turnsSinceInspection: 0 }
			})
		).toEqual({ required: true, reason: 'mandatory_task' });

		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'none',
				skill: { grade: 0, turnsSinceInspection: 0 }
			})
		).toEqual({ required: false, reason: 'none' });
	});
});

describe('skill grade progression & tightening rules', () => {
	it('promotes Grade 0 -> 1 -> 2 -> 3 after 3 consecutive clean inspections', () => {
		let grade = 0;
		let streak = 0;

		for (let i = 0; i < 2; i++) {
			const step = applyInspectionOutcomeToSkill({
				currentGrade: grade,
				currentConsecutiveClean: streak,
				verdict: 'clean',
				isSelfInspection: false
			});
			expect(step.promoted).toBe(false);
			grade = step.nextGrade;
			streak = step.nextConsecutiveClean;
		}
		expect(streak).toBe(2);

		const promo1 = applyInspectionOutcomeToSkill({
			currentGrade: grade,
			currentConsecutiveClean: streak,
			verdict: 'clean',
			isSelfInspection: false
		});
		expect(promo1.promoted).toBe(true);
		expect(promo1.nextGrade).toBe(1);
		expect(promo1.nextConsecutiveClean).toBe(0);

		const promo2 = applyInspectionOutcomeToSkill({
			currentGrade: 2,
			currentConsecutiveClean: 2,
			verdict: 'clean',
			isSelfInspection: false
		});
		expect(promo2.promoted).toBe(true);
		expect(promo2.nextGrade).toBe(3);
	});

	it('resets clean streak on notes_minor without demoting, and steps down on rework_required', () => {
		const minor = applyInspectionOutcomeToSkill({
			currentGrade: 2,
			currentConsecutiveClean: 2,
			verdict: 'notes_minor',
			isSelfInspection: false
		});
		expect(minor.nextGrade).toBe(2);
		expect(minor.nextConsecutiveClean).toBe(0);
		expect(minor.demoted).toBe(false);

		const rework = applyInspectionOutcomeToSkill({
			currentGrade: 2,
			currentConsecutiveClean: 2,
			verdict: 'rework_required',
			isSelfInspection: false
		});
		expect(rework.nextGrade).toBe(1);
		expect(rework.nextConsecutiveClean).toBe(0);
		expect(rework.demoted).toBe(true);
	});

	it('allows self-inspection without promoting grade or advancing clean streak', () => {
		const selfClean = applyInspectionOutcomeToSkill({
			currentGrade: 1,
			currentConsecutiveClean: 2,
			verdict: 'clean',
			isSelfInspection: true
		});
		expect(selfClean.promoted).toBe(false);
		expect(selfClean.nextGrade).toBe(1);
		expect(selfClean.nextConsecutiveClean).toBe(2);
	});
});

describe('inspection authorization (role + Grade 3 peer inspection)', () => {
	it('grants inspection rights to Grade 3 staff only on the specific task', () => {
		expect(
			canUserInspectTemplate({ hasInspectPermission: false, skillGradeForTemplate: 3 })
		).toBe(true);
		expect(
			canUserInspectTemplate({ hasInspectPermission: false, skillGradeForTemplate: 2 })
		).toBe(false);
		expect(
			canUserInspectTemplate({ hasInspectPermission: true, skillGradeForTemplate: 0 })
		).toBe(true);
	});

	it('supports delegated checks:inspect via customPermissions without unlocking other admin powers', () => {
		const trustedStaff: PermissionSubject = {
			id: 'staff-trusted',
			role: 'staff',
			branchAccess: 'battlefield',
			active: true,
			customPermissions: { 'checks:inspect': true }
		};
		expect(hasPermission(trustedStaff, 'checks', 'inspect')).toBe(true);
		expect(hasPermission(trustedStaff, 'checks', 'manageTemplates')).toBe(false);
		expect(hasPermission(trustedStaff, 'finance', 'pnl')).toBe(false);
	});
});

describe('in-app tutorial staleness logic', () => {
	const now = new Date('2026-12-13T12:00:00Z');

	it('shows tutorial when user has never completed the task or seen the guide', () => {
		expect(
			shouldShowTutorial({
				mode: 'task',
				lastCompletedAt: null,
				lastTutorialSeenAt: null,
				now
			})
		).toBe(true);
	});

	it('suppresses tutorial after user completes task or dismisses guide within 30 days', () => {
		expect(
			shouldShowTutorial({
				mode: 'task',
				lastCompletedAt: new Date('2026-12-01T12:00:00Z'),
				lastTutorialSeenAt: null,
				now
			})
		).toBe(false);

		expect(
			shouldShowTutorial({
				mode: 'task',
				lastCompletedAt: null,
				lastTutorialSeenAt: new Date('2026-12-10T12:00:00Z'),
				now
			})
		).toBe(false);
	});

	it('shows refresher tutorial when last completion and last tutorial view are > 30 days old', () => {
		expect(
			shouldShowTutorial({
				mode: 'inspection',
				lastInspectedAt: new Date('2026-10-01T12:00:00Z'),
				lastInspectionTutorialSeenAt: new Date('2026-10-01T12:00:00Z'),
				now
			})
		).toBe(true);
	});
});

describe('assignment resolution & orphaned shift detection', () => {
	it('orders obligations by precedence and flags orphaned individual assignments when staff is Sick/Off', () => {
		// 2026-12-14 is Monday
		const resolved = resolveAssignmentsForDate({
			dateIso: '2026-12-14',
			shiftPatterns: [
				{
					id: 'pat-open',
					code: 'OPEN',
					name: 'Opening Shift',
					startTime: '07:00',
					endTime: '12:00',
					daysOfWeek: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
					active: true
				}
			],
			assignments: [
				{
					id: 'asg-role',
					templateId: 'tpl-1',
					targetType: 'role',
					shiftPatternId: null,
					roleLabel: 'Barista',
					assignedUserId: null,
					daysOfWeek: [],
					active: true
				},
				{
					id: 'asg-ind',
					templateId: 'tpl-1',
					targetType: 'individual',
					shiftPatternId: 'pat-open',
					roleLabel: '',
					assignedUserId: 'u-bob',
					daysOfWeek: [],
					active: true
				}
			],
			activeTemplateIds: new Set(['tpl-1']),
			rotaEntries: [
				{
					staffUserId: 'u-bob',
					staffName: 'Bob',
					roleLabel: 'Barista',
					shifts: {
						Mon: 'Sick',
						Tue: '07:00-15:00',
						Wed: 'Off',
						Thu: 'Off',
						Fri: 'Off',
						Sat: 'Off',
						Sun: 'Off'
					}
				}
			],
			staffNamesById: new Map([['u-bob', 'Bob']])
		});

		expect(resolved).toHaveLength(2);
		expect(resolved[0].targetType).toBe('individual');
		expect(resolved[0].isOrphaned).toBe(true);
		expect(resolved[0].orphanReason).toContain('Sick');
		expect(resolved[1].targetType).toBe('role');
	});
});

describe('manager-configurable skill grade intervals', () => {
	it('merges custom intervals cleanly and applies them to skip-lot cadence & promotion', () => {
		const customTable = mergeSkillGrades({
			'0': { cadence: 1, cleanToPromote: 3 },
			'1': { cadence: 3, cleanToPromote: 2 },
			'2': { cadence: 5, cleanToPromote: 4 },
			'3': { cadence: 10, cleanToPromote: null }
		});

		expect(customTable[1].cadence).toBe(3);
		expect(customTable[1].cadenceLabel).toBe('Inspected every 3 times');
		expect(customTable[2].cadence).toBe(5);
		expect(customTable[3].cadence).toBe(10);

		// Grade 1 now inspects on 3rd turn instead of 2nd
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 1, turnsSinceInspection: 1 },
				gradeTable: customTable
			}).required
		).toBe(false);
		expect(
			evaluateInspectionRequirement({
				inspectionMode: 'adaptive',
				skill: { grade: 1, turnsSinceInspection: 2 },
				gradeTable: customTable
			}).required
		).toBe(true);

		// Grade 1 now promotes after 2 clean inspections
		const promo = applyInspectionOutcomeToSkill({
			currentGrade: 1,
			currentConsecutiveClean: 1,
			verdict: 'clean',
			isSelfInspection: false,
			gradeTable: customTable
		});
		expect(promo.promoted).toBe(true);
		expect(promo.nextGrade).toBe(2);
	});
});

describe('1-tap quick note vs issue classification', () => {
	it('classifies pest/urgent items as fail, maintenance defects as caution, and clean confirmations as note', () => {
		expect(classifyQuickNote('Pest sign found — needs immediate callout')).toBe('fail');
		expect(classifyQuickNote('Fridge above 5°C — moved stock')).toBe('fail');
		expect(classifyQuickNote('Door seal or fly screen damaged')).toBe('caution');
		expect(classifyQuickNote('Drain needs unblocking / treatment')).toBe('caution');
		expect(classifyQuickNote('All clear — no pest signs')).toBe('note');
		expect(classifyQuickNote('Gaskets & shelves spotless')).toBe('note');
	});
});
