import type { DayKey } from '../types';
import {
  HOURLY_SLOTS,
  WDB_CATEGORIES,
  WDB_DAYS,
  emptyDayNumbers,
  type DayNumberMap,
  type WdbWorkbook,
} from './wdbTypes';

export function sumDays(map: DayNumberMap): number {
  return WDB_DAYS.reduce((acc, d) => acc + (Number(map[d.key]) || 0), 0);
}

export interface WdbComputed {
  // Per-day WBD figures
  grossSales: DayNumberMap;
  salesLessDiscounts: DayNumberMap;
  netSales: DayNumberMap;
  vatAmount: DayNumberMap;
  pettyCashByDay: DayNumberMap;
  cashToBank: DayNumberMap;
  cashVariance: DayNumberMap;
  refundCountByDay: DayNumberMap;
  refundValueByDay: DayNumberMap;

  // Category & F&B split
  foodSalesByDay: DayNumberMap;
  drinkSalesByDay: DayNumberMap;
  otherCatSalesByDay: DayNumberMap;
  totalCategorySalesByDay: DayNumberMap;
  categoryCheckByDay: DayNumberMap;

  // Hourly
  hourlyTotalsByDay: DayNumberMap;
  hourlyCheckByDay: DayNumberMap;
  forecastVarianceByDay: DayNumberMap;

  // Rota
  forecastHrsByDay: DayNumberMap;
  actualHrsByDay: DayNumberMap;
  cleaningHrsByDay: DayNumberMap;
  trainingHrsByDay: DayNumberMap;
  opsHrsByDay: DayNumberMap;
  hrsVarianceByDay: DayNumberMap;
  headcountByDay: DayNumberMap;
  salesPerManHrByDay: DayNumberMap;

  // Expenses split
  pettyCashTotal: number;
  pettyCashFood: number;
  pettyCashNonFood: number;
  expensesMissingClassification: number;

  // Wastage
  wastageQtyTotal: number;
  wastageSalesTotal: number;
  wastageOpsCostTotal: number;

  // Refunds
  refundCountTotal: number;
  refundValueTotal: number;

  // Goods Received & True GP
  foodOpeningTotal: number;
  foodPurchasesTotal: number; // includes food petty cash
  foodTransferTotal: number;
  foodClosingTotal: number;
  foodUsageTotal: number;

  nonFoodOpeningTotal: number;
  nonFoodPurchasesTotal: number; // includes non-food petty cash
  nonFoodTransferTotal: number;
  nonFoodClosingTotal: number;
  nonFoodUsageTotal: number;

  // Weekly Summary Rollups
  weeklyGrossSales: number;
  weeklySalesVat: number;
  weeklySalesNonVat: number;
  weeklyVoucherSales: number;
  weeklyNetSales: number;
  weeklyVat: number;
  weeklyCard: number;
  weeklyCashToBank: number;
  weeklyActualCashBanked: number;
  weeklyCashVariance: number;
  weeklyForecastSales: number;
  weeklyForecastVariance: number;
  weeklyForecastHrs: number;
  weeklyActualHrs: number;
  weeklyCleaningHrs: number;
  weeklyTrainingHrs: number;
  weeklyOpsHrs: number;
  weeklySalesPerManHr: number;
  foodGpAmount: number;
  trueFoodGpPct: number;
  nonFoodUsagePct: number;
  totalPurchasesPct: number;
}

export function computeWdbTotals(wb: WdbWorkbook): WdbComputed {
  const grossSales = emptyDayNumbers();
  const salesLessDiscounts = emptyDayNumbers();
  const netSales = emptyDayNumbers();
  const vatAmount = emptyDayNumbers();
  const pettyCashByDay = emptyDayNumbers();
  const cashToBank = emptyDayNumbers();
  const cashVariance = emptyDayNumbers();
  const refundCountByDay = emptyDayNumbers();
  const refundValueByDay = emptyDayNumbers();

  const foodSalesByDay = emptyDayNumbers();
  const drinkSalesByDay = emptyDayNumbers();
  const otherCatSalesByDay = emptyDayNumbers();
  const totalCategorySalesByDay = emptyDayNumbers();
  const categoryCheckByDay = emptyDayNumbers();

  const hourlyTotalsByDay = emptyDayNumbers();
  const hourlyCheckByDay = emptyDayNumbers();
  const forecastVarianceByDay = emptyDayNumbers();

  const forecastHrsByDay = emptyDayNumbers();
  const actualHrsByDay = emptyDayNumbers();
  const cleaningHrsByDay = emptyDayNumbers();
  const trainingHrsByDay = emptyDayNumbers();
  const opsHrsByDay = emptyDayNumbers();
  const hrsVarianceByDay = emptyDayNumbers();
  const headcountByDay = emptyDayNumbers();
  const salesPerManHrByDay = emptyDayNumbers();

  // Expenses aggregation
  let pettyCashFood = 0;
  let pettyCashNonFood = 0;
  let expensesMissingClassification = 0;
  for (const exp of wb.expenses) {
    const cost = Number(exp.cost) || 0;
    pettyCashByDay[exp.day] += cost;
    if (exp.foodStock === 'Yes') pettyCashFood += cost;
    else if (exp.foodStock === 'No') pettyCashNonFood += cost;
    else if (cost > 0 || exp.description.trim()) expensesMissingClassification += 1;
  }

  // Refunds aggregation
  for (const ref of wb.refunds) {
    const val = Number(ref.value) || 0;
    if (val > 0 || ref.product.trim() || ref.receiptRef.trim()) {
      refundCountByDay[ref.day] += 1;
      refundValueByDay[ref.day] += val;
    }
  }

  // Wastage aggregation
  let wastageQtyTotal = 0;
  let wastageSalesTotal = 0;
  let wastageOpsCostTotal = 0;
  for (const w of wb.wastage) {
    wastageQtyTotal += Number(w.qty) || 0;
    wastageSalesTotal += Number(w.salesValue) || 0;
    wastageOpsCostTotal += Number(w.opsCost) || 0;
  }

  // Rota aggregation
  for (const staff of wb.rota) {
    const roleLower = staff.role.toLowerCase();
    const isCleaner = roleLower.includes('clean');
    const isTrainee = roleLower.includes('train');
    for (const { key } of WDB_DAYS) {
      const fh = Number(staff.forecastHrs[key]) || 0;
      const ah = Number(staff.actualHrs[key]) || 0;
      forecastHrsByDay[key] += fh;
      actualHrsByDay[key] += ah;
      if (isCleaner) cleaningHrsByDay[key] += ah;
      if (isTrainee) trainingHrsByDay[key] += ah;
      const shiftTxt = (staff.shifts[key] || '').trim().toUpperCase();
      if (ah > 0 || fh > 0 || (shiftTxt && !['X', 'H', 'S', 'OFF'].includes(shiftTxt))) {
        headcountByDay[key] += 1;
      }
    }
  }

  // Per-day derived totals
  for (const { key } of WDB_DAYS) {
    const sVat = Number(wb.salesVat[key]) || 0;
    const sNonVat = Number(wb.salesNonVat[key]) || 0;
    const sVch = Number(wb.voucherSales[key]) || 0;
    const disc = Number(wb.discountsTill[key]) || 0;
    const card = Number(wb.cardTakings[key]) || 0;
    const vchRed = Number(wb.vouchersRedeemed[key]) || 0;
    const actBank = Number(wb.actualCashBanked[key]) || 0;

    const gross = sVat + sNonVat + sVch;
    const vat = sVat / 6; // UK 20% VAT = Gross ÷ 6
    const net = sVat - vat + sNonVat; // Excl. vouchers & ex 20% VAT
    const expectedCash = gross - card - pettyCashByDay[key] - vchRed;

    grossSales[key] = gross;
    salesLessDiscounts[key] = gross - disc;
    vatAmount[key] = vat;
    netSales[key] = net;
    cashToBank[key] = expectedCash;
    cashVariance[key] = actBank - expectedCash;

    // Categories
    for (const cat of WDB_CATEGORIES) {
      const v = Number(wb.categorySales[cat.id]?.[key]) || 0;
      if (cat.group === 'Food') foodSalesByDay[key] += v;
      else if (cat.group === 'Drink') drinkSalesByDay[key] += v;
      else otherCatSalesByDay[key] += v;
    }
    totalCategorySalesByDay[key] =
      foodSalesByDay[key] + drinkSalesByDay[key] + otherCatSalesByDay[key];
    categoryCheckByDay[key] = totalCategorySalesByDay[key] - gross;

    // Hourly
    let hSum = 0;
    for (const slot of HOURLY_SLOTS) {
      hSum += Number(wb.hourlySales[slot]?.[key]) || 0;
    }
    hourlyTotalsByDay[key] = hSum;
    hourlyCheckByDay[key] = hSum - gross;
    forecastVarianceByDay[key] = gross - (Number(wb.forecastSales[key]) || 0);

    // Labour productivity
    opsHrsByDay[key] = Math.max(0, actualHrsByDay[key] - cleaningHrsByDay[key] - trainingHrsByDay[key]);
    hrsVarianceByDay[key] = actualHrsByDay[key] - forecastHrsByDay[key];
    salesPerManHrByDay[key] = opsHrsByDay[key] > 0 ? gross / opsHrsByDay[key] : 0;
  }

  // Goods Received & True Food GP%
  let foodOpeningTotal = 0;
  let foodPurchasesRaw = 0;
  let foodTransferTotal = 0;
  let foodClosingTotal = 0;
  let nonFoodOpeningTotal = 0;
  let nonFoodPurchasesRaw = 0;
  let nonFoodTransferTotal = 0;
  let nonFoodClosingTotal = 0;

  for (const row of wb.goods) {
    const delTotal = sumDays(row.deliveries);
    if (row.group === 'food') {
      foodOpeningTotal += Number(row.openingStock) || 0;
      foodPurchasesRaw += delTotal;
      foodTransferTotal += Number(row.stockTransfer) || 0;
      foodClosingTotal += Number(row.closingStock) || 0;
    } else {
      nonFoodOpeningTotal += Number(row.openingStock) || 0;
      nonFoodPurchasesRaw += delTotal;
      nonFoodTransferTotal += Number(row.stockTransfer) || 0;
      nonFoodClosingTotal += Number(row.closingStock) || 0;
    }
  }

  const foodPurchasesTotal = foodPurchasesRaw + pettyCashFood;
  const foodUsageTotal = foodOpeningTotal + foodPurchasesTotal + foodTransferTotal - foodClosingTotal;

  const nonFoodPurchasesTotal = nonFoodPurchasesRaw + pettyCashNonFood;
  const nonFoodUsageTotal =
    nonFoodOpeningTotal + nonFoodPurchasesTotal + nonFoodTransferTotal - nonFoodClosingTotal;

  const weeklySalesVat = sumDays(wb.salesVat);
  const weeklySalesNonVat = sumDays(wb.salesNonVat);
  const weeklyVoucherSales = sumDays(wb.voucherSales);
  const weeklyGrossSales = sumDays(grossSales);
  const weeklyVat = sumDays(vatAmount);
  const weeklyNetSales = sumDays(netSales);
  const weeklyCard = sumDays(wb.cardTakings);
  const pettyCashTotal = sumDays(pettyCashByDay);
  const weeklyCashToBank = sumDays(cashToBank);
  const weeklyActualCashBanked = sumDays(wb.actualCashBanked);
  const weeklyCashVariance = weeklyActualCashBanked - weeklyCashToBank;
  const weeklyForecastSales = sumDays(wb.forecastSales);
  const weeklyForecastVariance = weeklyGrossSales - weeklyForecastSales;
  const weeklyForecastHrs = sumDays(forecastHrsByDay);
  const weeklyActualHrs = sumDays(actualHrsByDay);
  const weeklyCleaningHrs = sumDays(cleaningHrsByDay);
  const weeklyTrainingHrs = sumDays(trainingHrsByDay);
  const weeklyOpsHrs = sumDays(opsHrsByDay);
  const weeklySalesPerManHr = weeklyOpsHrs > 0 ? weeklyGrossSales / weeklyOpsHrs : 0;

  const foodGpAmount = weeklyNetSales - foodUsageTotal;
  const trueFoodGpPct = weeklyNetSales > 0 ? (foodGpAmount / weeklyNetSales) * 100 : 0;
  const nonFoodUsagePct = weeklyNetSales > 0 ? (nonFoodUsageTotal / weeklyNetSales) * 100 : 0;
  const totalPurchasesPct =
    weeklyNetSales > 0 ? ((foodPurchasesTotal + nonFoodPurchasesTotal) / weeklyNetSales) * 100 : 0;

  return {
    grossSales,
    salesLessDiscounts,
    netSales,
    vatAmount,
    pettyCashByDay,
    cashToBank,
    cashVariance,
    refundCountByDay,
    refundValueByDay,
    foodSalesByDay,
    drinkSalesByDay,
    otherCatSalesByDay,
    totalCategorySalesByDay,
    categoryCheckByDay,
    hourlyTotalsByDay,
    hourlyCheckByDay,
    forecastVarianceByDay,
    forecastHrsByDay,
    actualHrsByDay,
    cleaningHrsByDay,
    trainingHrsByDay,
    opsHrsByDay,
    hrsVarianceByDay,
    headcountByDay,
    salesPerManHrByDay,
    pettyCashTotal,
    pettyCashFood,
    pettyCashNonFood,
    expensesMissingClassification,
    wastageQtyTotal,
    wastageSalesTotal,
    wastageOpsCostTotal,
    refundCountTotal: sumDays(refundCountByDay),
    refundValueTotal: sumDays(refundValueByDay),
    foodOpeningTotal,
    foodPurchasesTotal,
    foodTransferTotal,
    foodClosingTotal,
    foodUsageTotal,
    nonFoodOpeningTotal,
    nonFoodPurchasesTotal,
    nonFoodTransferTotal,
    nonFoodClosingTotal,
    nonFoodUsageTotal,
    weeklyGrossSales,
    weeklySalesVat,
    weeklySalesNonVat,
    weeklyVoucherSales,
    weeklyNetSales,
    weeklyVat,
    weeklyCard,
    weeklyCashToBank,
    weeklyActualCashBanked,
    weeklyCashVariance,
    weeklyForecastSales,
    weeklyForecastVariance,
    weeklyForecastHrs,
    weeklyActualHrs,
    weeklyCleaningHrs,
    weeklyTrainingHrs,
    weeklyOpsHrs,
    weeklySalesPerManHr,
    foodGpAmount,
    trueFoodGpPct,
    nonFoodUsagePct,
    totalPurchasesPct,
  };
}

export function parseShiftHours(shift: string): number | null {
  const m = shift.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*[-–to]+\s*(\d{1,2})(?::(\d{2}))?$/i);
  if (!m) return null;
  const start = parseInt(m[1], 10) + (m[2] ? parseInt(m[2], 10) / 60 : 0);
  const end = parseInt(m[3], 10) + (m[4] ? parseInt(m[4], 10) / 60 : 0);
  if (end <= start || start > 24 || end > 24) return null;
  return Math.round((end - start) * 100) / 100;
}

export function formatMoney(val: number): string {
  const sign = val < -0.004 ? '-' : '';
  const abs = Math.abs(val);
  return `${sign}£${abs.toLocaleString('en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPct(val: number): string {
  return `${val.toFixed(1)}%`;
}

export function dayTotalFor(wb: WdbWorkbook, key: DayKey): number {
  return (
    (Number(wb.salesVat[key]) || 0) +
    (Number(wb.salesNonVat[key]) || 0) +
    (Number(wb.voucherSales[key]) || 0)
  );
}
