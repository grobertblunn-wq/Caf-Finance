import { error } from '@sveltejs/kit';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { BranchId, QuizAnswerRecord } from '#lib/domain/types';
import { assertStoreAccess } from '#lib/server/auth/guards';
import {
	db,
	schema,
	type ManualChapterRow,
	type ManualSectionRow,
	type QuizAttemptRow,
	type StaffSignoffRow
} from '#lib/server/db';
import { writeAuditLog } from './audit';
import { getOrganisationSettings } from './settings.store';
import type { QuizSubmissionAnswer, StoreActor, SubmitSignoffInput } from './types';

export interface ManualSectionSummary extends ManualSectionRow {
	chapterCount: number;
	questionCount: number;
	bestPct: number | null;
	passed: boolean;
	lastAttemptAt: Date | null;
}

export interface ClientQuizQuestion {
	id: string;
	sectionId: string;
	questionIndex: number;
	questionText: string;
	options: string[];
}

export interface ManualSectionDetail {
	section: ManualSectionRow;
	chapters: ManualChapterRow[];
	quizQuestions: ClientQuizQuestion[];
	attempts: QuizAttemptRow[];
}

export interface GradedQuizResult {
	attempt: QuizAttemptRow;
	review: Array<{
		questionId: string;
		questionText: string;
		selectedIndex: number;
		correctIndex: number;
		isCorrect: boolean;
		explanation: string;
	}>;
}

export async function listManualSections(actor: StoreActor): Promise<ManualSectionSummary[]> {
	assertStoreAccess(actor, { resource: 'manual', action: 'read' });

	const [sections, chapters, questions, attempts] = await Promise.all([
		db.select().from(schema.manualSections).orderBy(asc(schema.manualSections.sortOrder)),
		db.select({ sectionId: schema.manualChapters.sectionId }).from(schema.manualChapters),
		db.select({ sectionId: schema.manualQuizQuestions.sectionId }).from(schema.manualQuizQuestions),
		db
			.select()
			.from(schema.quizAttempts)
			.where(eq(schema.quizAttempts.userId, actor.id))
			.orderBy(desc(schema.quizAttempts.completedAt))
	]);

	const chapCount = new Map<string, number>();
	for (const c of chapters) {
		chapCount.set(c.sectionId, (chapCount.get(c.sectionId) ?? 0) + 1);
	}
	const qCount = new Map<string, number>();
	for (const q of questions) {
		qCount.set(q.sectionId, (qCount.get(q.sectionId) ?? 0) + 1);
	}

	const userAttempts = new Map<string, { bestPct: number; passed: boolean; lastAt: Date }>();
	for (const a of attempts) {
		const prev = userAttempts.get(a.sectionId);
		if (!prev) {
			userAttempts.set(a.sectionId, {
				bestPct: a.pct,
				passed: a.passed,
				lastAt: a.completedAt
			});
		} else {
			prev.bestPct = Math.max(prev.bestPct, a.pct);
			prev.passed = prev.passed || a.passed;
		}
	}

	return sections.map((s) => {
		const stats = userAttempts.get(s.id);
		return {
			...s,
			chapterCount: chapCount.get(s.id) ?? 0,
			questionCount: qCount.get(s.id) ?? 0,
			bestPct: stats ? stats.bestPct : null,
			passed: stats ? stats.passed : false,
			lastAttemptAt: stats ? stats.lastAt : null
		};
	});
}

export async function getManualSectionDetail(
	actor: StoreActor,
	sectionId: string,
	quizDrawCount = 6
): Promise<ManualSectionDetail> {
	assertStoreAccess(actor, { resource: 'manual', action: 'read' });

	const [section] = await db
		.select()
		.from(schema.manualSections)
		.where(eq(schema.manualSections.id, sectionId))
		.limit(1);
	if (!section) {
		error(404, 'Manual section not found');
	}

	const [chapters, allQuestions, attempts] = await Promise.all([
		db
			.select()
			.from(schema.manualChapters)
			.where(eq(schema.manualChapters.sectionId, sectionId))
			.orderBy(asc(schema.manualChapters.sortOrder)),
		db
			.select()
			.from(schema.manualQuizQuestions)
			.where(eq(schema.manualQuizQuestions.sectionId, sectionId))
			.orderBy(asc(schema.manualQuizQuestions.questionIndex)),
		db
			.select()
			.from(schema.quizAttempts)
			.where(
				and(eq(schema.quizAttempts.userId, actor.id), eq(schema.quizAttempts.sectionId, sectionId))
			)
			.orderBy(desc(schema.quizAttempts.completedAt))
			.limit(10)
	]);

	// Fisher-Yates shuffle on server so staff receive randomized questions from all 18 in the bank
	const shuffled = [...allQuestions];
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		const tmp = shuffled[i];
		shuffled[i] = shuffled[j];
		shuffled[j] = tmp;
	}

	const drawn: ClientQuizQuestion[] = shuffled.slice(0, quizDrawCount).map((q) => ({
		id: q.id,
		sectionId: q.sectionId,
		questionIndex: q.questionIndex,
		questionText: q.questionText,
		options: q.options
	}));

	return {
		section,
		chapters,
		quizQuestions: drawn,
		attempts
	};
}

export async function submitQuizAttempt(
	actor: StoreActor,
	sectionId: string,
	answers: readonly QuizSubmissionAnswer[]
): Promise<GradedQuizResult> {
	assertStoreAccess(actor, { resource: 'manual', action: 'takeQuiz' });

	const [section] = await db
		.select()
		.from(schema.manualSections)
		.where(eq(schema.manualSections.id, sectionId))
		.limit(1);
	if (!section) {
		error(404, 'Manual section not found');
	}

	if (answers.length === 0) {
		error(400, 'At least one quiz answer must be submitted');
	}

	const bankQuestions = await db
		.select()
		.from(schema.manualQuizQuestions)
		.where(eq(schema.manualQuizQuestions.sectionId, sectionId));
	const byId = new Map(bankQuestions.map((q) => [q.id, q]));

	let score = 0;
	const records: QuizAnswerRecord[] = [];
	const review: GradedQuizResult['review'] = [];

	for (const ans of answers) {
		const q = byId.get(ans.questionId);
		if (!q) {
			error(400, `Invalid question ID for section ${sectionId}`);
		}
		const isCorrect = ans.selectedIndex === q.correctOptionIndex;
		if (isCorrect) score++;
		records.push({
			questionId: q.id,
			selectedIndex: ans.selectedIndex,
			correctIndex: q.correctOptionIndex,
			isCorrect
		});
		review.push({
			questionId: q.id,
			questionText: q.questionText,
			selectedIndex: ans.selectedIndex,
			correctIndex: q.correctOptionIndex,
			isCorrect,
			explanation: q.explanation
		});
	}

	const total = records.length;
	const pct = Math.round((score / total) * 100);
	const passed = pct >= section.passMark;

	const [attempt] = await db
		.insert(schema.quizAttempts)
		.values({
			userId: actor.id,
			sectionId,
			score,
			total,
			pct,
			passed,
			answersJson: records,
			completedAt: new Date()
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'quiz_completed',
		severity: 'info',
		branch: actor.branchAccess,
		targetName: section.code,
		detail: `Completed ${section.code} quiz: ${score}/${total} (${pct}%) — ${passed ? 'PASS' : 'RETRY'}`
	});

	return { attempt, review };
}

export async function listSignoffs(
	actor: StoreActor,
	branchId: BranchId
): Promise<StaffSignoffRow[]> {
	assertStoreAccess(actor, { resource: 'signoff', action: 'read', branchId });
	return db
		.select()
		.from(schema.staffSignoffs)
		.where(eq(schema.staffSignoffs.branchId, branchId))
		.orderBy(desc(schema.staffSignoffs.declaredAt));
}

export async function submitSignoff(
	actor: StoreActor,
	input: SubmitSignoffInput
): Promise<StaffSignoffRow> {
	assertStoreAccess(actor, { resource: 'signoff', action: 'submit', branchId: input.branchId });

	const staffName = input.staffName.trim() || actor.name;
	const roleLabel = input.roleLabel.trim() || actor.role;

	// Snapshot server-verified passed quiz section IDs for this user
	const passedAttempts = await db
		.select({ sectionId: schema.quizAttempts.sectionId })
		.from(schema.quizAttempts)
		.where(and(eq(schema.quizAttempts.userId, actor.id), eq(schema.quizAttempts.passed, true)));

	const sectionsPassed = [...new Set(passedAttempts.map((a) => a.sectionId))].sort();
	const org = await getOrganisationSettings();
	const now = new Date();
	const expiresAt = new Date(
		now.getTime() + Math.max(30, org.certificationValidityDays) * 86_400_000
	);

	const [row] = await db
		.insert(schema.staffSignoffs)
		.values({
			branchId: input.branchId,
			userId: actor.id,
			staffName,
			roleLabel,
			handbookVersion: input.handbookVersion?.trim() || org.handbookVersion || 'v3.0 (2026)',
			sectionsPassed,
			declaredAt: now,
			expiresAt
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'signoff_submitted',
		severity: 'info',
		branch: input.branchId,
		targetName: staffName,
		detail: `Submitted H&S induction declaration (${sectionsPassed.length}/10 sections passed)`
	});

	return row;
}

export async function verifySignoff(
	actor: StoreActor,
	signoffId: string
): Promise<StaffSignoffRow> {
	assertStoreAccess(actor, { resource: 'signoff', action: 'verify' });

	const [existing] = await db
		.select()
		.from(schema.staffSignoffs)
		.where(eq(schema.staffSignoffs.id, signoffId))
		.limit(1);
	if (!existing) {
		error(404, 'Sign-off record not found');
	}

	assertStoreAccess(actor, { resource: 'signoff', action: 'verify', branchId: existing.branchId });

	const [updated] = await db
		.update(schema.staffSignoffs)
		.set({
			verifiedByUserId: actor.id,
			verifiedByName: actor.name,
			verifiedAt: new Date()
		})
		.where(eq(schema.staffSignoffs.id, signoffId))
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'signoff_verified',
		severity: 'admin',
		branch: existing.branchId,
		targetName: existing.staffName,
		detail: `Manager verified H&S induction sign-off for ${existing.staffName}`
	});

	return updated;
}
