import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import Home from "@/Home";
import ErrorPage from "@/components/errorPage";
import RescueBanner from "@/components/rescueBanner";
import RescueCard from "@/components/rescueCard";
import { RescueProvider } from "@/store/rescue";
import { SettingProvider } from "@/store/setting";
import { StockListContext, StockListProvider, type StockListContextType } from "@/store/stockList";
import { RESCUE_KEY, RescueStorageError, readRescueRecords } from "@/utils/storageRescue";
import { useContext } from "react";
import { userHousehold, userStockList } from "../../test/fixtures/userData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let stock: StockListContextType;

function Probe() {
  stock = useContext(StockListContext);
  return null;
}

async function mountApp() {
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter>
        <StockListProvider><SettingProvider><RescueProvider>
          <Probe /><RescueBanner /><Home /><RescueCard />
        </RescueProvider></SettingProvider></StockListProvider>
      </MemoryRouter>
    );
  });
}

async function reload() {
  await act(async () => root.unmount());
  await mountApp();
}

function findButton(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent?.trim()) === label
  );
  if (!button) throw new Error(`找不到按鈕：${label}`);
  return button;
}
const click = (label: string) => act(async () => findButton(label).click());
const store = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));

beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("損壞資料的提醒（ISSUE-023）", () => {
  it("資料正常時不顯示", async () => {
    store("stockList", userStockList);
    store("stockpile_household", userHousehold);
    await mountApp();
    expect(container.textContent).not.toContain("資料不完整");
    expect(container.textContent).not.toContain("損壞的原始資料");
  });

  it("物資損壞：列出缺少的項目、仍顯示天數，重新載入後提醒還在，按下已補齊才消失", async () => {
    store("stockList", [...userStockList, { name: "礦泉水" }, 5]);
    store("stockpile_household", userHousehold);
    await mountApp();
    expect(container.textContent).toContain("無法讀取：礦泉水、第 3 筆");
    expect(container.textContent).toContain("達成率");
    expect(JSON.parse(localStorage.getItem("stockList")!)).toEqual(userStockList);

    await reload();
    expect(container.textContent).toContain("礦泉水");

    await click("物資已補齊");
    expect(container.textContent).not.toContain("資料不完整");
    await reload();
    expect(container.textContent).not.toContain("資料不完整");
    expect(container.textContent).toContain("損壞的原始資料");
  });

  it("家庭成員損壞：補齊前不顯示任何天數", async () => {
    store("stockList", userStockList);
    store("stockpile_household", [...userHousehold, { name: "奶奶" }]);
    await mountApp();
    expect(container.textContent).toContain("無法讀取：奶奶");
    expect(container.textContent).toContain("家庭成員資料不完整");
    expect(container.textContent).not.toContain("達成率");
    expect(container.textContent).not.toContain("家庭生存最短板");
    expect(container.textContent).not.toContain("關鍵物資維度");

    await click("家庭成員已補齊");
    expect(container.textContent).toContain("達成率");
  });

  it("Demo 模式不顯示提醒，也不影響範例資料的天數", async () => {
    store("stockpile_household", "x");
    await mountApp();
    await act(async () => stock.setIsDemo(true));
    expect(container.textContent).not.toContain("資料不完整");
    expect(container.textContent).toContain("達成率");
  });

  it("刪除原始資料要再確認一次，缺少的項目仍保留提醒", async () => {
    localStorage.setItem("stockList", "{oops");
    await mountApp();
    await click("刪除原始資料");
    expect(readRescueRecords()[0].raw).toEqual({ stockList: "{oops" });
    await click("確定刪除");
    expect(readRescueRecords()[0].raw).toBeNull();
    expect(container.textContent).toContain("整份資料無法讀取");

    await click("物資已補齊");
    expect(localStorage.getItem(RESCUE_KEY)).toBeNull();
  });
});

describe("錯誤頁（ISSUE-023）", () => {
  const mountError = async (error: unknown) => {
    root = createRoot(container);
    await act(async () => root.render(<ErrorPage error={error} />));
  };

  it("一般錯誤提供下載與重新載入，不提供略過", async () => {
    await mountError(new Error("x"));
    findButton("下載原始資料");
    findButton("重新載入");
    expect(() => findButton("略過損壞的資料並開啟")).toThrow();
  });

  it("無法保留原始資料時，下載後才能略過；只下載本 App 的資料", async () => {
    localStorage.setItem("stockList", "{oops");
    localStorage.setItem("other-app", "secret");
    let blob: Blob | undefined;
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:x"; }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    await mountError(new RescueStorageError());
    expect(findButton("略過損壞的資料並開啟").disabled).toBe(true);
    await click("下載原始資料");
    expect(JSON.parse(await blob!.text())).toEqual({ stockList: "{oops" });
    expect(findButton("略過損壞的資料並開啟").disabled).toBe(false);
  });
});
