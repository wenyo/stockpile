import { act, useContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { initialStock, type Stock } from "@/interfaces/stock";
import { StockListContext, StockListProvider, type StockListContextType } from "@/store/stockList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: StockListContextType;
let container: HTMLDivElement;
let root: Root;
const snapshots: [string, string][] = []; // 每次算繪的物資 id 與搜尋結果

function Probe() {
  latest = useContext(StockListContext);
  snapshots.push([latest.stockList.map((s) => s.id).join(), latest.showStockList.join()]);
  return null;
}

function makeStock(overrides: Partial<Stock>): Stock {
  return { ...initialStock, type: "food", count: 1, unit: "pack", ...overrides };
}

beforeEach(async () => {
  localStorage.clear();
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => {
    root.render(<StockListProvider><Probe /></StockListProvider>);
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
});

describe("藥品件數規則（ISSUE-019）", () => {
  it("新增與更新藥品時，件數固定為 1 件，剩餘量保留在 volume", async () => {
    const medicine = makeStock({ id: "1", name: "藥", type: "medicine", count: undefined, volume: 20 });
    await act(async () => latest.addStock(medicine));
    expect(latest.stockList[0]).toMatchObject({ count: 1, unit: "piece", volume: 20 });

    await act(async () => latest.updateStock("1", { ...medicine, count: 5, unit: "box", volume: 8 }));
    expect(latest.stockList[0]).toMatchObject({ count: 1, unit: "piece", volume: 8 });
  });

  it("其他物資的件數與單位不變", async () => {
    await act(async () => latest.addStock(makeStock({ id: "1", name: "泡麵", count: 5 })));
    expect(latest.stockList[0]).toMatchObject({ count: 5, unit: "pack" });
  });
});

describe("搜尋（ISSUE-020）", () => {
  const search = (params: Partial<Stock>) =>
    act(async () => latest.searchStock({ ...initialStock, ...params }));

  beforeEach(async () => {
    await act(async () => {
      latest.addStock(makeStock({ id: "1", name: "Tuna 罐頭", count: 5, unit: "can", expirationDate: "2030-01-01" }));
      latest.addStock(makeStock({ id: "2", name: "礦泉水", type: "water", count: 20, unit: "bottle" }));
      latest.addStock(makeStock({ id: "3", name: "止痛藥", type: "medicine", medicineTagId: "tag_1", volume: 10 }));
    });
  });

  it("沒有條件時顯示全部", async () => {
    expect(latest.showStockList).toEqual(["1", "2", "3"]);
    await search({});
    expect(latest.showStockList).toEqual(["1", "2", "3"]);
  });

  it("名稱不分大小寫，並忽略前後空白", async () => {
    await search({ name: "  tuna " });
    expect(latest.showStockList).toEqual(["1"]);
  });

  it("只輸入空白時視為沒有條件", async () => {
    await search({ name: "   " });
    expect(latest.showStockList).toEqual(["1", "2", "3"]);
  });

  it.each<[string, Partial<Stock>, string[]]>([
    ["類別", { type: "water" }, ["2"]],
    ["單位", { unit: "can" }, ["1"]],
    ["標籤（含藥品標籤）", { feedTagId: "tag_1" }, ["3"]],
    ["全部選項", { type: "all" as Stock["type"], unit: "all" as Stock["unit"], feedTagId: "all" }, ["1", "2", "3"]],
    ["數量上限", { count: 5 }, ["1", "3"]],
    ["到期日上限，未填到期日的仍顯示", { expirationDate: "2029-01-01" }, ["2", "3"]],
    ["多個條件同時成立", { name: "水", type: "food" }, []],
  ])("依%s篩選", async (_, params, expected) => {
    await search(params);
    expect(latest.showStockList).toEqual(expected);
  });

  it("搜尋中新增或刪除物資時，結果跟著更新", async () => {
    await search({ type: "water" });
    await act(async () => latest.addStock(makeStock({ id: "4", name: "大瓶水", type: "water" })));
    expect(latest.showStockList).toEqual(["2", "4"]);
    await act(async () => latest.removeStock("2"));
    expect(latest.showStockList).toEqual(["4"]);
  });

  it("每次算繪時，搜尋結果都與物資清單一致", async () => {
    snapshots.length = 0;
    await act(async () => latest.removeStock("1"));
    expect(snapshots.every(([stocks, shown]) => stocks === shown)).toBe(true);
  });
});

describe("跨日更新（ISSUE-014）", () => {
  const goTo = (day: number, hour: number, minute = 0) => vi.setSystemTime(new Date(2026, 10, day, hour, minute));

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    goTo(18, 23, 50);
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => {
      root.render(<StockListProvider><Probe /></StockListProvider>);
    });
    await act(async () => latest.updateLastInventoryConfirmedAt());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("以日期而非 24 小時計算，午夜後重新回到頁面就更新", async () => {
    expect(latest.relativeTime?.timeFormat).toBe("今天");
    goTo(19, 0, 5);
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(latest.relativeTime?.timeFormat).toBe(new Intl.RelativeTimeFormat("zh-TW", { style: "short" }).format(-1, "day"));
  });

  it("頁面一直開著時，午夜後會自動更新", async () => {
    await act(async () => { vi.advanceTimersByTime(11 * 60 * 1000); });
    expect(latest.relativeTime?.timeFormat).not.toBe("今天");
  });

  it("同一天內不會重新算繪", async () => {
    snapshots.length = 0;
    await act(async () => { vi.advanceTimersByTime(5 * 60 * 1000); });
    expect(snapshots).toHaveLength(0);
  });
});
