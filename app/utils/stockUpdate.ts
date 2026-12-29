import type { Stock } from "@/interfaces/stock";

export type StockAction = "use" | "add";

export type StockChangeRow = {
  id: string;
  action: StockAction;
  stockId: string;
  count: string;
};

// 一筆物資在每次批次更新中只能出現在一列（docs/ISSUES.md 第 5 項）
export type StockChangeResult =
  | { kind: "update"; stock: Stock }
  | { kind: "remove"; stockId: string };

// 藥品的數量記在 volume，其他物資記在 count
export function getCurrentQty(stock: Stock): number {
  return stock.type === "medicine" ? (stock.volume ?? 0) : (stock.count ?? 0);
}

export function computeStockChange(stock: Stock, action: StockAction, amount: number): StockChangeResult {
  const nextQty = action === "use" ? getCurrentQty(stock) - amount : getCurrentQty(stock) + amount;
  // 用完即刪除（是否保留見第 11 項）
  if (action === "use" && nextQty <= 0) return { kind: "remove", stockId: stock.id };
  const qty = Math.max(0, nextQty);
  return {
    kind: "update",
    stock: stock.type === "medicine" ? { ...stock, volume: qty } : { ...stock, count: qty },
  };
}

// 回傳物資 id 對應到最先選它的列序（從 1 起算），供其他列停用該選項
export function getSelectedRowIndex(rows: StockChangeRow[]): Map<string, number> {
  const selected = new Map<string, number>();
  rows.forEach((row, index) => {
    if (row.stockId && !selected.has(row.stockId)) selected.set(row.stockId, index + 1);
  });
  return selected;
}

export function hasDuplicateStock(rows: StockChangeRow[]): boolean {
  const ids = rows.map((row) => row.stockId).filter(Boolean);
  return new Set(ids).size !== ids.length;
}

export function isValidRow(row: StockChangeRow): boolean {
  const amount = Number(row.count);
  return !!row.stockId && !!row.count && !isNaN(amount) && amount > 0;
}

export function computeStockChanges(stockList: Stock[], rows: StockChangeRow[]): StockChangeResult[] {
  return rows.flatMap((row) => {
    const stock = stockList.find((s) => s.id === row.stockId);
    return stock ? [computeStockChange(stock, row.action, Number(row.count))] : [];
  });
}
