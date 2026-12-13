/**
 * ESLint plugin enforcing WCAG 3 / APCA (Accessible Perceptual Contrast Algorithm)
 * on Tailwind CSS `bg-*` + `text-*` class pairings using Spill The Beans theme tokens
 * from `src/app.css`.
 */

/** @type {Record<string, string>} */
export const TAILWIND_THEME_COLORS = {
	white: '#ffffff',
	black: '#000000',

	// Spill The Beans Deep Espresso-Pine & Botanical Sage tokens (src/app.css)
	'pine-dark': '#17231e',
	'pine-mid': '#23372f',
	'pine-light': '#2e4a3e',
	'table-head': '#1c2b25',

	'sage-accent': '#2e6f56',
	'sage-hover': '#235844',
	'sage-bright': '#4a9477',
	'sage-muted': '#3e6b58',

	'mint-soft': '#c9e0d3',
	'mint-mid': '#b4dec9',
	'mint-light': '#d7efe3',

	canvas: '#f2f6f4',
	'surface-subtle': '#f4f8f6',
	'surface-tint': '#eaf2ee',
	'surface-banner': '#ddece4',

	'border-sage': '#d5e2dc',
	'border-strong': '#bacdc4',
	'border-accent': '#7bb59d',

	'ink-primary': '#17221d',
	'ink-muted': '#4c6158',
	'ink-light': '#748a80',

	// Semantic status colors
	'status-pass': '#147852',
	'status-pass-soft': '#e6f5ee',
	'status-danger': '#c0322b',
	'status-danger-soft': '#fcebec',
	'status-warn': '#b86e08',
	'status-warn-soft': '#fef4e2',
	'status-info': '#225e8a',
	'status-info-soft': '#e8f2fa',
	'cell-editable': '#eef5ff',

	// shadcn-svelte aliases (light mode :root)
	background: '#f2f6f4',
	foreground: '#17221d',
	card: '#ffffff',
	'card-foreground': '#17221d',
	popover: '#ffffff',
	'popover-foreground': '#17221d',
	primary: '#2e6f56',
	'primary-foreground': '#ffffff',
	secondary: '#eaf2ee',
	'secondary-foreground': '#17231e',
	muted: '#f4f8f6',
	'muted-foreground': '#4c6158',
	accent: '#eaf2ee',
	'accent-foreground': '#17231e',
	destructive: '#c0322b',
	'destructive-foreground': '#ffffff'
};

const SVG_GRAPHIC_TAGS = new Set([
	'svg',
	'path',
	'circle',
	'rect',
	'line',
	'polyline',
	'polygon',
	'ellipse',
	'use'
]);

/**
 * Parse `#rrggbb` or `#rgb` into `[r, g, b]` 0..255.
 * @param {string} hex
 * @returns {[number, number, number] | null}
 */
function parseHex(hex) {
	const clean = hex.trim().replace(/^#/, '');
	if (clean.length === 3) {
		const r = parseInt(clean[0] + clean[0], 16);
		const g = parseInt(clean[1] + clean[1], 16);
		const b = parseInt(clean[2] + clean[2], 16);
		return Number.isNaN(r + g + b) ? null : [r, g, b];
	}
	if (clean.length === 6) {
		const r = parseInt(clean.slice(0, 2), 16);
		const g = parseInt(clean.slice(2, 4), 16);
		const b = parseInt(clean.slice(4, 6), 16);
		return Number.isNaN(r + g + b) ? null : [r, g, b];
	}
	return null;
}

/**
 * Composite foreground `[r, g, b]` with alpha `a` (0..1) over background `[br, bg, bb]`.
 * @param {[number, number, number]} fg
 * @param {number} alpha
 * @param {[number, number, number]} bg
 * @returns {string}
 */
function blendOverRgb(fg, alpha, bg) {
	const r = Math.round(fg[0] * alpha + bg[0] * (1 - alpha));
	const g = Math.round(fg[1] * alpha + bg[1] * (1 - alpha));
	const b = Math.round(fg[2] * alpha + bg[2] * (1 - alpha));
	return (
		'#' +
		[r, g, b]
			.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
			.join('')
	);
}

/**
 * Compute sRGB luminance Y for APCA (SAPC 0.0.98G-4g constants).
 * @param {string} hex
 * @returns {number}
 */
function sRGBtoY(hex) {
	const rgb = parseHex(hex);
	if (!rgb) return 0;
	const [r8, g8, b8] = rgb;
	const r = (r8 / 255) ** 2.4;
	const g = (g8 / 255) ** 2.4;
	const b = (b8 / 255) ** 2.4;
	let y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
	if (y < 0.022) {
		y += (0.022 - y) ** 1.414;
	}
	return y;
}

/**
 * Calculate WCAG 3 APCA contrast value `Lc` between text hex and background hex.
 * Positive `Lc` = dark text on light background; negative `Lc` = light text on dark background.
 * @param {string} fgHex
 * @param {string} bgHex
 * @returns {number}
 */
export function calcAPCA(fgHex, bgHex) {
	const Ytxt = sRGBtoY(fgHex);
	const Ybg = sRGBtoY(bgHex);

	if (Math.abs(Ybg - Ytxt) < 0.0005) return 0;

	const normBG = 0.56;
	const normTXT = 0.57;
	const revBG = 0.65;
	const revTXT = 0.62;
	const scaleBoW = 1.14;
	const scaleWoB = 1.14;
	const loConOffset = 0.027;
	const loClip = 0.1;

	let outputContrast;
	if (Ybg > Ytxt) {
		const SAPC = (Ybg ** normBG - Ytxt ** normTXT) * scaleBoW;
		outputContrast = SAPC < loClip ? 0 : SAPC - loConOffset;
	} else {
		const SAPC = (Ybg ** revBG - Ytxt ** revTXT) * scaleWoB;
		outputContrast = SAPC > -loClip ? 0 : SAPC + loConOffset;
	}
	return Math.round(outputContrast * 1000) / 10;
}

/**
 * Resolve a Tailwind color part like `status-danger`, `status-warn-soft/50`, or `[#17231e]`.
 * @param {string} colorExpr
 * @returns {{ hex: string; alpha: number } | null}
 */
function resolveColorExpr(colorExpr) {
	const [namePart, alphaPart] = colorExpr.split('/');
	let hex = null;

	const arbMatch = namePart.match(/^\[(#[0-9a-fA-F]{3,6})\]$/);
	if (arbMatch) {
		hex = arbMatch[1];
	} else if (Object.prototype.hasOwnProperty.call(TAILWIND_THEME_COLORS, namePart)) {
		hex = TAILWIND_THEME_COLORS[namePart];
	}

	if (!hex) return null;

	let alpha = 1;
	if (alphaPart !== undefined) {
		const parsed = Number(alphaPart);
		if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return null;
		alpha = parsed / 100;
	}

	return { hex, alpha };
}

/**
 * Resolve a background color change from a token list against a parent background hex.
 * Handles solid/translucent `bg-*` as well as `bg-gradient-to-*`/`bg-linear-to-*` + `from-*`.
 * @param {string[]} tokens
 * @param {string} parentBgHex
 * @returns {{ token: string; hex: string } | null}
 */
function resolveBaseBackgroundFromTokens(tokens, parentBgHex) {
	/** @type {{ token: string; hex: string } | null} */
	let found = null;
	let hasGradient = false;
	/** @type {{ token: string; resolved: { hex: string; alpha: number } } | null} */
	let fromStop = null;
	const parentRgb = parseHex(parentBgHex) ?? [255, 255, 255];

	for (const raw of tokens) {
		const token = raw.trim();
		if (!token || token.includes(':')) continue;

		if (token.startsWith('bg-gradient-to-') || token.startsWith('bg-linear-to-')) {
			hasGradient = true;
			continue;
		}
		if (token.startsWith('from-')) {
			const res = resolveColorExpr(token.slice(5));
			if (res) fromStop = { token, resolved: res };
			continue;
		}
		if (token.startsWith('bg-')) {
			const res = resolveColorExpr(token.slice(3));
			if (!res) continue;
			const effectiveHex =
				res.alpha < 1
					? blendOverRgb(parseHex(res.hex) ?? parentRgb, res.alpha, parentRgb)
					: res.hex;
			found = { token, hex: effectiveHex };
		}
	}

	if (!found && hasGradient && fromStop) {
		const effectiveHex =
			fromStop.resolved.alpha < 1
				? blendOverRgb(
						parseHex(fromStop.resolved.hex) ?? parentRgb,
						fromStop.resolved.alpha,
						parentRgb
					)
				: fromStop.resolved.hex;
		return { token: fromStop.token, hex: effectiveHex };
	}

	return found;
}

/**
 * Extract unconditional base tokens (static `SvelteLiteral` parts + unconditional string args in `cn(...)`/`clsx(...)`)
 * from a `SvelteAttribute` (`class`) node.
 * @param {any} attrNode
 * @returns {{ staticTokens: string[]; unconditionalTokens: string[]; conditionalLiterals: Array<{ value: string; node: any }> }}
 */
function parseClassAttribute(attrNode) {
	/** @type {string[]} */
	const staticTokens = [];
	/** @type {string[]} */
	const unconditionalTokens = [];
	/** @type {Array<{ value: string; node: any }>} */
	const conditionalLiterals = [];

	/**
	 * @param {any} expr
	 */
	function visitDynamicExpr(expr) {
		if (!expr || typeof expr !== 'object') return;
		if (
			expr.type === 'CallExpression' &&
			expr.callee?.type === 'Identifier' &&
			(expr.callee.name === 'cn' || expr.callee.name === 'clsx')
		) {
			for (const arg of expr.arguments ?? []) {
				if (arg?.type === 'Literal' && typeof arg.value === 'string') {
					unconditionalTokens.push(...arg.value.split(/\s+/).filter(Boolean));
				} else {
					collectExpressionStringLiterals(arg, conditionalLiterals);
				}
			}
			return;
		}
		collectExpressionStringLiterals(expr, conditionalLiterals);
	}

	for (const part of attrNode?.value ?? []) {
		if (part.type === 'SvelteLiteral') {
			staticTokens.push(...String(part.value).split(/\s+/).filter(Boolean));
		} else if (part.type === 'SvelteMustacheTag') {
			visitDynamicExpr(part.expression);
		}
	}

	return { staticTokens, unconditionalTokens, conditionalLiterals };
}

/**
 * Walk `SvelteElement` ancestors of a `SvelteAttribute` from outermost to innermost
 * and compute the inherited background hex color (starting from `#ffffff` canvas/card root).
 * @param {any} attrNode
 * @returns {{ token: string; hex: string }}
 */
function resolveAncestorBackground(attrNode) {
	/** @type {any[]} */
	const ancestors = [];
	let cur = attrNode?.parent?.parent?.parent; // skip own SvelteStartTag -> own SvelteElement -> parent
	while (cur) {
		if (cur.type === 'SvelteElement') {
			ancestors.push(cur);
		}
		cur = cur.parent;
	}
	ancestors.reverse();

	let current = { token: 'inherited(#ffffff)', hex: '#ffffff' };

	for (const el of ancestors) {
		const attrs = el.startTag?.attributes ?? [];
		const classAttr = attrs.find(
			(/** @type {any} */ a) => a.type === 'SvelteAttribute' && a.key?.name === 'class'
		);
		if (!classAttr) continue;
		const { staticTokens, unconditionalTokens } = parseClassAttribute(classAttr);
		const bg = resolveBaseBackgroundFromTokens(
			[...staticTokens, ...unconditionalTokens],
			current.hex
		);
		if (bg) {
			current = bg;
		}
	}

	return current;
}

/**
 * Determine whether a `SvelteElement` is a graphical SVG element, a self-closing icon-only
 * component without text children, or `sr-only`.
 * @param {any} attrNode
 * @param {string[]} tokens
 * @returns {boolean}
 */
function shouldSkipInheritedBgCheck(attrNode, tokens) {
	if (tokens.some((t) => t === 'sr-only' || t.endsWith(':sr-only'))) return true;

	const el = attrNode?.parent?.parent;
	if (!el || el.type !== 'SvelteElement') return false;

	if (el.kind === 'html') {
		const tagName = String(el.name?.name ?? '').toLowerCase();
		if (SVG_GRAPHIC_TAGS.has(tagName)) return true;
	}

	if (el.kind === 'component') {
		const children = el.children ?? [];
		if (children.length === 0) return true;
	}

	return false;
}

/**
 * Parse a list of Tailwind class tokens grouped by state variant prefix (`""`, `"hover"`, etc.).
 * Composites translucent `bg-*` against `inheritedBg.hex` and optionally evaluates `text-*`
 * against `inheritedBg` when no explicit `bg-*` exists on the element itself.
 * @param {string[]} tokens
 * @param {{ token: string; hex: string }} inheritedBg
 * @param {boolean} checkAgainstInheritedBg
 */
function extractColorPairsByVariant(tokens, inheritedBg, checkAgainstInheritedBg) {
	/** @type {Map<string, { bg?: { token: string; hex: string }, text?: { token: string; hex: string; alpha: number }, from?: { token: string; hex: string; alpha: number }, hasGrad?: boolean }>} */
	const byVariant = new Map();
	const inheritedRgb = parseHex(inheritedBg.hex) ?? [255, 255, 255];

	for (const raw of tokens) {
		const token = raw.trim();
		if (!token) continue;

		const parts = token.split(':');
		const base = parts[parts.length - 1];
		const variant = parts.slice(0, -1).join(':');

		// Ignore placeholder, dark-mode overrides, and SVG-child icon color selectors
		if (
			variant === 'placeholder' ||
			parts.includes('placeholder') ||
			parts.includes('selection') ||
			parts.includes('dark') ||
			parts.some((p) => p.includes('svg'))
		) {
			continue;
		}

		if (base.startsWith('bg-gradient-to-') || base.startsWith('bg-linear-to-')) {
			const entry = byVariant.get(variant) ?? {};
			entry.hasGrad = true;
			byVariant.set(variant, entry);
			continue;
		}

		if (base.startsWith('from-')) {
			const resolved = resolveColorExpr(base.slice(5));
			if (!resolved) continue;
			const entry = byVariant.get(variant) ?? {};
			entry.from = { token, hex: resolved.hex, alpha: resolved.alpha };
			byVariant.set(variant, entry);
			continue;
		}

		if (base.startsWith('bg-')) {
			const resolved = resolveColorExpr(base.slice(3));
			if (!resolved) continue;
			const effectiveHex =
				resolved.alpha < 1
					? blendOverRgb(parseHex(resolved.hex) ?? inheritedRgb, resolved.alpha, inheritedRgb)
					: resolved.hex;
			const entry = byVariant.get(variant) ?? {};
			entry.bg = { token, hex: effectiveHex };
			byVariant.set(variant, entry);
		} else if (base.startsWith('text-')) {
			const resolved = resolveColorExpr(base.slice(5));
			if (!resolved) continue;
			const entry = byVariant.get(variant) ?? {};
			entry.text = { token, hex: resolved.hex, alpha: resolved.alpha };
			byVariant.set(variant, entry);
		}
	}

	const baseEntry = byVariant.get('') ?? {};
	if (!baseEntry.bg && baseEntry.hasGrad && baseEntry.from) {
		const effectiveHex =
			baseEntry.from.alpha < 1
				? blendOverRgb(
						parseHex(baseEntry.from.hex) ?? inheritedRgb,
						baseEntry.from.alpha,
						inheritedRgb
					)
				: baseEntry.from.hex;
		baseEntry.bg = { token: baseEntry.from.token, hex: effectiveHex };
		byVariant.set('', baseEntry);
	}

	/** @type {Array<{ variant: string; bgToken: string; bgHex: string; textToken: string; fgHex: string }>} */
	const pairs = [];

	for (const [variant, entry] of byVariant.entries()) {
		if (!entry.bg && entry.hasGrad && entry.from) {
			const effectiveHex =
				entry.from.alpha < 1
					? blendOverRgb(parseHex(entry.from.hex) ?? inheritedRgb, entry.from.alpha, inheritedRgb)
					: entry.from.hex;
			entry.bg = { token: entry.from.token, hex: effectiveHex };
		}

		const explicitBg = entry.bg ?? (variant ? baseEntry.bg : undefined);
		const bg = explicitBg ?? (checkAgainstInheritedBg ? inheritedBg : undefined);
		const text = entry.text ?? (variant ? baseEntry.text : undefined);
		if (!bg || !text) continue;
		if (variant && !entry.bg && !entry.text) continue;

		let fgHex = text.hex;
		if (text.alpha < 1) {
			const fgRgb = parseHex(text.hex);
			const bgRgb = parseHex(bg.hex);
			if (fgRgb && bgRgb) {
				fgHex = blendOverRgb(fgRgb, text.alpha, bgRgb);
			}
		}

		pairs.push({
			variant,
			bgToken: bg.token,
			bgHex: bg.hex,
			textToken: text.token,
			fgHex
		});
	}

	return pairs;
}

/**
 * Determine required APCA contrast (`|Lc| >= 75` for normal/small text, `>= 60` for `text-lg+` headings).
 * @param {string[]} tokens
 * @param {number} defaultMinLc
 */
function requiredLcForTokens(tokens, defaultMinLc) {
	const hasLargeBoldText = tokens.some((t) => {
		const base = t.split(':').pop() ?? '';
		return (
			base === 'text-lg' ||
			base === 'text-xl' ||
			base === 'text-2xl' ||
			base === 'text-3xl' ||
			base === 'text-4xl'
		);
	});
	if (hasLargeBoldText) return Math.min(defaultMinLc, 60);
	return defaultMinLc;
}

/**
 * Recursively collect all string `Literal` nodes inside an AST expression.
 * @param {any} node
 * @param {Array<{ value: string; node: any }>} out
 */
function collectExpressionStringLiterals(node, out) {
	if (!node || typeof node !== 'object') return;
	if (node.type === 'Literal' && typeof node.value === 'string') {
		out.push({ value: node.value, node });
		return;
	}
	if (node.type === 'TemplateLiteral') {
		for (const q of node.quasis ?? []) {
			if (q?.value?.raw) out.push({ value: q.value.raw, node: q });
		}
		for (const expr of node.expressions ?? []) {
			collectExpressionStringLiterals(expr, out);
		}
		return;
	}
	for (const key of Object.keys(node)) {
		if (key === 'parent' || key === 'loc' || key === 'range') continue;
		const child = node[key];
		if (Array.isArray(child)) {
			for (const item of child) collectExpressionStringLiterals(item, out);
		} else if (child && typeof child === 'object' && typeof child.type === 'string') {
			collectExpressionStringLiterals(child, out);
		}
	}
}

/** @type {import('eslint').Rule.RuleModule} */
const apcaContrastRule = {
	meta: {
		type: 'problem',
		docs: {
			description: 'Enforce WCAG 3 APCA minimum perceptual contrast on Tailwind bg-* + text-* pairs'
		},
		schema: [
			{
				type: 'object',
				properties: {
					minLc: { type: 'number', minimum: 30, maximum: 105 }
				},
				additionalProperties: false
			}
		],
		messages: {
			lowContrast:
				'WCAG 3 APCA contrast too low: "{{textToken}}" ({{fgHex}}) on "{{bgToken}}" ({{bgHex}}) gives |Lc|={{absLc}} (required >= {{requiredLc}}). Use high-contrast text-ink-primary (#17221d) on light/soft surfaces or white on dark pine/sage.'
		}
	},

	create(context) {
		const options = context.options[0] ?? {};
		const defaultMinLc = typeof options.minLc === 'number' ? options.minLc : 75;

		/**
		 * @param {string[]} tokens
		 * @param {any} reportNode
		 * @param {{ token: string; hex: string }} inheritedBg
		 * @param {boolean} checkAgainstInheritedBg
		 */
		function checkTokens(tokens, reportNode, inheritedBg, checkAgainstInheritedBg) {
			const requiredLc = requiredLcForTokens(tokens, defaultMinLc);
			const pairs = extractColorPairsByVariant(tokens, inheritedBg, checkAgainstInheritedBg);
			for (const pair of pairs) {
				const lc = calcAPCA(pair.fgHex, pair.bgHex);
				const absLc = Math.round(Math.abs(lc) * 10) / 10;
				if (absLc < requiredLc) {
					context.report({
						node: reportNode,
						messageId: 'lowContrast',
						data: {
							textToken: pair.textToken,
							fgHex: pair.fgHex,
							bgToken: pair.bgToken,
							bgHex: pair.bgHex,
							absLc: String(absLc),
							requiredLc: String(requiredLc)
						}
					});
				}
			}
		}

		const defaultRootBg = { token: 'canvas(#ffffff)', hex: '#ffffff' };

		return {
			/** @param {any} node */
			SvelteAttribute(node) {
				if (!node.key || node.key.name !== 'class') return;

				const { staticTokens, unconditionalTokens, conditionalLiterals } =
					parseClassAttribute(node);
				const baseTokens = [...staticTokens, ...unconditionalTokens];
				const inheritedBg = resolveAncestorBackground(node);
				const skipInherited = shouldSkipInheritedBgCheck(node, baseTokens);

				if (baseTokens.length > 0) {
					checkTokens(baseTokens, node, inheritedBg, !skipInherited);
				}

				for (const dyn of conditionalLiterals) {
					const dynTokens = dyn.value.split(/\s+/).filter(Boolean);
					if (dynTokens.length === 0) continue;
					const combined = [...baseTokens, ...dynTokens];
					const skipDynInherited = shouldSkipInheritedBgCheck(node, combined);
					checkTokens(combined, dyn.node, inheritedBg, !skipDynInherited);
				}
			},

			// Also catch helper class maps / conditional strings inside <script> or .ts files
			/** @param {any} node */
			Literal(node) {
				if (typeof node.value !== 'string') return;
				let p = node.parent;
				while (p) {
					if (p.type === 'SvelteAttribute' && p.key?.name === 'class') return;
					p = p.parent;
				}
				const tokens = node.value.split(/\s+/).filter(Boolean);
				if (tokens.length < 2) return;
				checkTokens(tokens, node, defaultRootBg, false);
			}
		};
	}
};

/** @type {import('eslint').ESLint.Plugin} */
const wcag3Plugin = {
	rules: {
		'apca-contrast': apcaContrastRule
	}
};

export default wcag3Plugin;
