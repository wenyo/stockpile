import { act, useContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import CreateStockModal from "@/components/modal/createStock";
import { SettingProvider } from "@/store/setting";
import { StockListContext, StockListProvider, type StockListContextType } from "@/store/stockList";
import type { Stock } from "@/interfaces/stock";
import { userStockList } from "../../../test/fixtures/userData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let latest: StockListContextType;

function Probe() {
  latest = useContext(StockListContext);
  return latest.isInitialized ? <CreateStockModal key={latest.editStock?.id} /> : null;
}

async function mount(edit?: Partial<Stock>) {
  localStorage.setItem("stockList", JSON.stringify(userStockList));
  await act(async () => {
    root.render(<StockListProvider><SettingProvider><Probe /></SettingProvider></StockListProvider>);
  });
  if (edit) await act(async () => latest.setEditStock({ ...userStockList[0], ...edit }));
}

const byId = (id: string) => container.querySelector<HTMLElement>(`#${id}`);
const submit = () =>
  act(async () => {
    const button = Array.from(container.querySelectorAll("button")).find((b) => /確認新增|儲存更新/.test(b.textContent ?? ""));
    button!.click();
  });

async function typeName(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(byId("name"), value);
    byId("name")!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("名稱與分類必填（ISSUE-025）", () => {
  it("都沒填時不儲存，兩個欄位都說明原因，焦點移到名稱", async () => {
    await mount();
    expect(byId("name-error")).toBeNull();
    await submit();
    expect(latest.stockList).toEqual(userStockList);
    expect(byId("name-error")!.textContent).toBe("請填寫名稱");
    expect(byId("type-error")!.textContent).toBe("請選擇分類");
    expect(document.activeElement).toBe(byId("name"));
  });

  it("只缺分類時焦點移到分類，已填的名稱保留", async () => {
    await mount();
    await typeName("手電筒");
    await submit();
    expect(latest.stockList).toEqual(userStockList);
    expect(byId("name-error")).toBeNull();
    expect(document.activeElement).toBe(byId("type"));
    expect((byId("name") as HTMLInputElement).value).toBe("手電筒");
  });

  it("編輯時名稱改成空白不儲存，補上後訊息消失並可儲存，前後空白會去除", async () => {
    await mount({});
    await typeName("   ");
    await submit();
    expect(latest.stockList[0].name).toBe(userStockList[0].name);
    expect(byId("name-error")).not.toBeNull();

    await typeName(" 新罐頭 ");
    expect(byId("name-error")).toBeNull();
    await submit();
    expect(latest.stockList[0].name).toBe("新罐頭");
  });

  it("其他欄位缺漏仍可先存", async () => {
    await mount({ totalCalories: undefined, expirationDate: "" });
    await submit();
    expect(latest.stockList[0].totalCalories).toBeUndefined();
  });
});
