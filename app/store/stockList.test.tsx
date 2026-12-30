import { act, useContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { initialStock, type Stock } from "@/interfaces/stock";
import { StockListContext, StockListProvider, type StockListContextType } from "@/store/stockList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: StockListContextType;
let container: HTMLDivElement;
let root: Root;

function Probe() {
  latest = useContext(StockListContext);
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
