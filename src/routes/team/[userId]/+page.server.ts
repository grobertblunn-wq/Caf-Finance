import { fail, isHttpError, redirect } from '@sveltejs/kit';
import {
	normalizeStaffContractProfile,
	type ContractType
} from '#lib/domain/rota-ai';
import {
	STAFF_DOCUMENT_TYPES,
	type StaffDocumentType
} from '#lib/domain/staff-profile';
import { DAY_KEYS, type AppRole, type BranchScope, type DayKey } from '#lib/domain/types';
import { canManageTargetUser, hasPermission } from '#lib/permissions';
import { requirePermission, requireRole, toStoreActor } from '#lib/server/auth/guards';
import { branchesStore, teamStore } from '#lib/server/stores';
import {
	applyExtractedContractTerms,
	getStaffProfileDossier,
	retryStaffDocumentExtraction,
	uploadStaffDocument
} from '#lib/server/stores/staff-profile.store';
import type { Actions, PageServerLoad } from './$types';

const ALLOWED_MIME_TYPES = new Set([
	'application/pdf',
	'image/png',
	'image/jpeg',
	'image/webp'
]);
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

function mapActionError(action: string, err: unknown) {
	if (isHttpError(err)) {
		return fail(err.status, {
			action,
			error: err.body?.message ?? 'Action could not be completed'
		});
	}
	return fail(400, {
		action,
		error: err instanceof Error ? err.message : 'An unexpected error occurred'
	});
}

export const load: PageServerLoad = async ({ locals, params, url }) => {
	const ctx = requirePermission(locals, 'team', 'read', url.pathname);
	const actor = toStoreActor(ctx.user);

	const [dossier, branches] = await Promise.all([
		getStaffProfileDossier(actor, params.userId),
		branchesStore.listBranches(actor)
	]);

	const canEdit = hasPermission(ctx.user, 'team', 'editStaff');
	const isSelf = ctx.user.id === dossier.user.id;
	const canManageAccount = !isSelf && canManageTargetUser(ctx.user, dossier.user);
	const isAdmin = ctx.user.role === 'admin';

	return {
		dossier,
		branches: branches.map((b) => ({ id: b.id, name: b.name })),
		canEdit,
		canManageAccount,
		isAdmin
	};
};

export const actions: Actions = {
	uploadDocument: async ({ locals, params, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const file = formData.get('file');
		if (!(file instanceof File) || file.size === 0) {
			return fail(400, { action: 'uploadDocument', error: 'Please select a PDF or image file.' });
		}
		if (file.size > MAX_FILE_BYTES) {
			return fail(400, { action: 'uploadDocument', error: 'File must be 10MB or smaller.' });
		}
		if (!ALLOWED_MIME_TYPES.has(file.type)) {
			return fail(400, {
				action: 'uploadDocument',
				error: 'Unsupported file type. Upload a PDF, PNG, JPEG, or WebP file.'
			});
		}

		const rawType = String(formData.get('documentType') ?? 'contract');
		const documentType = (
			STAFF_DOCUMENT_TYPES.includes(rawType as StaffDocumentType) ? rawType : 'contract'
		) as StaffDocumentType;

		const title = String(formData.get('title') ?? '').trim() || file.name;
		const effectiveDate = String(formData.get('effectiveDate') ?? '').trim() || null;
		const expiresAt = String(formData.get('expiresAt') ?? '').trim() || null;

		try {
			const buffer = Buffer.from(await file.arrayBuffer());
			const doc = await uploadStaffDocument(actor, {
				userId: params.userId,
				documentType,
				title,
				fileName: file.name,
				mimeType: file.type,
				fileBuffer: buffer,
				effectiveDate,
				expiresAt
			});

			return {
				action: 'uploadDocument',
				success:
					doc.extractionStatus === 'pending'
						? `Uploaded ${doc.fileName} (v${doc.version}) and queued AI term extraction.`
						: `Uploaded ${doc.fileName} (v${doc.version}).`,
				uploadedDocumentId: doc.id
			};
		} catch (err) {
			return mapActionError('uploadDocument', err);
		}
	},

	applyTerms: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const documentId = String(formData.get('documentId') ?? '').trim();
		if (!documentId) {
			return fail(400, { action: 'applyTerms', error: 'Missing document ID.' });
		}

		try {
			await applyExtractedContractTerms(actor, documentId);
			return {
				action: 'applyTerms',
				success: 'Applied extracted contract terms to this staff member’s profile.'
			};
		} catch (err) {
			return mapActionError('applyTerms', err);
		}
	},

	retryExtraction: async ({ locals, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const documentId = String(formData.get('documentId') ?? '').trim();
		if (!documentId) {
			return fail(400, { action: 'retryExtraction', error: 'Missing document ID.' });
		}

		try {
			await retryStaffDocumentExtraction(actor, documentId);
			return {
				action: 'retryExtraction',
				success: 'Re-queued document for Gemini extraction.',
				retryDocumentId: documentId
			};
		} catch (err) {
			return mapActionError('retryExtraction', err);
		}
	},

	updateContractProfile: async ({ locals, params, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const unavailableDays: DayKey[] = [];
		for (const day of DAY_KEYS) {
			if (formData.get(`unavail_${day}`) === 'on') {
				unavailableDays.push(day);
			}
		}

		const maxRaw = String(formData.get('maxWeeklyHrs') ?? '').trim();
		const schedulingProfile = normalizeStaffContractProfile({
			contractType: String(formData.get('contractType') ?? 'zero_hours') as ContractType,
			minWeeklyHrs: Number(formData.get('minWeeklyHrs') ?? 0),
			maxWeeklyHrs: maxRaw === '' ? null : Number(maxRaw),
			defaultRoleLabel: String(formData.get('defaultRoleLabel') ?? 'Server'),
			canOpen: formData.get('canOpen') === 'on',
			canClose: formData.get('canClose') === 'on',
			unavailableDays,
			schedulingNotes: String(formData.get('schedulingNotes') ?? '')
		});

		try {
			await teamStore.updateUser(actor, params.userId, { schedulingProfile });
			return {
				action: 'updateContractProfile',
				success: 'Updated contractual & rota scheduling profile.'
			};
		} catch (err) {
			return mapActionError('updateContractProfile', err);
		}
	},

	updateAccount: async ({ locals, params, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();

		const name = String(formData.get('name') ?? '').trim();
		if (name.length < 2) {
			return fail(400, { action: 'updateAccount', error: 'Full name is required.' });
		}

		try {
			const updated = await teamStore.updateUser(actor, params.userId, {
				name,
				displayName: String(formData.get('displayName') ?? '').trim(),
				role: String(formData.get('role') ?? 'staff') as AppRole,
				branchAccess: String(formData.get('branchAccess') ?? ctx.activeBranch) as BranchScope,
				jobTitle: String(formData.get('jobTitle') ?? '').trim(),
				phone: String(formData.get('phone') ?? '').trim()
			});
			return {
				action: 'updateAccount',
				success: `Updated account details for ${updated.name}.`
			};
		} catch (err) {
			return mapActionError('updateAccount', err);
		}
	},

	resetPassword: async ({ locals, params, request }) => {
		const ctx = requirePermission(locals, 'team', 'resetPassword');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const newPassword = String(formData.get('newPassword') ?? '');
		if (newPassword.length < 8) {
			return fail(400, {
				action: 'resetPassword',
				error: 'New password must be at least 8 characters.'
			});
		}

		try {
			await teamStore.resetUserPassword(actor, params.userId, newPassword);
			return {
				action: 'resetPassword',
				success: 'Password reset and active sessions revoked.'
			};
		} catch (err) {
			return mapActionError('resetPassword', err);
		}
	},

	toggleActive: async ({ locals, params, request }) => {
		const ctx = requirePermission(locals, 'team', 'editStaff');
		const actor = toStoreActor(ctx.user);
		const formData = await request.formData();
		const nextActive = String(formData.get('active') ?? '') === 'true';

		try {
			const updated = await teamStore.setUserActive(actor, params.userId, nextActive);
			return {
				action: 'toggleActive',
				success: `${updated.name} has been ${nextActive ? 'reactivated' : 'deactivated'}.`
			};
		} catch (err) {
			return mapActionError('toggleActive', err);
		}
	},

	deleteUser: async ({ locals, params }) => {
		const ctx = requireRole(locals, 'admin');
		const actor = toStoreActor(ctx.user);

		try {
			await teamStore.deleteUser(actor, params.userId);
		} catch (err) {
			return mapActionError('deleteUser', err);
		}
		redirect(303, '/team');
	}
};
