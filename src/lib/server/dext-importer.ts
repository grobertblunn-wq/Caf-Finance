import { inflateRawSync } from 'node:zlib';
import { parse } from 'csv-parse/sync';

export interface DextCsvRow {
	dextDocumentId: string;
	supplierName: string;
	invoiceNumber: string;
	invoiceDate: string | null;
	dueDate: string | null;
	netGbp: number;
	vatGbp: number;
	grossGbp: number;
	category: string;
	description: string;
	fileNameHint: string;
	isCreditNote: boolean;
}

export interface ExtractedZipFile {
	fileName: string;
	baseName: string;
	mimeType: string;
	buffer: Buffer;
}

function parseGbp(raw: unknown): number {
	if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
	if (typeof raw !== 'string') return 0;
	const cleaned = raw.replace(/[£$,\s]/g, '').replace(/^\((.+)\)$/, '-$1');
	const n = Number.parseFloat(cleaned);
	return Number.isFinite(n) ? n : 0;
}

function parseFlexibleDate(raw: unknown): string | null {
	if (typeof raw !== 'string') return null;
	const s = raw.trim();
	if (!s) return null;
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
	// UK DD/MM/YYYY or DD-MM-YYYY
	const uk = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
	if (uk) {
		const dd = uk[1].padStart(2, '0');
		const mm = uk[2].padStart(2, '0');
		return `${uk[3]}-${mm}-${dd}`;
	}
	const parsed = new Date(s);
	if (!Number.isNaN(parsed.getTime())) {
		return parsed.toISOString().slice(0, 10);
	}
	return null;
}

function pickColumn(row: Record<string, string>, candidates: string[]): string {
	const entries = Object.entries(row);
	for (const candidate of candidates) {
		const target = candidate.toLowerCase();
		const found = entries.find(([k]) => k.trim().toLowerCase() === target);
		if (found && found[1] !== undefined && String(found[1]).trim() !== '') {
			return String(found[1]).trim();
		}
	}
	for (const candidate of candidates) {
		const target = candidate.toLowerCase();
		const found = entries.find(([k]) => k.trim().toLowerCase().includes(target));
		if (found && found[1] !== undefined && String(found[1]).trim() !== '') {
			return String(found[1]).trim();
		}
	}
	return '';
}

export function parseDextCsv(csvText: string): DextCsvRow[] {
	const records = parse(csvText, {
		columns: true,
		skip_empty_lines: true,
		bom: true,
		relax_column_count: true,
		trim: true
	}) as Record<string, string>[];

	const results: DextCsvRow[] = [];
	for (const row of records) {
		const supplierName = pickColumn(row, ['Supplier', 'Vendor', 'Merchant', 'Contact', 'Payee']);
		const invoiceDate = parseFlexibleDate(
			pickColumn(row, ['Date', 'Invoice Date', 'Document Date', 'Issue Date'])
		);
		const dueDate = parseFlexibleDate(pickColumn(row, ['Due Date', 'Payment Due']));
		const invoiceNumber = pickColumn(row, [
			'Invoice Number',
			'Invoice #',
			'Document Reference',
			'Reference',
			'Ref'
		]);
		const dextDocumentId = pickColumn(row, ['ID', 'Document ID', 'Item ID', 'Dext ID']);
		const category = pickColumn(row, ['Category', 'Nominal Code', 'Account', 'Type']);
		const description = pickColumn(row, ['Description', 'Notes', 'Memo']);
		const fileNameHint = pickColumn(row, ['File Name', 'Filename', 'Image', 'Document URL']);

		let grossGbp = parseGbp(pickColumn(row, ['Total', 'Total Amount', 'Gross', 'Gross Amount', 'Amount']));
		let vatGbp = parseGbp(pickColumn(row, ['Tax', 'VAT', 'Tax Amount', 'VAT Amount']));
		let netGbp = parseGbp(pickColumn(row, ['Net', 'Net Amount', 'Subtotal', 'Sub Total']));

		if (netGbp === 0 && grossGbp !== 0) {
			netGbp = Number((grossGbp - vatGbp).toFixed(2));
		}
		if (grossGbp === 0 && netGbp !== 0) {
			grossGbp = Number((netGbp + vatGbp).toFixed(2));
		}

		const docType = pickColumn(row, ['Document Type', 'Type']).toLowerCase();
		const isCreditNote = docType.includes('credit') || grossGbp < 0 || netGbp < 0;

		if (!supplierName && grossGbp === 0 && !invoiceNumber) continue;

		results.push({
			dextDocumentId,
			supplierName: supplierName || 'Unknown Supplier',
			invoiceNumber,
			invoiceDate,
			dueDate,
			netGbp: Math.abs(netGbp),
			vatGbp: Math.abs(vatGbp),
			grossGbp: Math.abs(grossGbp),
			category,
			description,
			fileNameHint,
			isCreditNote
		});
	}

	return results;
}

function guessMimeType(fileName: string): string {
	const lower = fileName.toLowerCase();
	if (lower.endsWith('.pdf')) return 'application/pdf';
	if (lower.endsWith('.png')) return 'image/png';
	if (lower.endsWith('.webp')) return 'image/webp';
	if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
	return 'application/octet-stream';
}

/**
 * Lightweight zero-dependency ZIP archive extractor (supports Store=0 and Deflate=8).
 * Reads the Central Directory so data-descriptor entries (common in Dext ZIPs) work reliably.
 */
export function extractFilesFromZip(zipBuffer: Buffer): ExtractedZipFile[] {
	const files: ExtractedZipFile[] = [];
	const EOCD_SIG = 0x06054b50;
	const CD_SIG = 0x02014b50;
	const LFH_SIG = 0x04034b50;

	let eocdOffset = -1;
	const minOffset = Math.max(0, zipBuffer.length - 65557);
	for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
		if (zipBuffer.readUInt32LE(i) === EOCD_SIG) {
			eocdOffset = i;
			break;
		}
	}
	if (eocdOffset < 0) return files;

	const cdEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
	const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

	let cursor = cdOffset;
	for (let idx = 0; idx < cdEntries && cursor + 46 <= zipBuffer.length; idx++) {
		if (zipBuffer.readUInt32LE(cursor) !== CD_SIG) break;
		const method = zipBuffer.readUInt16LE(cursor + 10);
		const compSize = zipBuffer.readUInt32LE(cursor + 20);
		const nameLen = zipBuffer.readUInt16LE(cursor + 28);
		const extraLen = zipBuffer.readUInt16LE(cursor + 30);
		const commentLen = zipBuffer.readUInt16LE(cursor + 32);
		const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

		const fileName = zipBuffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
		cursor += 46 + nameLen + extraLen + commentLen;

		if (fileName.endsWith('/') || fileName.startsWith('__MACOSX/')) continue;
		const baseName = fileName.split('/').pop() ?? fileName;
		if (baseName.startsWith('.')) continue;

		if (localHeaderOffset + 30 > zipBuffer.length) continue;
		if (zipBuffer.readUInt32LE(localHeaderOffset) !== LFH_SIG) continue;
		const lfhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
		const lfhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
		const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
		const compressed = zipBuffer.subarray(dataStart, dataStart + compSize);

		try {
			let data: Buffer | null = null;
			if (method === 0) {
				data = Buffer.from(compressed);
			} else if (method === 8) {
				data = inflateRawSync(compressed);
			}
			if (data && data.length > 0) {
				const mimeType = guessMimeType(baseName);
				if (mimeType !== 'application/octet-stream') {
					files.push({ fileName, baseName, mimeType, buffer: data });
				}
			}
		} catch {
			// Skip corrupt/unsupported archive entry
		}
	}

	return files;
}

export function matchDextFileToRow(
	row: DextCsvRow,
	zipFiles: readonly ExtractedZipFile[]
): ExtractedZipFile | null {
	const docId = row.dextDocumentId.trim().toLowerCase();
	const invNum = row.invoiceNumber.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
	const hint = row.fileNameHint.trim().toLowerCase();

	if (hint) {
		const byHint = zipFiles.find(
			(f) => f.baseName.toLowerCase() === hint || f.fileName.toLowerCase().endsWith(hint)
		);
		if (byHint) return byHint;
	}
	if (docId) {
		const byId = zipFiles.find((f) => f.baseName.toLowerCase().includes(docId));
		if (byId) return byId;
	}
	if (invNum && invNum.length >= 4) {
		const byInv = zipFiles.find((f) =>
			f.baseName.toLowerCase().replace(/[^a-z0-9]/g, '').includes(invNum)
		);
		if (byInv) return byInv;
	}
	return null;
}
