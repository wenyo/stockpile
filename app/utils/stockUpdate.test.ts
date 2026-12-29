import { describe, expect, it } from "vitest";

import type { Stock } from "@/interfaces/stock";
import {
  computeStockChange,
  computeStockChanges,
  getSelectedRowIndex,
  hasDuplicateStock,
  isValidRow,
  type StockChangeRow,
} from "@/utils/stockUpdate";

const can: Stock = {
  id: "can",
  name: "罐頭",
  type: "food",
  count: 10,
  unit: "can",
  totalCalories: 500,
  volume: undefined,
};

const medicine: Stock = {
  id: "med",
  name: "降血壓藥",
  type: "medicine",
  count: 1,
  unit: "piece",
  totalCalories: undefined,
  volume: 30,
  volumeUnit: "tablet",
  medicineTagId: "tag_med",
};

function row(partial: Partial<StockChangeRow>): StockChangeRow {
  return { id: "r", action: "use", stockId: "", count: "", ...partial };
}

describe("computeStockChange（ISSUE-005）", () => {
  it("使用時扣除 count", () => {
    expect(computeStockChange(can, "use", 3)).toEqual({ kind: "update", stock: { ...can, count: 7 } });
  });

  it("補充時增加 count", () => {
    expect(computeStockChange(can, "add", 5)).toEqual({ kind: "update", stock: { ...can, count: 15 } });
  });

  it.each([10, 12])("使用 %s 個（用完或超過現有數量）時刪除物資", (amount) => {
    expect(computeStockChange(can, "use", amount)).toEqual({ kind: "remove", stockId: "can" });
  });

  it("藥品改的是 volume，count 不變", () => {
    expect(computeStockChange(medicine, "use", 7)).toEqual({ kind: "update", stock: { ...medicine, volume: 23 } });
    expect(computeStockChange(medicine, "use", 30)).toEqual({ kind: "remove", stockId: "med" });
  });

  it("數量未填的物資補充時從 0 起算", () => {
    expect(computeStockChange({ ...can, count: undefined }, "add", 2)).toEqual({
      kind: "update",
      stock: { ...can, count: 2 },
    });
  });
});

describe("computeStockChanges", () => {
  it("每列各自套用到不同物資", () => {
    const result = computeStockChanges([can, medicine], [
      row({ stockId: "can", action: "use", count: "3" }),
      row({ stockId: "med", action: "add", count: "10" }),
    ]);
    expect(result).toEqual([
      { kind: "update", stock: { ...can, count: 7 } },
      { kind: "update", stock: { ...medicine, volume: 40 } },
    ]);
  });

  it("找不到的物資略過", () => {
    expect(computeStockChanges([can], [row({ stockId: "gone", count: "1" })])).toEqual([]);
  });
});

describe("重複選擇", () => {
  const rows = [
    row({ id: "a", stockId: "can" }),
    row({ id: "b", stockId: "" }),
    row({ id: "c", stockId: "med" }),
  ];

  it("記錄每筆物資最先出現在第幾列", () => {
    expect(getSelectedRowIndex(rows)).toEqual(new Map([["can", 1], ["med", 3]]));
  });

  it("沒有重複時通過", () => {
    expect(hasDuplicateStock(rows)).toBe(false);
  });

  it("同一物資出現在兩列時擋下（例如改了篩選類別後殘留的選擇）", () => {
    expect(hasDuplicateStock([...rows, row({ id: "d", stockId: "can" })])).toBe(true);
  });
});

describe("isValidRow", () => {
  it.each([
    ["正確", row({ stockId: "can", count: "2" }), true],
    ["未選物資", row({ count: "2" }), false],
    ["未填數量", row({ stockId: "can" }), false],
    ["數量為 0", row({ stockId: "can", count: "0" }), false],
    ["數量為負數", row({ stockId: "can", count: "-1" }), false],
    ["數量不是數字", row({ stockId: "can", count: "abc" }), false],
  ])("%s", (_, value, expected) => {
    expect(isValidRow(value)).toBe(expected);
  });
});
