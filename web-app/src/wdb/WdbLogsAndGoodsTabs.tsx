import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type { DayKey } from '../types';
import { formatMoney, formatPct, sumDays, type WdbComputed } from './wdbCalc';
import { NumCell } from './WdbInputs';
import {
  WDB_DAYS,
  getDayDatesForWeekEnding,
  type ExpenseEntry,
  type GoodsSupplierRow,
  type RefundEntry,
  type WastageEntry,
  type WdbWorkbook,
} from './wdbTypes';

// =============================================================================
// 1. EXPENSES (WEEKLY PETTY CASH REPORT)
// =============================================================================
interface ExpensesTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateExpenses: (next: ExpenseEntry[]) => void;
}

export function WdbExpensesTab({ wb, calc, onUpdateExpenses }: ExpensesTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);
  const [newDay, setNewDay] = useState<DayKey>('Mon');
  const [receiptNo, setReceiptNo] = useState('');
  const [description, setDescription] = useState('');
  const [foodStock, setFoodStock] = useState<'' | 'Yes' | 'No'>('Yes');
  const [cost, setCost] = useState('');

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const num = parseFloat(cost);
    if (!description.trim() || !Number.isFinite(num) || num <= 0) return;
    onUpdateExpenses([
      ...wb.expenses,
      {
        id: `exp_${Date.now()}`,
        day: newDay,
        receiptNo: receiptNo.trim(),
        description: description.trim(),
        foodStock,
        cost: Math.round(num * 100) / 100,
      },
    ]);
    setReceiptNo('');
    setDescription('');
    setCost('');
  }

  function updateRow(id: string, patch: Partial<ExpenseEntry>) {
    onUpdateExpenses(wb.expenses.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function removeRow(id: string) {
    onUpdateExpenses(wb.expenses.filter((r) => r.id !== id));
  }

  let runningTotal = 0;

  return (
    <div className="space-y-4">
      {/* Classification Check Banner */}
      <div
        className={`rounded-xl px-4 py-3 border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
          calc.expensesMissingClassification === 0
            ? 'bg-[#E6F5EE] border-[#147852]/30 text-[#147852]'
            : 'bg-[#FEF4E2] border-[#B86E08]/40 text-[#B86E08]'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          {calc.expensesMissingClassification === 0 ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
          {calc.expensesMissingClassification === 0
            ? 'Food Stock? Check: All entered rows classified (Yes / No)'
            : `${calc.expensesMissingClassification} row(s) missing Food Stock? classification — required for accurate Goods Received GP%`}
        </span>
        <span>
          Food PC: <strong>{formatMoney(calc.pettyCashFood)}</strong> · Non-Food PC:{' '}
          <strong>{formatMoney(calc.pettyCashNonFood)}</strong> · Total:{' '}
          <strong>{formatMoney(calc.pettyCashTotal)}</strong>
        </span>
      </div>

      {/* Quick Add Form */}
      <form onSubmit={addEntry} className="no-print card-stb p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Day</label>
          <select
            value={newDay}
            onChange={(e) => setNewDay(e.target.value as DayKey)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2 font-semibold"
          >
            {WDB_DAYS.map((d) => (
              <option key={d.key} value={d.key}>
                {dayDates[d.key]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Receipt No.</label>
          <input
            type="text"
            value={receiptNo}
            onChange={(e) => setReceiptNo(e.target.value)}
            placeholder="e.g. PC-01"
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold text-[#4C6158] mb-1">Description / Supplier</label>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Sainsbury's semi-skimmed milk"
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Food Stock?</label>
          <select
            value={foodStock}
            onChange={(e) => setFoodStock(e.target.value as '' | 'Yes' | 'No')}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2 font-semibold"
          >
            <option value="Yes">Yes (Food/Drink)</option>
            <option value="No">No (Non-Food)</option>
          </select>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block font-semibold text-[#4C6158] mb-1">Cost (£)</label>
            <input
              type="number"
              step="0.01"
              required
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2 text-right font-semibold"
            />
          </div>
          <button
            type="submit"
            className="self-end px-3.5 py-2 rounded-lg bg-[#2E6F56] hover:bg-[#235844] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add
          </button>
        </div>
      </form>

      {/* Register Table */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white text-xs font-bold uppercase tracking-wider">
          Weekly Petty Cash Report ({wb.expenses.length} Receipts)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#EAF2EE] text-[#17221D] text-[10px] uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Day / Date</th>
                <th className="px-3 py-2 text-left">Receipt No.</th>
                <th className="px-3 py-2 text-left">Description / Supplier</th>
                <th className="px-3 py-2 text-center">Food Stock?</th>
                <th className="px-3 py-2 text-right">Cost (£)</th>
                <th className="px-3 py-2 text-right">Cumulative (£)</th>
                <th className="px-2 py-2 no-print" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF2EE] tabular-nums">
              {wb.expenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#4C6158]">
                    No petty cash receipts logged for W/E {wb.weekEnding} yet. Add one above — totals flow automatically into WBD &amp; Goods Received.
                  </td>
                </tr>
              ) : (
                wb.expenses.map((exp) => {
                  runningTotal += exp.cost;
                  return (
                    <tr key={exp.id} className="hover:bg-[#F4F8F6]">
                      <td className="px-3 py-2 font-semibold whitespace-nowrap">{dayDates[exp.day]}</td>
                      <td className="px-3 py-2 text-[#4C6158]">{exp.receiptNo || '—'}</td>
                      <td className="px-3 py-2 font-medium text-[#17221D]">{exp.description}</td>
                      <td className="px-3 py-2 text-center">
                        <select
                          value={exp.foodStock}
                          onChange={(e) =>
                            updateRow(exp.id, { foodStock: e.target.value as '' | 'Yes' | 'No' })
                          }
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            exp.foodStock === 'Yes'
                              ? 'bg-[#E6F5EE] text-[#147852] border-[#147852]/30'
                              : exp.foodStock === 'No'
                                ? 'bg-[#E8F2FA] text-[#225E8A] border-[#225E8A]/30'
                                : 'bg-[#FEF4E2] text-[#B86E08] border-[#B86E08]/40'
                          }`}
                        >
                          <option value="">Select…</option>
                          <option value="Yes">Yes</option>
                          <option value="No">No</option>
                        </select>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">{formatMoney(exp.cost)}</td>
                      <td className="px-3 py-2 text-right text-[#4C6158]">{formatMoney(runningTotal)}</td>
                      <td className="px-2 py-2 text-right no-print">
                        <button
                          type="button"
                          onClick={() => removeRow(exp.id)}
                          className="text-[#748A80] hover:text-[#C0322B] p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
              <tr className="bg-[#EAF2EE] font-bold">
                <td colSpan={4} className="px-3 py-2.5 text-right">
                  WEEKLY PETTY CASH TOTAL
                </td>
                <td className="px-3 py-2.5 text-right">{formatMoney(calc.pettyCashTotal)}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(calc.pettyCashTotal)}</td>
                <td className="no-print" />
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 2. WASTAGE LOG
// =============================================================================
interface WastageTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateWastage: (next: WastageEntry[]) => void;
}

export function WdbWastageTab({ wb, calc, onUpdateWastage }: WastageTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);
  const [day, setDay] = useState<DayKey>('Mon');
  const [product, setProduct] = useState('');
  const [category, setCategory] = useState('Bakery / Cakes');
  const [reason, setReason] = useState('End of Day');
  const [qty, setQty] = useState('1');
  const [salesValue, setSalesValue] = useState('');
  const [opsCost, setOpsCost] = useState('');

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!product.trim()) return;
    onUpdateWastage([
      ...wb.wastage,
      {
        id: `wst_${Date.now()}`,
        day,
        product: product.trim(),
        category,
        reason,
        qty: parseInt(qty, 10) || 1,
        salesValue: parseFloat(salesValue) || 0,
        opsCost: parseFloat(opsCost) || 0,
      },
    ]);
    setProduct('');
    setQty('1');
    setSalesValue('');
    setOpsCost('');
  }

  return (
    <div className="space-y-4">
      <form onSubmit={addEntry} className="no-print card-stb p-4 grid grid-cols-1 sm:grid-cols-7 gap-2.5 items-end text-xs">
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Day</label>
          <select
            value={day}
            onChange={(e) => setDay(e.target.value as DayKey)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2 font-semibold"
          >
            {WDB_DAYS.map((d) => (
              <option key={d.key} value={d.key}>
                {dayDates[d.key]}
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="block font-semibold text-[#4C6158] mb-1">Product</label>
          <input
            type="text"
            required
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            placeholder="e.g. Croissant / Sourdough Loaf"
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Category</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2"
          >
            <option>Bakery / Cakes</option>
            <option>Sandwiches / Prep</option>
            <option>Hot Food</option>
            <option>Dairy / Milk</option>
            <option>Drinks</option>
            <option>Other</option>
          </select>
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Reason</label>
          <select
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2"
          >
            <option>End of Day</option>
            <option>Out of Date</option>
            <option>Dropped / Spoiled</option>
            <option>Over-Prepped</option>
            <option>Quality Issue</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <label className="block font-semibold text-[#4C6158] mb-1">Qty</label>
            <input
              type="number"
              min="1"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2 text-right"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#4C6158] mb-1">Sales £</label>
            <input
              type="number"
              step="0.01"
              value={salesValue}
              onChange={(e) => setSalesValue(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2 text-right"
            />
          </div>
        </div>
        <div className="flex gap-1.5">
          <div className="flex-1">
            <label className="block font-semibold text-[#4C6158] mb-1">Ops Cost £</label>
            <input
              type="number"
              step="0.01"
              value={opsCost}
              onChange={(e) => setOpsCost(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2 text-right"
            />
          </div>
          <button
            type="submit"
            className="self-end px-3 py-2 rounded-lg bg-[#2E6F56] hover:bg-[#235844] text-white font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </form>

      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white text-xs font-bold uppercase tracking-wider">
          Weekly Wastage Log ({wb.wastage.length} Entries)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="bg-[#EAF2EE] text-[#17221D] text-[10px] uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Day / Date</th>
                <th className="px-3 py-2 text-left">Product</th>
                <th className="px-3 py-2 text-left">Category</th>
                <th className="px-3 py-2 text-left">Reason</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Sales Value (£)</th>
                <th className="px-3 py-2 text-right">Ops Cost (£)</th>
                <th className="px-2 py-2 no-print" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF2EE]">
              {wb.wastage.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#4C6158]">
                    No wastage recorded for W/E {wb.weekEnding} yet.
                  </td>
                </tr>
              ) : (
                wb.wastage.map((w) => (
                  <tr key={w.id} className="hover:bg-[#F4F8F6]">
                    <td className="px-3 py-2 font-semibold">{dayDates[w.day]}</td>
                    <td className="px-3 py-2 font-medium text-[#17221D]">{w.product}</td>
                    <td className="px-3 py-2 text-[#4C6158]">{w.category}</td>
                    <td className="px-3 py-2 text-[#4C6158]">{w.reason}</td>
                    <td className="px-3 py-2 text-right">{w.qty}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatMoney(w.salesValue)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-[#C0322B]">
                      {formatMoney(w.opsCost)}
                    </td>
                    <td className="px-2 py-2 text-right no-print">
                      <button
                        type="button"
                        onClick={() => onUpdateWastage(wb.wastage.filter((x) => x.id !== w.id))}
                        className="text-[#748A80] hover:text-[#C0322B] p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
              <tr className="bg-[#EAF2EE] font-bold">
                <td colSpan={4} className="px-3 py-2.5 text-right">
                  WEEKLY WASTAGE TOTAL
                </td>
                <td className="px-3 py-2.5 text-right">{calc.wastageQtyTotal}</td>
                <td className="px-3 py-2.5 text-right">{formatMoney(calc.wastageSalesTotal)}</td>
                <td className="px-3 py-2.5 text-right text-[#C0322B]">
                  {formatMoney(calc.wastageOpsCostTotal)}
                </td>
                <td className="no-print" />
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 3. REFUND BREAKDOWN
// =============================================================================
interface RefundsTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  defaultAuthoriser: string;
  onUpdateRefunds: (next: RefundEntry[]) => void;
}

export function WdbRefundsTab({
  wb,
  calc,
  defaultAuthoriser,
  onUpdateRefunds,
}: RefundsTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);
  const [day, setDay] = useState<DayKey>('Mon');
  const [receiptRef, setReceiptRef] = useState('');
  const [product, setProduct] = useState('');
  const [reason, setReason] = useState('Wrong item rung in');
  const [authorisedBy, setAuthorisedBy] = useState(defaultAuthoriser);
  const [value, setValue] = useState('');

  function addEntry(e: React.FormEvent) {
    e.preventDefault();
    const num = parseFloat(value);
    if (!product.trim() || !Number.isFinite(num) || num <= 0) return;
    onUpdateRefunds([
      ...wb.refunds,
      {
        id: `ref_${Date.now()}`,
        day,
        receiptRef: receiptRef.trim(),
        product: product.trim(),
        reason: reason.trim(),
        authorisedBy: authorisedBy.trim() || defaultAuthoriser,
        value: Math.round(num * 100) / 100,
      },
    ]);
    setReceiptRef('');
    setProduct('');
    setValue('');
  }

  return (
    <div className="space-y-4">
      <form onSubmit={addEntry} className="no-print card-stb p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Day</label>
          <select
            value={day}
            onChange={(e) => setDay(e.target.value as DayKey)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2 font-semibold"
          >
            {WDB_DAYS.map((d) => (
              <option key={d.key} value={d.key}>
                {dayDates[d.key]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Till / Receipt Ref</label>
          <input
            type="text"
            value={receiptRef}
            onChange={(e) => setReceiptRef(e.target.value)}
            placeholder="e.g. #1042"
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Product</label>
          <input
            type="text"
            required
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            placeholder="e.g. Oat Latte"
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Reason</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div>
          <label className="block font-semibold text-[#4C6158] mb-1">Authorised By</label>
          <input
            type="text"
            value={authorisedBy}
            onChange={(e) => setAuthorisedBy(e.target.value)}
            className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2.5 py-2"
          />
        </div>
        <div className="flex gap-1.5">
          <div className="flex-1">
            <label className="block font-semibold text-[#4C6158] mb-1">Value (£)</label>
            <input
              type="number"
              step="0.01"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-lg border border-[#C4D9CE] bg-[#EEF5FF] px-2 py-2 text-right font-semibold"
            />
          </div>
          <button
            type="submit"
            className="self-end px-3 py-2 rounded-lg bg-[#2E6F56] hover:bg-[#235844] text-white font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </form>

      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white text-xs font-bold uppercase tracking-wider">
          Weekly Refund Breakdown (Auto-Links to WBD &amp; Weekly Summary)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse tabular-nums">
            <thead className="bg-[#EAF2EE] text-[#17221D] text-[10px] uppercase">
              <tr>
                <th className="px-3 py-2 text-left">Day / Date</th>
                <th className="px-3 py-2 text-left">Receipt Ref</th>
                <th className="px-3 py-2 text-left">Product</th>
                <th className="px-3 py-2 text-left">Reason</th>
                <th className="px-3 py-2 text-left">Authorised By</th>
                <th className="px-3 py-2 text-right">Refund Value (£)</th>
                <th className="px-2 py-2 no-print" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF2EE]">
              {wb.refunds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#4C6158]">
                    No refunds recorded for W/E {wb.weekEnding}.
                  </td>
                </tr>
              ) : (
                wb.refunds.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F4F8F6]">
                    <td className="px-3 py-2 font-semibold">{dayDates[r.day]}</td>
                    <td className="px-3 py-2 text-[#4C6158]">{r.receiptRef || '—'}</td>
                    <td className="px-3 py-2 font-medium text-[#17221D]">{r.product}</td>
                    <td className="px-3 py-2 text-[#4C6158]">{r.reason}</td>
                    <td className="px-3 py-2 font-medium">{r.authorisedBy}</td>
                    <td className="px-3 py-2 text-right font-semibold text-[#C0322B]">
                      {formatMoney(r.value)}
                    </td>
                    <td className="px-2 py-2 text-right no-print">
                      <button
                        type="button"
                        onClick={() => onUpdateRefunds(wb.refunds.filter((x) => x.id !== r.id))}
                        className="text-[#748A80] hover:text-[#C0322B] p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
              <tr className="bg-[#EAF2EE] font-bold">
                <td colSpan={5} className="px-3 py-2.5 text-right">
                  WEEKLY REFUND TOTAL ({calc.refundCountTotal} Refunds)
                </td>
                <td className="px-3 py-2.5 text-right text-[#C0322B]">
                  {formatMoney(calc.refundValueTotal)}
                </td>
                <td className="no-print" />
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 4. GOODS RECEIVED, WEEKLY STOCK & TRUE FOOD GP%
// =============================================================================
interface GoodsTabProps {
  wb: WdbWorkbook;
  calc: WdbComputed;
  onUpdateGoods: (next: GoodsSupplierRow[]) => void;
}

export function WdbGoodsTab({ wb, calc, onUpdateGoods }: GoodsTabProps) {
  const dayDates = getDayDatesForWeekEnding(wb.weekEnding);

  function updateSupplier(id: string, patch: Partial<GoodsSupplierRow>) {
    onUpdateGoods(wb.goods.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  }

  function updateDelivery(id: string, day: DayKey, val: number) {
    onUpdateGoods(
      wb.goods.map((g) =>
        g.id === id ? { ...g, deliveries: { ...g.deliveries, [day]: val } } : g
      )
    );
  }

  const renderGroup = (group: 'food' | 'nonfood', title: string, pettyAuto: number) => {
    const rows = wb.goods.filter((g) => g.group === group);
    const openTot = group === 'food' ? calc.foodOpeningTotal : calc.nonFoodOpeningTotal;
    const purTot = group === 'food' ? calc.foodPurchasesTotal : calc.nonFoodPurchasesTotal;
    const trfTot = group === 'food' ? calc.foodTransferTotal : calc.nonFoodTransferTotal;
    const clsTot = group === 'food' ? calc.foodClosingTotal : calc.nonFoodClosingTotal;
    const useTot = group === 'food' ? calc.foodUsageTotal : calc.nonFoodUsageTotal;

    return (
      <>
        <tr className="bg-[#DDECE4] text-[#17221D] font-bold text-[11px] uppercase tracking-wider">
          <td colSpan={14} className="px-3 py-2">
            {title}
          </td>
        </tr>
        {rows.map((row) => {
          const delSum = sumDays(row.deliveries);
          const openPlusPur = row.openingStock + delSum + row.stockTransfer;
          const usage = openPlusPur - row.closingStock;
          return (
            <tr key={row.id} className="hover:bg-[#F4F8F6]/70">
              <td className="px-3 py-1.5 font-semibold text-[#17221D] sticky left-0 bg-white z-10 border-r border-[#D5E2DC] whitespace-nowrap">
                {row.supplier}
              </td>
              <td className="px-1 py-1">
                <NumCell
                  value={row.openingStock}
                  onChange={(v) => updateSupplier(row.id, { openingStock: v })}
                />
              </td>
              {WDB_DAYS.map((d) => (
                <td key={d.key} className="px-1 py-1">
                  <NumCell
                    value={row.deliveries[d.key]}
                    onChange={(v) => updateDelivery(row.id, d.key, v)}
                  />
                </td>
              ))}
              <td className="px-1 py-1">
                <NumCell
                  value={row.stockTransfer}
                  onChange={(v) => updateSupplier(row.id, { stockTransfer: v })}
                />
              </td>
              <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums bg-[#F4F8F6]">
                {formatMoney(delSum)}
              </td>
              <td className="px-2.5 py-1.5 text-right tabular-nums text-[#4C6158] bg-[#F4F8F6]">
                {formatMoney(openPlusPur)}
              </td>
              <td className="px-1 py-1">
                <NumCell
                  value={row.closingStock}
                  onChange={(v) => updateSupplier(row.id, { closingStock: v })}
                />
              </td>
              <td className="px-2.5 py-1.5 text-right font-bold tabular-nums bg-[#EAF2EE]/60">
                {formatMoney(usage)}
              </td>
            </tr>
          );
        })}
        {/* Auto-linked Petty Cash Row */}
        <tr className="bg-[#F4F8F6] text-[#4C6158] italic">
          <td className="px-3 py-2 font-semibold sticky left-0 bg-[#F4F8F6] z-10 border-r border-[#D5E2DC]">
            Petty Cash ({group === 'food' ? 'Food Only' : 'Non-Food'} — Auto)
          </td>
          <td className="px-2 py-2 text-right">—</td>
          {WDB_DAYS.map((d) => (
            <td key={d.key} className="px-2 py-2 text-right">
              —
            </td>
          ))}
          <td className="px-2 py-2 text-right">—</td>
          <td className="px-2.5 py-2 text-right font-semibold tabular-nums text-[#17221D]">
            {formatMoney(pettyAuto)}
          </td>
          <td className="px-2.5 py-2 text-right tabular-nums">{formatMoney(pettyAuto)}</td>
          <td className="px-2 py-2 text-right">—</td>
          <td className="px-2.5 py-2 text-right font-bold tabular-nums text-[#17221D]">
            {formatMoney(pettyAuto)}
          </td>
        </tr>
        {/* Group Subtotal */}
        <tr className="bg-[#EAF2EE] font-bold text-[#17221D] border-t border-[#7BB59D]">
          <td className="px-3 py-2 sticky left-0 bg-[#EAF2EE] z-10 border-r border-[#D5E2DC]">
            {group === 'food' ? 'FOOD & DRINK TOTAL' : 'NON-FOOD TOTAL'}
          </td>
          <td className="px-2.5 py-2 text-right tabular-nums">{formatMoney(openTot)}</td>
          {WDB_DAYS.map((d) => (
            <td key={d.key} className="px-2 py-2 text-right tabular-nums">
              {formatMoney(rows.reduce((s, r) => s + (r.deliveries[d.key] || 0), 0))}
            </td>
          ))}
          <td className="px-2.5 py-2 text-right tabular-nums">{formatMoney(trfTot)}</td>
          <td className="px-2.5 py-2 text-right tabular-nums">{formatMoney(purTot)}</td>
          <td className="px-2.5 py-2 text-right tabular-nums">{formatMoney(openTot + purTot + trfTot)}</td>
          <td className="px-2.5 py-2 text-right tabular-nums">{formatMoney(clsTot)}</td>
          <td className="px-2.5 py-2 text-right tabular-nums text-[#2E6F56]">{formatMoney(useTot)}</td>
        </tr>
      </>
    );
  };

  return (
    <div className="space-y-5">
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-3 bg-[#1C2B25] text-white flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider">
            Goods Received, Weekly Stock &amp; True Food GP%
          </span>
          <span className="text-[11px] text-[#B4DEC9]">
            Usage = Opening + Purchases + Transfers − Closing
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#23372F] text-white text-[10px] uppercase">
                <th className="px-3 py-2 text-left sticky left-0 bg-[#23372F] z-20 min-w-[175px]">
                  Supplier
                </th>
                <th className="px-2 py-2 text-right min-w-[82px]">Opening</th>
                {WDB_DAYS.map((d) => (
                  <th key={d.key} className="px-2 py-2 text-right min-w-[78px]">
                    {dayDates[d.key]}
                  </th>
                ))}
                <th className="px-2 py-2 text-right min-w-[82px]">Transfer</th>
                <th className="px-2.5 py-2 text-right min-w-[86px]">Total Purch</th>
                <th className="px-2.5 py-2 text-right min-w-[86px]">Op + Purch</th>
                <th className="px-2 py-2 text-right min-w-[82px]">Closing</th>
                <th className="px-2.5 py-2 text-right min-w-[86px]">Stock Usage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D5E2DC]">
              {renderGroup('food', 'FOOD & DRINK SUPPLIERS', calc.pettyCashFood)}
              {renderGroup(
                'nonfood',
                'NON-FOOD SUPPLIERS (PACKAGING, CLEANING & CONSUMABLES)',
                calc.pettyCashNonFood
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom True Food GP% Summary (Auto-linked from WBD) */}
      <div className="card-stb overflow-hidden">
        <div className="px-4 py-2.5 bg-[#2E6F56] text-white text-xs font-bold uppercase tracking-wider">
          Weekly Sales &amp; True Gross Profit (GP%) — Auto-Linked from WBD (UK 20% VAT)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#D5E2DC] text-xs">
          <div className="divide-y divide-[#EAF2EE]">
            {[
              ['Sales VAT (Gross 20%)', formatMoney(calc.weeklySalesVat), false],
              ['Sales Non-VAT (Zero-Rated)', formatMoney(calc.weeklySalesNonVat), false],
              ['Total Gross Sales', formatMoney(calc.weeklyGrossSales), true],
              ['VAT (20% = Gross ÷ 6)', formatMoney(calc.weeklyVat), false],
              ['Total Net Sales (ex VAT)', formatMoney(calc.weeklyNetSales), true],
            ].map(([label, val, bold]) => (
              <div
                key={String(label)}
                className={`px-4 py-2.5 flex justify-between tabular-nums ${bold ? 'bg-[#F4F8F6] font-bold' : ''}`}
              >
                <span>{label}</span>
                <span className="font-semibold">{val}</span>
              </div>
            ))}
          </div>
          <div className="divide-y divide-[#EAF2EE]">
            {[
              ['Food & Drink Stock Usage (£)', formatMoney(calc.foodUsageTotal), false],
              ['Food & Drink Gross Profit (£)', formatMoney(calc.foodGpAmount), true],
              ['TRUE FOOD & DRINK GP (%)', formatPct(calc.trueFoodGpPct), true],
              ['Non-Food Usage % of Net Sales', formatPct(calc.nonFoodUsagePct), false],
              ['Total Purchases % of Net Sales', formatPct(calc.totalPurchasesPct), false],
            ].map(([label, val, hi], idx) => (
              <div
                key={String(label)}
                className={`px-4 py-2.5 flex justify-between tabular-nums ${
                  idx === 2
                    ? calc.trueFoodGpPct >= 70
                      ? 'bg-[#E6F5EE] text-[#147852] font-extrabold text-sm'
                      : 'bg-[#FEF4E2] text-[#B86E08] font-extrabold text-sm'
                    : hi
                      ? 'bg-[#F4F8F6] font-bold'
                      : ''
                }`}
              >
                <span>{label}</span>
                <span>{val}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
