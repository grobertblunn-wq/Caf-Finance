import { createHash } from 'node:crypto';
import { error } from '@sveltejs/kit';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { parseNumeric, sumDayNumbers } from '#lib/domain/calculations';
import { normalizeStaffContractProfile } from '#lib/domain/rota-ai';
import {
	computeStaffHoursMetrics,
	evaluateExpiryTone,
	type ExtractionStatus,
	type ExtractedContractTerms,
	type StaffDocumentType
} from '#lib/domain/staff-profile';
import { assertStoreAccess } from '#lib/server/auth/guards';
import { db, schema } from '#lib/server/db';
import { writeAuditLog } from './audit';
import { getUserById } from './team.store';
import type { StoreActor } from './types';

export interface StaffDocumentMetaDto {
	id: string;
	userId: string;
	documentType: StaffDocumentType;
	title: string;
	fileName: string;
	mimeType: string;
	fileSizeBytes: number;
	version: number;
	effectiveDate: string | null;
	expiresAt: string | null;
	extractionStatus: ExtractionStatus;
	extractionAttempts: number;
	maxAttempts: number;
	nextRetryAt: string | null;
	lastAttemptedAt: string | null;
	extractedAt: string | null;
	extractedModel: string | null;
	extractionError: string | null;
	extractedTerms: ExtractedContractTerms | null;
	termsAppliedAt: string | null;
	uploadedByName: string;
	createdAt: string;
}

export async function getStaffProfileDossier(actor: StoreActor, targetUserId: string) {
	assertStoreAccess(actor, { resource: 'team', action: 'read' });

	const user = await getUserById(actor, targetUserId);
	if (!user) {
		error(404, 'Team member not found');
	}

	const [
		docRows,
		rotaRows,
		signoffRows,
		quizRows,
		skillRows,
		inspectionRows,
		holidayRows
	] = await Promise.all([
		db
			.select({
				id: schema.staffDocuments.id,
				userId: schema.staffDocuments.userId,
				documentType: schema.staffDocuments.documentType,
				title: schema.staffDocuments.title,
				fileName: schema.staffDocuments.fileName,
				mimeType: schema.staffDocuments.mimeType,
				fileSizeBytes: schema.staffDocuments.fileSizeBytes,
				version: schema.staffDocuments.version,
				effectiveDate: schema.staffDocuments.effectiveDate,
				expiresAt: schema.staffDocuments.expiresAt,
				extractionStatus: schema.staffDocuments.extractionStatus,
				extractionAttempts: schema.staffDocuments.extractionAttempts,
				maxAttempts: schema.staffDocuments.maxAttempts,
				nextRetryAt: schema.staffDocuments.nextRetryAt,
				lastAttemptedAt: schema.staffDocuments.lastAttemptedAt,
				extractedAt: schema.staffDocuments.extractedAt,
				extractedModel: schema.staffDocuments.extractedModel,
				extractionError: schema.staffDocuments.extractionError,
				extractedTerms: schema.staffDocuments.extractedTerms,
				termsAppliedAt: schema.staffDocuments.termsAppliedAt,
				uploadedByName: schema.staffDocuments.uploadedByName,
				createdAt: schema.staffDocuments.createdAt
			})
			.from(schema.staffDocuments)
			.where(eq(schema.staffDocuments.userId, targetUserId))
			.orderBy(desc(schema.staffDocuments.createdAt)),

		db
			.select({
				id: schema.rotaEntries.id,
				branchId: schema.rotaEntries.branchId,
				weekEnding: schema.wdbWeeks.weekEnding,
				roleLabel: schema.rotaEntries.roleLabel,
				contractHrs: schema.rotaEntries.contractHrs,
				shifts: schema.rotaEntries.shifts,
				forecastHrs: schema.rotaEntries.forecastHrs,
				actualHrs: schema.rotaEntries.actualHrs
			})
			.from(schema.rotaEntries)
			.innerJoin(schema.wdbWeeks, eq(schema.rotaEntries.wdbWeekId, schema.wdbWeeks.id))
			.where(
				or(
					eq(schema.rotaEntries.staffUserId, targetUserId),
					ilike(schema.rotaEntries.staffName, user.name),
					ilike(schema.rotaEntries.staffName, user.displayName)
				)
			)
			.orderBy(desc(schema.wdbWeeks.weekEnding))
			.limit(17),

		db
			.select()
			.from(schema.staffSignoffs)
			.where(
				or(
					eq(schema.staffSignoffs.userId, targetUserId),
					ilike(schema.staffSignoffs.staffName, user.name)
				)
			)
			.orderBy(desc(schema.staffSignoffs.declaredAt))
			.limit(5),

		db
			.select()
			.from(schema.quizAttempts)
			.where(eq(schema.quizAttempts.userId, targetUserId))
			.orderBy(desc(schema.quizAttempts.completedAt))
			.limit(20),

		db
			.select({
				id: schema.staffTaskSkills.id,
				templateId: schema.staffTaskSkills.templateId,
				templateTitle: schema.checkTemplates.title,
				category: schema.checkTemplates.category,
				grade: schema.staffTaskSkills.grade,
				consecutiveClean: schema.staffTaskSkills.consecutiveClean,
				totalCompletions: schema.staffTaskSkills.totalCompletions,
				totalInspections: schema.staffTaskSkills.totalInspections,
				lastCompletedAt: schema.staffTaskSkills.lastCompletedAt
			})
			.from(schema.staffTaskSkills)
			.innerJoin(
				schema.checkTemplates,
				eq(schema.staffTaskSkills.templateId, schema.checkTemplates.id)
			)
			.where(eq(schema.staffTaskSkills.userId, targetUserId))
			.orderBy(desc(schema.staffTaskSkills.grade), desc(schema.staffTaskSkills.totalCompletions)),

		db
			.select({
				id: schema.taskInspections.id,
				verdict: schema.taskInspections.verdict,
				inspectedAt: schema.taskInspections.inspectedAt,
				templateTitle: schema.checkTemplates.title
			})
			.from(schema.taskInspections)
			.innerJoin(
				schema.checkCompletions,
				eq(schema.taskInspections.completionId, schema.checkCompletions.id)
			)
			.innerJoin(
				schema.checkTemplates,
				eq(schema.taskInspections.templateId, schema.checkTemplates.id)
			)
			.where(eq(schema.checkCompletions.completedByUserId, targetUserId))
			.orderBy(desc(schema.taskInspections.inspectedAt))
			.limit(20),

		db
			.select()
			.from(schema.payrollHolidayBalances)
			.where(ilike(schema.payrollHolidayBalances.employeeName, user.name))
			.orderBy(desc(schema.payrollHolidayBalances.taxYear))
			.limit(1)
	]);

	const documents: StaffDocumentMetaDto[] = docRows.map((d) => ({
		...d,
		documentType: d.documentType as StaffDocumentType,
		extractionStatus: d.extractionStatus as ExtractionStatus,
		nextRetryAt: d.nextRetryAt ? d.nextRetryAt.toISOString() : null,
		lastAttemptedAt: d.lastAttemptedAt ? d.lastAttemptedAt.toISOString() : null,
		extractedAt: d.extractedAt ? d.extractedAt.toISOString() : null,
		termsAppliedAt: d.termsAppliedAt ? d.termsAppliedAt.toISOString() : null,
		createdAt: d.createdAt.toISOString()
	}));

	const hasContractDoc = documents.some(
		(d) => d.documentType === 'contract' || d.documentType === 'contract_variation'
	);
	const hasWtrOptOut =
		documents.some((d) => d.documentType === 'wtr_opt_out') ||
		documents.some((d) => d.extractedTerms?.wtrOptOutSigned === true);

	const hoursMetrics = computeStaffHoursMetrics(
		rotaRows,
		user.schedulingProfile.minWeeklyHrs,
		hasWtrOptOut
	);

	const latestSignoff = signoffRows[0] ?? null;
	const inductionStatus = latestSignoff
		? latestSignoff.expiresAt
			? evaluateExpiryTone(latestSignoff.expiresAt)
			: { tone: 'pass' as const, label: 'Signed', daysRemaining: null }
		: { tone: 'critical' as const, label: 'Missing', daysRemaining: null };

	const foodHygieneDoc = documents.find((d) => d.documentType === 'food_hygiene_cert') ?? null;
	const foodHygieneStatus = foodHygieneDoc
		? foodHygieneDoc.expiresAt
			? evaluateExpiryTone(foodHygieneDoc.expiresAt)
			: { tone: 'pass' as const, label: 'On file', daysRemaining: null }
		: { tone: 'neutral' as const, label: 'Not uploaded', daysRemaining: null };

	const passedQuizzes = quizRows.filter((q) => q.passed).length;
	const passInspections = inspectionRows.filter((i) => i.verdict === 'pass').length;
	const inspectionPassRate =
		inspectionRows.length > 0 ? Math.round((passInspections / inspectionRows.length) * 100) : null;

	const holiday = holidayRows[0]
		? {
				accruedHrs: parseNumeric(holidayRows[0].holAccruedHrs),
				takenHrs: parseNumeric(holidayRows[0].holTakenHrs),
				remainingHrs: parseNumeric(holidayRows[0].holBalanceHrs)
			}
		: null;

	return {
		user,
		documents,
		compliance: {
			hasContractDoc,
			hasWtrOptOut,
			inductionStatus,
			foodHygieneStatus
		},
		hoursMetrics,
		holiday,
		rotaHistory: rotaRows.map((r) => ({
			id: r.id,
			branchId: r.branchId,
			weekEnding: r.weekEnding,
			roleLabel: r.roleLabel,
			contractHrs: parseNumeric(r.contractHrs),
			shifts: r.shifts,
			forecastTotal: sumDayNumbers(r.forecastHrs),
			actualTotal: sumDayNumbers(r.actualHrs)
		})),
		training: {
			latestSignoff: latestSignoff
				? {
						signedAt: latestSignoff.declaredAt.toISOString(),
						expiresAt: latestSignoff.expiresAt ? latestSignoff.expiresAt.toISOString() : null,
						handbookVersion: latestSignoff.handbookVersion,
						verified: Boolean(latestSignoff.verifiedAt)
					}
				: null,
			quizzes: quizRows.map((q) => ({
				id: q.id,
				sectionId: q.sectionId,
				score: q.score,
				total: q.total,
				passed: q.passed,
				attemptedAt: q.completedAt.toISOString()
			})),
			passedQuizzesCount: passedQuizzes,
			skills: skillRows.map((s) => ({
				...s,
				lastCompletedAt: s.lastCompletedAt ? s.lastCompletedAt.toISOString() : null
			})),
			inspectionPassRate,
			recentInspectionsCount: inspectionRows.length
		}
	};
}

export async function uploadStaffDocument(
	actor: StoreActor,
	input: {
		userId: string;
		documentType: StaffDocumentType;
		title: string;
		fileName: string;
		mimeType: string;
		fileBuffer: Buffer;
		effectiveDate?: string | null;
		expiresAt?: string | null;
	}
): Promise<StaffDocumentMetaDto> {
	assertStoreAccess(actor, { resource: 'team', action: 'editStaff' });

	const target = await getUserById(actor, input.userId);
	if (!target) error(404, 'Team member not found');

	const sha256 = createHash('sha256').update(input.fileBuffer).digest('hex');
	const fileDataBase64 = input.fileBuffer.toString('base64');

	const [maxVer] = await db
		.select({ maxV: sql<number>`coalesce(max(${schema.staffDocuments.version}), 0)::int` })
		.from(schema.staffDocuments)
		.where(
			and(
				eq(schema.staffDocuments.userId, input.userId),
				eq(schema.staffDocuments.documentType, input.documentType)
			)
		);

	const shouldExtract =
		input.documentType === 'contract' ||
		input.documentType === 'contract_variation' ||
		input.documentType === 'wtr_opt_out';

	const [created] = await db
		.insert(schema.staffDocuments)
		.values({
			userId: input.userId,
			documentType: input.documentType,
			title: input.title.trim() || input.fileName,
			fileName: input.fileName,
			mimeType: input.mimeType,
			fileSizeBytes: input.fileBuffer.byteLength,
			fileDataBase64,
			sha256,
			version: (maxVer?.maxV ?? 0) + 1,
			effectiveDate: input.effectiveDate || null,
			expiresAt: input.expiresAt || null,
			extractionStatus: shouldExtract ? 'pending' : 'not_applicable',
			nextRetryAt: shouldExtract ? new Date() : null,
			uploadedByUserId: actor.id,
			uploadedByName: actor.name
		})
		.returning();

	await writeAuditLog({
		actor,
		eventType: 'staff_document_uploaded',
		severity: 'admin',
		branch: target.branchAccess,
		targetName: target.name,
		detail: `Uploaded ${input.documentType} v${created.version} (${input.fileName}) for ${target.name}`
	});

	return {
		id: created.id,
		userId: created.userId,
		documentType: created.documentType as StaffDocumentType,
		title: created.title,
		fileName: created.fileName,
		mimeType: created.mimeType,
		fileSizeBytes: created.fileSizeBytes,
		version: created.version,
		effectiveDate: created.effectiveDate,
		expiresAt: created.expiresAt,
		extractionStatus: created.extractionStatus as ExtractionStatus,
		extractionAttempts: created.extractionAttempts,
		maxAttempts: created.maxAttempts,
		nextRetryAt: created.nextRetryAt ? created.nextRetryAt.toISOString() : null,
		lastAttemptedAt: null,
		extractedAt: null,
		extractedModel: null,
		extractionError: null,
		extractedTerms: null,
		termsAppliedAt: null,
		uploadedByName: created.uploadedByName,
		createdAt: created.createdAt.toISOString()
	};
}

export async function getStaffDocumentFile(actor: StoreActor, documentId: string) {
	assertStoreAccess(actor, { resource: 'team', action: 'read' });

	const [doc] = await db
		.select()
		.from(schema.staffDocuments)
		.where(eq(schema.staffDocuments.id, documentId))
		.limit(1);
	if (!doc) error(404, 'Document not found');

	const target = await getUserById(actor, doc.userId);
	if (!target) error(403, 'Forbidden');

	await writeAuditLog({
		actor,
		eventType: 'staff_document_downloaded',
		severity: 'security',
		branch: target.branchAccess,
		targetName: target.name,
		detail: `Downloaded ${doc.documentType} v${doc.version} (${doc.fileName}) for ${target.name}`
	});

	return {
		fileName: doc.fileName,
		mimeType: doc.mimeType,
		buffer: Buffer.from(doc.fileDataBase64, 'base64')
	};
}

export async function applyExtractedContractTerms(actor: StoreActor, documentId: string) {
	assertStoreAccess(actor, { resource: 'team', action: 'editStaff' });

	const [doc] = await db
		.select()
		.from(schema.staffDocuments)
		.where(eq(schema.staffDocuments.id, documentId))
		.limit(1);
	if (!doc) error(404, 'Document not found');
	if (!doc.extractedTerms) error(400, 'No extracted terms available on this document yet');

	const target = await getUserById(actor, doc.userId);
	if (!target) error(404, 'Team member not found');

	const terms = doc.extractedTerms;
	const mergedProfile = normalizeStaffContractProfile({
		...target.schedulingProfile,
		contractType: terms.contractType ?? target.schedulingProfile.contractType,
		minWeeklyHrs: terms.minWeeklyHrs ?? target.schedulingProfile.minWeeklyHrs,
		maxWeeklyHrs:
			terms.maxWeeklyHrs !== null ? terms.maxWeeklyHrs : target.schedulingProfile.maxWeeklyHrs,
		defaultRoleLabel: terms.defaultRoleLabel ?? target.schedulingProfile.defaultRoleLabel
	});

	await db.transaction(async (tx) => {
		await tx
			.update(schema.user)
			.set({
				jobTitle: terms.jobTitle ?? target.jobTitle,
				schedulingProfile: mergedProfile,
				updatedAt: new Date()
			})
			.where(eq(schema.user.id, target.id));

		await tx
			.update(schema.staffDocuments)
			.set({
				termsAppliedAt: new Date(),
				updatedAt: new Date()
			})
			.where(eq(schema.staffDocuments.id, doc.id));
	});

	await writeAuditLog({
		actor,
		eventType: 'staff_contract_terms_applied',
		severity: 'admin',
		branch: target.branchAccess,
		targetName: target.name,
		detail: `Applied AI-extracted contract terms from ${doc.fileName} to ${target.name}`
	});

	return mergedProfile;
}

export async function retryStaffDocumentExtraction(actor: StoreActor, documentId: string) {
	assertStoreAccess(actor, { resource: 'team', action: 'editStaff' });

	const [updated] = await db
		.update(schema.staffDocuments)
		.set({
			extractionStatus: 'pending',
			extractionAttempts: 0,
			nextRetryAt: new Date(),
			extractionError: null,
			updatedAt: new Date()
		})
		.where(eq(schema.staffDocuments.id, documentId))
		.returning();

	if (!updated) error(404, 'Document not found');
	return updated.id;
}
