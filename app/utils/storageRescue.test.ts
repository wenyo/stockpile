import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RESCUE_KEY, RescueStorageError, readRescueRecords, repairStorage } from "@/utils/storageRescue";
import { sampleFeedTags, sampleHouseholdData, sampleStockData } from "@/constant/sampleData";
import { userHousehold, userSetting, userStockList, userStockTags } from "../../test/fixtures/userData";

const [stock] = userStockList;
const [member] = userHousehold;
const read = (key: string) => JSON.parse(localStorage.getItem(key)!);
const items = () => readRescueRecords().flatMap((record) => record.items);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("repairStorage（ISSUE-023）", () => {
  it.each([
    ["全新使用者", {}],
    ["使用者資料", { stockList: userStockList, stockpile_household: userHousehold, stockpile_stockTags: userStockTags, stockpile_setting: userSetting }],
    ["範例資料", { stockList: sampleStockData, stockpile_household: sampleHouseholdData, stockpile_stockTags: sampleFeedTags }],
    ["名稱空白、數值是字串的物資", { stockList: [{ ...stock, name: "", count: "3" }] }],
    ["天數超出範圍但仍是數字", { stockpile_setting: { targetDays: 0, rotationDays: 5 } }],
  ])("正常資料不受影響：%s", (_, data) => {
    Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
    const before = { ...localStorage };
    repairStorage();
    expect({ ...localStorage }).toEqual(before);
  });

  it("只跳過壞掉的物資，保留正常的，並記下名稱或第幾筆", () => {
    const raw = JSON.stringify([stock, { name: "礦泉水", type: "water" }, null, { ...stock, id: "2" }]);
    localStorage.setItem("stockList", raw);
    repairStorage();

    expect(read("stockList").map((s: { id: string }) => s.id)).toEqual([stock.id, "2"]);
    expect(items()).toEqual([
      { section: "stockList", index: 2, label: "礦泉水", change: "skipped", resolved: false },
      { section: "stockList", index: 3, label: null, change: "skipped", resolved: false },
    ]);
    expect(readRescueRecords()[0].raw).toEqual({ stockList: raw });
  });

  it.each(["", "babyMilk", undefined])("分類無法辨識（%s）的物資保留，改列為其他", (type) => {
    localStorage.setItem("stockList", JSON.stringify([{ ...stock, type }]));
    repairStorage();
    expect(read("stockList")).toEqual([{ ...stock, type: "other" }]);
    expect(items()).toEqual([{ section: "stockList", index: 1, label: stock.name, change: "categoryReset", resolved: false }]);
  });

  it.each([
    ["不是合法 JSON", "{oops"],
    ["不是清單", "{}"],
    ["null", "null"],
  ])("整塊讀不出來（%s）時以空白啟動，其他區塊不受影響", (_, raw) => {
    localStorage.setItem("stockList", raw);
    localStorage.setItem("stockpile_household", JSON.stringify(userHousehold));
    repairStorage();

    expect(read("stockList")).toEqual([]);
    expect(read("stockpile_household")).toEqual(userHousehold);
    expect(items()).toEqual([{ section: "stockList", index: null, label: null, change: "skipped", resolved: false }]);
    expect(readRescueRecords()[0].raw).toEqual({ stockList: raw });
  });

  it("家庭成員、標籤、設定、盤點時間", () => {
    localStorage.setItem("stockpile_household", JSON.stringify([member, { ...member, id: "x", name: "奶奶", identity: "elderly" }]));
    localStorage.setItem("stockpile_stockTags", JSON.stringify([...userStockTags, { label: "壞標籤" }]));
    localStorage.setItem("stockpile_setting", JSON.stringify({ targetDays: 45, rotationDays: "x" }));
    localStorage.setItem("lastInventoryConfirmedAt", "xx");
    repairStorage();

    expect(read("stockpile_household")).toEqual([member]);
    expect(read("stockpile_stockTags")).toEqual(userStockTags);
    expect(read("stockpile_setting")).toEqual({ targetDays: 45, rotationDays: 90 });
    expect(localStorage.getItem("lastInventoryConfirmedAt")).toBeNull();
    expect(items().map((i) => [i.section, i.label])).toEqual([
      ["household", "奶奶"], ["stockTags", "壞標籤"], ["setting", null], ["lastInventoryConfirmedAt", null],
    ]);
  });

  it("只有舊名稱的標籤時檢查舊名稱", () => {
    localStorage.setItem("stockpile_feedTags", "{oops");
    repairStorage();
    expect(read("stockpile_feedTags")).toEqual([]);
    expect(items()).toHaveLength(1);
  });

  it("重複執行不會再次記錄；之後又損壞時另外新增一筆，不蓋掉先前的", () => {
    localStorage.setItem("stockList", "{first");
    repairStorage();
    repairStorage();
    expect(readRescueRecords()).toHaveLength(1);

    localStorage.setItem("stockList", "{second");
    repairStorage();
    expect(readRescueRecords().map((r) => r.raw)).toEqual([{ stockList: "{first" }, { stockList: "{second" }]);
  });

  it("救援紀錄本身損壞時，原始內容也保留", () => {
    localStorage.setItem(RESCUE_KEY, "{broken");
    localStorage.setItem("stockList", "{oops");
    repairStorage();
    expect(readRescueRecords()[0].raw).toEqual({ [RESCUE_KEY]: "{broken", stockList: "{oops" });
  });

  it("原始資料存不進去時丟出錯誤，且不改動任何資料", () => {
    localStorage.setItem("stockList", "{oops");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceededError"); });
    expect(() => repairStorage()).toThrow(RescueStorageError);
    expect(localStorage.getItem("stockList")).toBe("{oops");
    expect(localStorage.getItem(RESCUE_KEY)).toBeNull();
  });

  it("使用者下載後選擇略過時，不留原始資料但仍記錄缺了什麼", () => {
    localStorage.setItem("stockList", "{oops");
    repairStorage({ keepRaw: false });
    expect(read("stockList")).toEqual([]);
    expect(readRescueRecords()[0].raw).toBeNull();
    expect(items()).toHaveLength(1);
  });

  it("有損壞時視為既有使用者，不顯示歡迎視窗", () => {
    localStorage.setItem("stockList", "{oops");
    repairStorage();
    expect(localStorage.getItem("has-onboarded")).toBe("true");
  });
});
