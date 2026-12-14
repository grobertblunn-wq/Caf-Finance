import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { InspectionPointDef, TutorialStepDef } from '../src/lib/domain/tasks';
import * as schema from '../src/lib/server/db/schema';
import { resolvePostgresSsl } from '../src/lib/server/db/ssl';

const dbUrl = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!dbUrl) {
	throw new Error('Missing DIRECT_URL or DATABASE_URL in .env');
}

const pgClient = postgres(dbUrl, { ssl: resolvePostgresSsl(dbUrl), max: 3 });
const db = drizzle(pgClient, { schema });

interface TemplateEnrichment {
	title: string;
	category: string;
	frequency: 'per_shift' | 'daily' | 'weekly' | 'monthly';
	checkType: 'pass_fail' | 'numeric' | 'checklist' | 'cold_storage';
	unitLabel?: string;
	targetMin?: string | null;
	targetMax?: string | null;
	checklistItems?: string[];
	inspectionMode: 'adaptive' | 'always' | 'none';
	inspectionPoints: InspectionPointDef[];
	quickNotes: string[];
	tutorialSteps: TutorialStepDef[];
}

const TEMPLATE_ENRICHMENTS: TemplateEnrichment[] = [
	{
		title: 'Opening Safety & Readiness Checklist',
		category: 'Opening & Closing',
		frequency: 'daily',
		checkType: 'checklist',
		inspectionMode: 'adaptive',
		inspectionPoints: [
			{ id: 'pt-1', label: 'Fire exits & walkways completely clear', required: true },
			{ id: 'pt-2', label: 'Handwash sink stocked with soap, hot water & towels', required: true },
			{ id: 'pt-3', label: 'Fresh sanitiser bottles mixed & spray-tested', required: true },
			{ id: 'pt-4', label: 'Morning fridge temps logged before service', required: true }
		],
		quickNotes: [
			'All areas ready before doors open',
			'Sanitiser refreshed',
			'Handwash sink restocked',
			'Maintenance note flagged'
		],
		tutorialSteps: [
			{
				title: 'Walk the floor & unlock exits first',
				body: 'Unlock all fire exits, switch on extraction and lighting, and verify there are no spills, trip hazards, or overnight pest signs.',
				tip: 'Never prop a fire door open or block exit routes with deliveries.',
				icon: 'shield'
			},
			{
				title: 'Prep handwash & sanitising stations',
				body: 'Check hot water at the handwash sink, top up antibacterial soap and paper towels, and mix fresh food-safe sanitiser.',
				tip: 'Use blue paper roll for surfaces and keep raw/allergen cloths strictly separate.',
				icon: 'sparkles'
			},
			{
				title: 'Check cold storage & espresso setup',
				body: 'Confirm all fridges and freezers are within range (0–5°C chilled, ≤−18°C frozen) and record AM temps before opening.',
				tip: 'If any fridge reads above 5°C, check the door seal and log a corrective note immediately.',
				icon: 'thermometer'
			}
		]
	},
	{
		title: 'Closing Sanitise & Lock-Up Checklist',
		category: 'Opening & Closing',
		frequency: 'daily',
		checkType: 'checklist',
		inspectionMode: 'adaptive',
		inspectionPoints: [
			{ id: 'pt-1', label: 'All food covered, dated & stored off the floor', required: true },
			{ id: 'pt-2', label: 'Prep benches, slicer & coffee station sanitised', required: true },
			{ id: 'pt-3', label: 'Bins emptied and fresh liners fitted', required: true },
			{ id: 'pt-4', label: 'Till cashed up, appliances off & doors locked', required: true }
		],
		quickNotes: [
			'Clean close — ready for morning shift',
			'Stock dated & rotated FIFO',
			'Bins emptied & washed',
			'Left note for AM opener'
		],
		tutorialSteps: [
			{
				title: 'Wrap, date & chill remaining stock',
				body: 'Cover every open ingredient, apply clear day-dot labels, and return chilled items promptly to the fridges using FIFO rotation.',
				tip: 'Discard any opened items past their shelf-life and record wastage in the WDB.',
				icon: 'clock'
			},
			{
				title: 'Two-stage clean & sanitise all surfaces',
				body: 'Wash prep counters, espresso steam wands, drip trays, and cutting boards with detergent, rinse, then sanitise with contact time.',
				tip: 'Pay extra attention to milk-pitcher areas and under coffee grinders.',
				icon: 'sparkles'
			},
			{
				title: 'Cash up till & scan Z-read receipt',
				body: 'Print the end-of-day Z-read slip from the till and use the Scan Z-Read Receipt button in this task to auto-fill today’s closing figures in the Weekly Day Book.',
				tip: 'Double-check card takings, cash banked, and any petty cash slips before saving.',
				icon: 'checklist'
			},
			{
				title: 'Empty waste & final lock-up sweep',
				body: 'Bag and remove all kitchen and FOH rubbish, sweep and mop floors, turn off non-essential equipment, and double-check back doors.',
				tip: 'Leave fridges and freezers powered on and verify PM temperatures are logged.',
				icon: 'shield'
			}
		]
	},
	{
		title: 'Probe Calibration (Ice Water Check)',
		category: 'Food Safety',
		frequency: 'weekly',
		checkType: 'numeric',
		unitLabel: '°C',
		targetMin: '-1.00',
		targetMax: '1.00',
		inspectionMode: 'always',
		inspectionPoints: [
			{ id: 'pt-1', label: 'Crushed ice + cold water slurry prepared properly', required: true },
			{ id: 'pt-2', label: 'Probe sanitised with probe wipe before and after', required: true },
			{ id: 'pt-3', label: 'Reading stabilised between −1.0°C and +1.0°C', required: true }
		],
		quickNotes: [
			'Calibrated spot-on at 0.0°C',
			'Probe wipes restocked',
			'Battery checked',
			'Swapped to backup probe'
		],
		tutorialSteps: [
			{
				title: 'Make a proper crushed-ice slurry',
				body: 'Fill a clean cup with crushed ice, then add just enough cold water so the ice is slushy—not floating at the top.',
				tip: 'Stir for 30 seconds so the water reaches true 0°C throughout the cup.',
				icon: 'thermometer'
			},
			{
				title: 'Sanitise & hold probe in the centre',
				body: 'Wipe the stem with a food-safe probe wipe, insert it into the centre of the ice slurry without touching the cup sides, and wait until the reading settles.',
				tip: 'Wait at least 15–20 seconds for the digital display to stop moving.',
				icon: 'clock'
			},
			{
				title: 'Check the −1.0°C to +1.0°C pass band',
				body: 'Enter the exact temperature. If it reads outside −1°C to +1°C, tag the probe out of service and switch to the spare calibrated probe.',
				tip: 'Always wipe the probe clean again before storing it in its protective case.',
				icon: 'shield'
			}
		]
	},
	{
		title: 'Weekly Deep Clean & Pest Inspection',
		category: 'Hygiene & Pest',
		frequency: 'weekly',
		checkType: 'checklist',
		checklistItems: [
			'Pull out under-counter units, sweep & mop behind equipment',
			'Scrub skirting boards, wall-floor junctions & flush drains',
			'Inspect dry store, door sweeps & waste area for pest signs',
			'Confirm fly screens & door seals are intact'
		],
		inspectionMode: 'adaptive',
		inspectionPoints: [
			{ id: 'pt-1', label: 'Behind fridges & benches clean with zero debris', required: true },
			{ id: 'pt-2', label: 'Drains flushed & grease traps odour-free', required: true },
			{ id: 'pt-3', label: 'Dry store & walls show zero droppings or gnaw marks', required: true },
			{ id: 'pt-4', label: 'Door sweeps & fly screens intact', required: true }
		],
		quickNotes: [
			'All clear — no pest signs',
			'Pest sign found — needs immediate callout',
			'Door seal or fly screen damaged',
			'Drain needs unblocking / treatment'
		],
		tutorialSteps: [
			{
				title: 'Pull out equipment & clear low shelves',
				body: 'Move light under-counter units forward, clear bottom dry-store shelves, and sweep away crumbs and dust behind equipment.',
				tip: 'Check behind fridge compressors where warm dust and debris collect.',
				icon: 'sparkles'
			},
			{
				title: 'Scrub floors, skirting & flush drains',
				body: 'Degrease and mop wall-floor junctions, skirting boards, and drain covers, then flush floor drains with hot water and sanitiser.',
				tip: 'Pay attention to corners around the dishwasher and bin area.',
				icon: 'checklist'
			},
			{
				title: 'Inspect for any pest activity or gaps',
				body: 'Shine a torch along wall edges, dry-goods bags, and back-door seals checking for droppings, chewed packaging, or gaps.',
				tip: 'If you spot any sign of pests or damaged seals, mark Fail and alert the manager immediately.',
				icon: 'shield'
			}
		]
	},
	{
		title: 'Clean Prep Fridge',
		category: 'Food Safety',
		frequency: 'daily',
		checkType: 'checklist',
		checklistItems: [
			'Move chilled food safely to backup fridge while cleaning',
			'Wash shelves, drawers & door seals with warm soapy water',
			'Sanitise interior walls, handles & wipe dry',
			'Restock with FIFO rotation & check all date labels'
		],
		inspectionMode: 'adaptive',
		inspectionPoints: [
			{ id: 'pt-1', label: 'Rubber door gaskets clean & mould-free', required: true },
			{ id: 'pt-2', label: 'Shelves & drip tray dry with zero spills', required: true },
			{ id: 'pt-3', label: 'All items covered, date-labelled & stored correctly', required: true },
			{ id: 'pt-4', label: 'Fridge back at 0–5°C after closing', required: true }
		],
		quickNotes: [
			'Gaskets & shelves spotless',
			'Expired items removed & logged',
			'Labels refreshed & FIFO checked',
			'Door seal needs replacement soon'
		],
		tutorialSteps: [
			{
				title: 'Keep food chilled while you clean',
				body: 'Work shelf by shelf or move high-risk dairy and sandwich fillings into the backup chiller so nothing sits in the warm kitchen.',
				tip: 'Never leave chilled food at room temperature for more than 15 minutes.',
				icon: 'thermometer'
			},
			{
				title: 'Clean seals, shelves & interior walls',
				body: 'Wipe crumb traps, pull back the rubber door gaskets to clean inside the folds, wash shelves, then apply food-safe sanitiser and dry with blue roll.',
				tip: 'Mould and milk residue love the bottom crease of the door seal—check it with your finger.',
				icon: 'sparkles'
			},
			{
				title: 'Restock FIFO & check date labels',
				body: 'Put newest stock at the back and oldest at the front, confirm every container has a lid and date dot, and check the fridge temp recovers to 0–5°C.',
				tip: 'Ready-to-eat foods always go above raw or unwashed produce.',
				icon: 'award'
			}
		]
	},
	{
		title: 'AM Fridge & Freezer Temps',
		category: 'Cold Storage',
		frequency: 'daily',
		checkType: 'cold_storage',
		inspectionMode: 'adaptive',
		inspectionPoints: [
			{ id: 'pt-1', label: 'All chillers 0–5°C and freezers ≤−18°C', required: true },
			{ id: 'pt-2', label: 'Any high reading has corrective action logged', required: true },
			{ id: 'pt-3', label: 'Door seals closing cleanly without frost build-up', required: true }
		],
		quickNotes: [
			'All units in range',
			'Fridge above 5°C — moved stock',
			'Door seal damaged',
			'Defrost / ice build-up spotted'
		],
		tutorialSteps: [
			{
				title: 'Check every fridge & freezer before opening',
				body: 'Read the digital display (or air probe) on each chiller and freezer before heavy door opening starts for morning service.',
				tip: 'Fridges must be 0–5°C (max 8°C limit); freezers should be −18°C or colder.',
				icon: 'thermometer'
			},
			{
				title: 'Act immediately on any high reading',
				body: 'If a unit reads warm, check the door seal, verify it is switched on, and move high-risk dairy/food into a compliant chiller.',
				tip: 'Log what you did right away so the manager gets alerted and EHO records stay complete.',
				icon: 'shield'
			},
			{
				title: 'Recheck in 30 minutes if needed',
				body: 'After restocking or closing a propped door, recheck the temperature 30 minutes later to confirm it pulled back down.',
				tip: 'Keep a spare digital probe handy if a built-in display looks off.',
				icon: 'clock'
			}
		]
	},
	{
		title: 'PM Fridge & Freezer Temps',
		category: 'Cold Storage',
		frequency: 'daily',
		checkType: 'cold_storage',
		inspectionMode: 'adaptive',
		inspectionPoints: [
			{ id: 'pt-1', label: 'All chillers 0–5°C and freezers ≤−18°C', required: true },
			{ id: 'pt-2', label: 'Any high reading has corrective action logged', required: true },
			{ id: 'pt-3', label: 'Doors firmly shut before lock-up', required: true }
		],
		quickNotes: [
			'All units in range for close',
			'Fridge above 5°C — moved stock',
			'Door seal damaged',
			'Defrost / ice build-up spotted'
		],
		tutorialSteps: [
			{
				title: 'Log closing temperatures after restocking',
				body: 'Wait 10–15 minutes after restocking milk and prep trays so doors are shut and readings reflect steady cabinet temperature.',
				tip: 'Never leave fridge doors ajar while cleaning the counter.',
				icon: 'thermometer'
			},
			{
				title: 'Spot-check seals & vents before lock-up',
				body: 'Confirm nothing is blocking internal airflow fans and that every door gasket seals completely all the way round.',
				tip: 'A split gasket or overloaded shelf overnight can spoil an entire fridge of dairy.',
				icon: 'shield'
			},
			{
				title: 'Flag any warm unit immediately',
				body: 'If any unit stays above 5°C, transfer high-risk stock to a working unit and log the issue so the manager is notified.',
				tip: 'Your closing reading protects overnight food safety.',
				icon: 'clock'
			}
		]
	},
	{
		title: 'Weekly Trading & Invoices Sign-Off',
		category: 'Finance & Admin',
		frequency: 'weekly',
		checkType: 'checklist',
		inspectionMode: 'adaptive',
		checklistItems: [
			'All 7 daily Z-read closing figures entered in Weekly Day Book',
			'All petty cash receipts scanned and logged in WDB Expenses',
			'All supplier delivery notes & invoices scanned into Goods Received',
			'Weekly cash-up variance checked and explained'
		],
		quickNotes: ['All receipts & invoices logged', 'Missing supplier invoice chased'],
		inspectionPoints: [
			{
				id: 'pt-1',
				label: 'Physical receipt folder matches WDB Petty Cash and Goods Received entries',
				required: true
			}
		],
		tutorialSteps: [
			{
				title: 'Scan any remaining petty cash receipts',
				body: 'Use the Receipt & Invoice Scanner in Load Data to snap any paper receipts from the till drawer.',
				tip: 'Scanning as you go prevents end-of-month shoebox backlogs.',
				icon: 'clock'
			},
			{
				title: 'Log supplier delivery notes & invoices',
				body: 'Upload or photograph weekly supplier invoices (dairy, bakery, coffee, wholesale) so cost of goods stays accurate.',
				tip: 'Check the gross total against the printed invoice before saving.',
				icon: 'shield'
			}
		]
	},
	{
		title: 'Monthly Bank Statement Import & Reconciliation',
		category: 'Finance & Admin',
		frequency: 'monthly',
		checkType: 'checklist',
		inspectionMode: 'adaptive',
		checklistItems: [
			'Export latest monthly bank statement (CSV, OFX, QIF, or PDF) from RBS / business banking',
			'Upload in Load Data → Bank Statements and verify 0p balance reconciliation',
			'Commit new transactions and review any uncategorised items in Bank Ledger',
			'Add classification rules in Settings for any new recurring suppliers'
		],
		quickNotes: ['Reconciled to 0p', 'New supplier rule added'],
		inspectionPoints: [
			{
				id: 'pt-1',
				label: 'Opening balance + paid in − withdrawn reconciles to 0p against closing balance',
				required: true
			}
		],
		tutorialSteps: [
			{
				title: 'Download the monthly statement export',
				body: 'Download the CSV, OFX, or PDF statement from your business bank covering the full statement period.',
				tip: 'CSV or OFX exports reconcile fastest with zero OCR ambiguity.',
				icon: 'clock'
			},
			{
				title: 'Preview, verify 0p reconciliation & commit',
				body: 'Upload the file in Load Data → Bank Statements, check the green 0p reconciliation badge, and click Commit.',
				tip: 'Duplicate transactions are skipped automatically if periods overlap.',
				icon: 'shield'
			}
		]
	},
	{
		title: 'Monthly Payroll Summary Upload',
		category: 'Finance & Admin',
		frequency: 'monthly',
		checkType: 'checklist',
		inspectionMode: 'adaptive',
		checklistItems: [
			'Obtain monthly payroll summary PDF from accountant / payroll software',
			'Scan summary in Load Data → Payroll Summary and verify gross, NI, pension & net totals',
			'Confirm staff lines and holiday accrual balances in Finance → Payroll'
		],
		quickNotes: ['Payroll verified & logged', 'Awaiting accountant summary'],
		inspectionPoints: [
			{
				id: 'pt-1',
				label: 'Net pay + HMRC PAYE/NI + pension totals reconcile to bank payments',
				required: true
			}
		],
		tutorialSteps: [
			{
				title: 'Upload the payroll summary PDF',
				body: 'Open Load Data → Payroll Summary and upload the monthly BrightPay, Sage, or Xero summary PDF.',
				tip: 'Double-check employer NI and employer pension figures.',
				icon: 'clock'
			}
		]
	},
	{
		title: 'Monthly Menu Costing & Margin Check',
		category: 'Finance & Admin',
		frequency: 'monthly',
		checkType: 'checklist',
		inspectionMode: 'adaptive',
		checklistItems: [
			'Review supplier price creep alerts in Finance → Suppliers',
			'Update changed ingredient costs or sell prices via Load Data → Menu Costings',
			'Check gross profit (GP%) targets across coffee, food, and bakery categories'
		],
		quickNotes: ['Margins on target', 'Menu prices updated'],
		inspectionPoints: [
			{
				id: 'pt-1',
				label: 'Any item below target GP% has a repricing or portion action',
				required: true
			}
		],
		tutorialSteps: [
			{
				title: 'Paste updated prices from spreadsheet',
				body: 'Copy your updated rows from Excel or Google Sheets and paste straight into Load Data → Menu Costings to bulk-upsert.',
				tip: 'Existing items match automatically by Category + Item + Variant.',
				icon: 'clock'
			}
		]
	}
];

interface TeamSeed {
	name: string;
	displayName: string;
	email: string;
	role: 'manager' | 'staff';
	jobTitle: string;
	branchAccess: string;
	rotaAliases: string[];
}

const TEAM_SEED: TeamSeed[] = [
	// Supervisors (staff role with Supervisor job title; we also grant Grade 3 Trusted on core tasks)
	{
		name: 'Christopher Donald',
		displayName: 'Chris',
		email: 'chris@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Supervisor',
		branchAccess: 'battlefield',
		rotaAliases: ['chris', 'christopher']
	},
	{
		name: 'David Reed',
		displayName: 'Dave',
		email: 'dave@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Supervisor',
		branchAccess: 'battlefield',
		rotaAliases: ['dave', 'david']
	},
	{
		name: 'Frankie Ashworth',
		displayName: 'Frankie',
		email: 'frankie@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Supervisor',
		branchAccess: 'battlefield',
		rotaAliases: ['frankie']
	},
	{
		name: 'Sophia Power',
		displayName: 'Sophia',
		email: 'sophia@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Supervisor',
		branchAccess: 'battlefield',
		rotaAliases: ['sophia']
	},
	// Servers / Baristas
	{
		name: 'Alfie MacKenzie',
		displayName: 'Alfie',
		email: 'alfie@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['alfie']
	},
	{
		name: 'Ana Blaydon-Santovety',
		displayName: 'Ana',
		email: 'ana@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['ana']
	},
	{
		name: 'Anna Gilchrist',
		displayName: 'Anna',
		email: 'anna@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['anna']
	},
	{
		name: 'Belle Rana',
		displayName: 'Belle',
		email: 'belle@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['belle']
	},
	{
		name: 'Claudia Vasiliu',
		displayName: 'Claudia',
		email: 'claudia@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['claudia']
	},
	{
		name: 'Elisena Gionfriddo',
		displayName: 'Eli',
		email: 'eli@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['eli', 'elisena']
	},
	{
		name: 'Hazel Smith',
		displayName: 'Hazel',
		email: 'hazel@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['hazel']
	},
	{
		name: 'Jo Deasy',
		displayName: 'Jo',
		email: 'jo@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['jo']
	},
	{
		name: 'Jonathon Hunter',
		displayName: 'Jonny',
		email: 'jonny@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['jonny', 'jonathon']
	},
	{
		name: 'Kieran Holt',
		displayName: 'Kieran',
		email: 'kieran@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['kieran']
	},
	{
		name: 'Leah Cuellar-Jackson',
		displayName: 'Leah',
		email: 'leah@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['leah']
	},
	{
		name: 'Liudmyla Kolesnyk',
		displayName: 'Liuda',
		email: 'liuda@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['liuda', 'luda', 'liudmyla']
	},
	{
		name: 'Loris Roberts',
		displayName: 'Loris',
		email: 'loris@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['loris']
	},
	{
		name: 'Martha Stone-Shepherd',
		displayName: 'Martha',
		email: 'martha@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['martha']
	},
	{
		name: 'Rufus Finn',
		displayName: 'Rufus',
		email: 'rufus@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Server',
		branchAccess: 'battlefield',
		rotaAliases: ['rufus']
	},
	// Cleaner
	{
		name: 'Emily',
		displayName: 'Emily',
		email: 'emily@spillthebeans.local',
		role: 'staff',
		jobTitle: 'Cleaner',
		branchAccess: 'battlefield',
		rotaAliases: ['emily', 'emily 1']
	}
];

async function upsertTemplates(): Promise<Map<string, string>> {
	const existing = await db.select().from(schema.checkTemplates);
	const byTitle = new Map(existing.map((t) => [t.title.toLowerCase(), t]));
	const titleToId = new Map<string, string>();

	for (let i = 0; i < TEMPLATE_ENRICHMENTS.length; i++) {
		const item = TEMPLATE_ENRICHMENTS[i];
		const match = byTitle.get(item.title.toLowerCase());
		if (match) {
			await db
				.update(schema.checkTemplates)
				.set({
					checkType: item.checkType,
					inspectionMode: item.inspectionMode,
					inspectionPoints: item.inspectionPoints,
					quickNotes: item.quickNotes,
					tutorialSteps: item.tutorialSteps,
					...(item.checklistItems ? { checklistItems: item.checklistItems } : {}),
					updatedAt: new Date()
				})
				.where(eq(schema.checkTemplates.id, match.id));
			titleToId.set(item.title, match.id);
		} else {
			const [inserted] = await db
				.insert(schema.checkTemplates)
				.values({
					branchId: null,
					title: item.title,
					category: item.category,
					frequency: item.frequency,
					checkType: item.checkType,
					unitLabel: item.unitLabel ?? '',
					targetMin: item.targetMin ?? null,
					targetMax: item.targetMax ?? null,
					checklistItems: item.checklistItems ?? [],
					requiresCorrectiveAction: true,
					inspectionMode: item.inspectionMode,
					inspectionPoints: item.inspectionPoints,
					quickNotes: item.quickNotes,
					tutorialSteps: item.tutorialSteps,
					active: true,
					sortOrder: (i + 1) * 10
				})
				.returning();
			titleToId.set(item.title, inserted.id);
		}
	}
	return titleToId;
}

async function seedCleanTeam(): Promise<Map<string, string>> {
	const passwordHash = await hashPassword('SpillTheBeans2026!');
	const emailToUserId = new Map<string, string>();

	for (const member of TEAM_SEED) {
		const [existing] = await db
			.select()
			.from(schema.user)
			.where(eq(schema.user.email, member.email))
			.limit(1);

		let userId: string;
		if (existing) {
			userId = existing.id;
			await db
				.update(schema.user)
				.set({
					name: member.name,
					displayName: member.displayName,
					jobTitle: member.jobTitle,
					branchAccess: member.branchAccess,
					active: true,
					updatedAt: new Date()
				})
				.where(eq(schema.user.id, userId));
		} else {
			userId = randomUUID();
			await db.insert(schema.user).values({
				id: userId,
				name: member.name,
				displayName: member.displayName,
				email: member.email,
				emailVerified: true,
				role: member.role,
				branchAccess: member.branchAccess,
				jobTitle: member.jobTitle,
				active: true
			});
			await db.insert(schema.account).values({
				id: randomUUID(),
				accountId: userId,
				providerId: 'credential',
				userId,
				password: passwordHash
			});
		}

		emailToUserId.set(member.email, userId);

		// Link matching rota_entries rows cleanly (case-insensitive alias match)
		for (const alias of member.rotaAliases) {
			await db
				.update(schema.rotaEntries)
				.set({
					staffUserId: userId,
					roleLabel: member.jobTitle
				})
				.where(
					and(
						eq(schema.rotaEntries.branchId, member.branchAccess),
						sql`lower(trim(${schema.rotaEntries.staffName})) = ${alias}`
					)
				);
		}
	}

	// Link Callum Mackey's existing manager account to his rota rows too
	const [callum] = await db
		.select()
		.from(schema.user)
		.where(eq(schema.user.email, 'callum@spillthebeans.local'))
		.limit(1);
	if (callum) {
		await db
			.update(schema.rotaEntries)
			.set({ staffUserId: callum.id, roleLabel: 'Supervisor' })
			.where(
				and(
					eq(schema.rotaEntries.branchId, 'battlefield'),
					sql`lower(trim(${schema.rotaEntries.staffName})) = 'callum'`
				)
			);
	}

	return emailToUserId;
}

async function seedDefaultAssignments(
	titleToId: Map<string, string>,
	emailToUserId: Map<string, string>
): Promise<void> {
	const existingAssignments = await db
		.select({
			branchId: schema.taskAssignments.branchId,
			templateId: schema.taskAssignments.templateId
		})
		.from(schema.taskAssignments);
	const existingSet = new Set(existingAssignments.map((a) => `${a.branchId}:${a.templateId}`));

	const patterns = await db.select().from(schema.shiftPatterns);
	const patternByCode = new Map(patterns.map((p) => [p.code.toUpperCase(), p.id]));
	const openId = patternByCode.get('OPEN') ?? null;
	const midId = patternByCode.get('MID') ?? null;
	const closeId = patternByCode.get('CLOSE') ?? null;

	const branches = await db.select({ id: schema.branches.id }).from(schema.branches);
	const emilyId = emailToUserId.get('emily@spillthebeans.local') ?? null;

	const rows: (typeof schema.taskAssignments.$inferInsert)[] = [];

	for (const b of branches) {
		const openingTpl = titleToId.get('Opening Safety & Readiness Checklist');
		const closingTpl = titleToId.get('Closing Sanitise & Lock-Up Checklist');
		const amTempsTpl = titleToId.get('AM Fridge & Freezer Temps');
		const pmTempsTpl = titleToId.get('PM Fridge & Freezer Temps');
		const fridgeTpl = titleToId.get('Clean Prep Fridge');
		const probeTpl = titleToId.get('Probe Calibration (Ice Water Check)');
		const deepCleanTpl = titleToId.get('Weekly Deep Clean & Pest Inspection');

		if (openingTpl && openId && !existingSet.has(`${b.id}:${openingTpl}`)) {
			rows.push({
				branchId: b.id,
				templateId: openingTpl,
				targetType: 'shift_pattern',
				shiftPatternId: openId,
				roleLabel: '',
				assignedUserId: null,
				daysOfWeek: [],
				active: true
			});
		}
		if (amTempsTpl && openId && !existingSet.has(`${b.id}:${amTempsTpl}`)) {
			rows.push({
				branchId: b.id,
				templateId: amTempsTpl,
				targetType: 'shift_pattern',
				shiftPatternId: openId,
				roleLabel: '',
				assignedUserId: null,
				daysOfWeek: [],
				active: true
			});
		}
		if (closingTpl && closeId && !existingSet.has(`${b.id}:${closingTpl}`)) {
			rows.push({
				branchId: b.id,
				templateId: closingTpl,
				targetType: 'shift_pattern',
				shiftPatternId: closeId,
				roleLabel: '',
				assignedUserId: null,
				daysOfWeek: [],
				active: true
			});
		}
		if (pmTempsTpl && closeId && !existingSet.has(`${b.id}:${pmTempsTpl}`)) {
			rows.push({
				branchId: b.id,
				templateId: pmTempsTpl,
				targetType: 'shift_pattern',
				shiftPatternId: closeId,
				roleLabel: '',
				assignedUserId: null,
				daysOfWeek: [],
				active: true
			});
		}
		if (fridgeTpl && midId && !existingSet.has(`${b.id}:${fridgeTpl}`)) {
			rows.push({
				branchId: b.id,
				templateId: fridgeTpl,
				targetType: 'shift_role',
				shiftPatternId: midId,
				roleLabel: 'Server',
				assignedUserId: null,
				daysOfWeek: [],
				active: true
			});
		}
		if (probeTpl && openId && !existingSet.has(`${b.id}:${probeTpl}`)) {
			rows.push({
				branchId: b.id,
				templateId: probeTpl,
				targetType: 'shift_role',
				shiftPatternId: openId,
				roleLabel: 'Supervisor',
				assignedUserId: null,
				daysOfWeek: ['Mon'],
				active: true
			});
		}
		if (deepCleanTpl && !existingSet.has(`${b.id}:${deepCleanTpl}`)) {
			if (b.id === 'battlefield' && emilyId) {
				rows.push({
					branchId: b.id,
					templateId: deepCleanTpl,
					targetType: 'individual',
					shiftPatternId: null,
					roleLabel: '',
					assignedUserId: emilyId,
					daysOfWeek: ['Sun'],
					active: true
				});
			} else {
				rows.push({
					branchId: b.id,
					templateId: deepCleanTpl,
					targetType: 'role',
					shiftPatternId: null,
					roleLabel: 'Cleaner',
					assignedUserId: null,
					daysOfWeek: ['Sun'],
					active: true
				});
			}
		}
	}

	if (rows.length > 0) {
		await db.insert(schema.taskAssignments).values(rows);
	}
}

async function seedStarterSkills(
	titleToId: Map<string, string>,
	emailToUserId: Map<string, string>
): Promise<void> {
	const supervisorEmails = [
		'chris@spillthebeans.local',
		'dave@spillthebeans.local',
		'frankie@spillthebeans.local',
		'sophia@spillthebeans.local'
	];

	const coreTitles = [
		'Opening Safety & Readiness Checklist',
		'Closing Sanitise & Lock-Up Checklist',
		'AM Fridge & Freezer Temps',
		'PM Fridge & Freezer Temps',
		'Probe Calibration (Ice Water Check)',
		'Clean Prep Fridge'
	];

	for (const email of supervisorEmails) {
		const uid = emailToUserId.get(email);
		if (!uid) continue;
		for (const title of coreTitles) {
			const tid = titleToId.get(title);
			if (!tid) continue;
			await db
				.insert(schema.staffTaskSkills)
				.values({
					userId: uid,
					templateId: tid,
					grade: 3,
					consecutiveClean: 0,
					turnsSinceInspection: 0,
					totalCompletions: 12,
					totalInspections: 6,
					lastCompletedAt: new Date(),
					lastInspectedAt: new Date(),
					manualOverrideNote: 'Supervisor trusted baseline'
				})
				.onConflictDoNothing();
		}
	}

	// Give a couple of servers starter skill grades so the team matrix has realistic variety
	const serverSamples: Array<{ email: string; title: string; grade: number; clean: number }> = [
		{ email: 'alfie@spillthebeans.local', title: 'Clean Prep Fridge', grade: 1, clean: 2 },
		{
			email: 'ana@spillthebeans.local',
			title: 'Opening Safety & Readiness Checklist',
			grade: 2,
			clean: 1
		},
		{
			email: 'belle@spillthebeans.local',
			title: 'Closing Sanitise & Lock-Up Checklist',
			grade: 2,
			clean: 2
		},
		{
			email: 'emily@spillthebeans.local',
			title: 'Weekly Deep Clean & Pest Inspection',
			grade: 3,
			clean: 0
		}
	];

	for (const s of serverSamples) {
		const uid = emailToUserId.get(s.email);
		const tid = titleToId.get(s.title);
		if (!uid || !tid) continue;
		await db
			.insert(schema.staffTaskSkills)
			.values({
				userId: uid,
				templateId: tid,
				grade: s.grade,
				consecutiveClean: s.clean,
				turnsSinceInspection: 0,
				totalCompletions: s.grade * 3 + s.clean,
				totalInspections: s.grade * 3 + s.clean,
				lastCompletedAt: new Date(),
				lastInspectedAt: new Date()
			})
			.onConflictDoNothing();
	}
}

async function main(): Promise<void> {
	console.log('→ Enriching task templates with task-specific guides & inspection points...');
	const titleToId = await upsertTemplates();

	console.log('→ Seeding clean team accounts from payroll roster & linking rota rows...');
	const emailToUserId = await seedCleanTeam();

	console.log('→ Setting up out-of-the-box shift/role/individual task assignments...');
	await seedDefaultAssignments(titleToId, emailToUserId);

	console.log('→ Seeding starter skill levels (Supervisors Grade 3 Trusted)...');
	await seedStarterSkills(titleToId, emailToUserId);

	console.log(
		`✓ Done: ${titleToId.size} tasks enriched, ${emailToUserId.size} team members ready (default password: SpillTheBeans2026!).`
	);
}

main()
	.catch((err) => {
		console.error('✗ seed-tasks-and-team failed:', err);
		process.exit(1);
	})
	.finally(async () => {
		await pgClient.end();
	});
