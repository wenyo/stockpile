import type { Stock, StockStatus } from "@/interfaces/stock";
import { WARNING_COUNT, stockType } from "@/constant/stock";

const DAY_MS = 24 * 60 * 60 * 1000;

// 距離到期日的天數，以本地日期計算：當天為 0，隔天起為負數；沒有或無法解析時為 null
export function daysUntil(date: string | undefined, now: number = Date.now()): number | null {
  const match = date?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const today = new Date(now);
  // 都換成 UTC 午夜再相減，避免日光節約時間造成誤差
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return (target - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY_MS;
}

export type ExpiryStatus = "expired" | "expiringSoon" | "rotation" | null;

// 到期當天仍可使用，列為即將到期，隔天才算過期
export function getExpiryStatus(
  stock: Pick<Stock, "expirationDate">,
  { targetDays, rotationDays }: { targetDays: number; rotationDays: number },
  now: number = Date.now(),
): ExpiryStatus {
  const days = daysUntil(stock.expirationDate, now);
  if (days === null) return null;
  if (days < 0) return "expired";
  if (days <= targetDays) return "expiringSoon";
  return days <= rotationDays ? "rotation" : null;
}

function isLowCount(count: number | undefined, type: keyof typeof stockType, volume: number | undefined) {
  const comparedValue = type === 'medicine' ? volume : count;
  if (comparedValue === undefined || comparedValue === null) return false;
  return Number(comparedValue) <= WARNING_COUNT;
}

export function isExpired(stock: Pick<Stock, "expirationDate">, now: number = Date.now()): boolean {
  const days = daysUntil(stock.expirationDate, now);
  return days !== null && days < 0;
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

export function getStockStatus(stock: Stock, targetDays: number, now: number = Date.now()): StockStatus {
  const expiry = getExpiryStatus(stock, { targetDays, rotationDays: targetDays }, now);
  return {
    isExpired: expiry === "expired",
    isExpiringSoon: expiry === "expiringSoon",
    isLowStock: isLowCount(stock.count, stock.type, stock.volume),
  };
}
