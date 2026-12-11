import { fail, isHttpError } from '@sveltejs/kit';
import { z } from 'zod';
import { hasPermission } from '#lib/permissions';
import { requirePermission, toStoreActor } from '#lib/server/auth/guards';
import { hsStore } from '#lib/server/stores';
import type { Actions, PageServerLoad } from './$types';

const quizAnswersSchema = z
	.array(
		z.object({
			questionId: z.string().uuid('Invalid question ID'),
			selectedIndex: z.number().int().min(0).max(10)
		})
	)
	.min(1, 'Please answer all quiz questions before submitting');

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const ctx = requirePermission(locals, 'manual', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);

	// Server-side Fisher-Yates draw of 6 randomized questions from all 18 in the bank (Fixes Bug #11)
	const [detail, allSections] = await Promise.all([
		hsStore.getManualSectionDetail(actor, params.sectionId, 6),
		hsStore.listManualSections(actor)
	]);

	const currentIndex = allSections.findIndex((s) => s.id === detail.section.id);
	const prevSection = currentIndex > 0 ? allSections[currentIndex - 1] : null;
	const nextSection =
		currentIndex >= 0 && currentIndex < allSections.length - 1
			? allSections[currentIndex + 1]
			: null;

	const bestAttemptPct =
		detail.attempts.length > 0 ? Math.max(...detail.attempts.map((a) => a.pct)) : null;
	const hasPassed = detail.attempts.some((a) => a.passed);

	return {
		section: detail.section,
		chapters: detail.chapters,
		quizQuestions: detail.quizQuestions,
		attempts: detail.attempts,
		bestAttemptPct,
		hasPassed,
		sectionIndex: currentIndex + 1,
		totalSections: allSections.length,
		prevSection: prevSection
			? { id: prevSection.id, code: prevSection.code, title: prevSection.title }
			: null,
		nextSection: nextSection
			? { id: nextSection.id, code: nextSection.code, title: nextSection.title }
			: null,
		canTakeQuiz: hasPermission(ctx.user, 'manual', 'takeQuiz')
	};
};

export const actions: Actions = {
	submitQuiz: async ({ locals, params, request }) => {
		const ctx = requirePermission(locals, 'manual', 'takeQuiz');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const raw = String(formData.get('answersJson') ?? '[]');
		let parsedJson: unknown;
		try {
			parsedJson = JSON.parse(raw);
		} catch {
			return fail(400, {
				action: 'submitQuiz',
				error: 'Invalid quiz submission payload'
			});
		}

		const parsed = quizAnswersSchema.safeParse(parsedJson);
		if (!parsed.success) {
			return fail(400, {
				action: 'submitQuiz',
				error: parsed.error.issues[0]?.message ?? 'Please answer every question before submitting'
			});
		}

		try {
			const graded = await hsStore.submitQuizAttempt(actor, params.sectionId, parsed.data);
			return {
				action: 'submitQuiz',
				graded
			};
		} catch (err) {
			if (isHttpError(err)) {
				return fail(err.status, {
					action: 'submitQuiz',
					error: err.body?.message ?? 'Could not grade quiz'
				});
			}
			return fail(400, {
				action: 'submitQuiz',
				error: err instanceof Error ? err.message : 'Unexpected error grading quiz'
			});
		}
	}
};
