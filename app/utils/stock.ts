import type { Stock, StockStatus } from "@/interfaces/stock";
import { WARNING_COUNT, WARNING_DAYS, stockType } from "@/constant/stock";

function isWithinWarningPeriod(date: string | undefined) {
  if (!date) return false;
  const warningDate = Date.now() + WARNING_DAYS * 24 * 60 * 60 * 1000;
  return new Date(date).getTime() <= warningDate;
}

function isLowCount(count: number | undefined, type: keyof typeof stockType, volume: number | undefined) {
  const comparedValue = type === 'medicine' ? volume : count;
  if (comparedValue === undefined || comparedValue === null) return false;
  return Number(comparedValue) <= WARNING_COUNT;
}

// 到期日的解析與邊界問題見 docs/ISSUES.md 第 10 項，修正時只需改這裡
export function isExpired(stock: Pick<Stock, "expirationDate">, now: number = Date.now()): boolean {
  return !!stock.expirationDate && new Date(stock.expirationDate).getTime() < now;
}

// 藥品的實際數量記在 volume，件數固定為 1 件
export function normalizeStock(stock: Stock): Stock {
  return stock.type === "medicine" ? { ...stock, count: 1, unit: "piece" } : stock;
}

// 未填或選「全部」的條件不篩選；數量與日期為上限，物資未填該欄位時仍會顯示
export function matchesSearch(stock: Stock, params: Stock): boolean {
  const name = params.name?.trim().toLowerCase();
  const matchesOption = (selected: string | undefined, ...values: (string | undefined)[]) =>
    !selected || selected === "all" || values.includes(selected);
  const isOnOrBefore = (date: string | undefined, limit: string | undefined) =>
    !limit || !date || new Date(date) <= new Date(limit);

  return (
    (!name || stock.name.toLowerCase().includes(name)) &&
    matchesOption(params.type, stock.type) &&
    matchesOption(params.unit, stock.unit) &&
    matchesOption(params.feedTagId, stock.feedTagId, stock.medicineTagId) &&
    (!params.count || !stock.count || Number(stock.count) <= Number(params.count)) &&
    isOnOrBefore(stock.expirationDate, params.expirationDate) &&
    isOnOrBefore(stock.purchaseDate, params.purchaseDate)
  );
}

export function getStockStatus(stock: Stock): StockStatus {
  const expired = isExpired(stock);
  const isExpiringSoon = !expired && isWithinWarningPeriod(stock.expirationDate);
  const isLowStock = isLowCount(stock.count, stock.type, stock.volume);

  return { isExpired: expired, isExpiringSoon, isLowStock };
}

export function getStockPriority(stock: Stock): number {
  const { isExpired, isExpiringSoon, isLowStock } = getStockStatus(stock);
  if (isExpired) return 0;
  if (isExpiringSoon) return 1;
  if (isLowStock) return 2;
  return 3;
}

export function sortStockList(a: Stock, b: Stock) {
  const priorityDiff = getStockPriority(a) - getStockPriority(b);
  if (priorityDiff !== 0) return priorityDiff;

  if (a.expirationDate && b.expirationDate) {
    return new Date(a.expirationDate).getTime() - new Date(b.expirationDate).getTime();
  }
  if (a.count !== undefined && b.count !== undefined) {
    return Number(a.count) - Number(b.count);
  }
  return 0;
}