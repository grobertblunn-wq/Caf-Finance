// @playbook-module statement-ingestion@1.2.0 sha256:93820b099df760b72d5eb78e8b06a292bf24e083dd9f6ca5316c6e5edd3e98bb — canonical source: playbook/modules/statement-ingestion
/**
 * Redacts PII and financial account identifiers from statement text before logging or
 * displaying diagnostic snippets to users/support.
 * Masks IBANs, 16-digit card numbers, UK sort codes, 8-digit account numbers, UK postcodes,
 * email addresses, and currency values while preserving structural header words.
 */
export function redactStatementDiagnostic(rawText: string, maxChars = 240): string {
	if (!rawText) return '';
	const collapsed = rawText.replace(/\s+/g, ' ').trim();
	const redacted = collapsed
		// IBAN (e.g. GB53SRLG60837112345678 or spaced 15-34 alphanumeric chars)
		.replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{4}(?:\s?[0-9A-Z]){7,26}\b/g, '[REDACTED-IBAN]')
		// 13-19 digit PAN / card numbers
		.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED-PAN]')
		// UK sort codes 12-34-56
		.replace(/\b\d{2}-\d{2}-\d{2}\b/g, 'XX-XX-XX')
		// 8-digit UK account numbers
		.replace(/\b\d{8}\b/g, 'XXXXXXXX')
		// Email addresses
		.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED-EMAIL]')
		// UK postcodes (e.g. SW1A 1AA, EH1 2NG)
		.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s+\d[A-Z]{2}\b/gi, '[REDACTED-POSTCODE]')
		// Currency figures (£1,234.56 -> £X.XX)
		.replace(/£\s*[\d,]+\.\d{2}/g, '£X.XX');

	return redacted.length > maxChars ? `${redacted.slice(0, maxChars)}...` : redacted;
}
