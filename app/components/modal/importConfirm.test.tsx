import { act, useContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ImportConfirmModal from "@/components/modal/importConfirm";
import { StockListContext, StockListProvider, type StockListContextType } from "@/store/stockList";
import { SettingContext, SettingProvider } from "@/store/setting";
import ImportUndoCard from "@/components/importUndoCard";
import { IMPORT_UNDO_KEY } from "@/utils/importUndo";
import { RescueProvider } from "@/store/rescue";
import { readRescueRecords } from "@/utils/storageRescue";
import type { BackupData } from "@/utils/backup";
import { userHousehold, userSetting, userStockList, userStockTags } from "../../../test/fixtures/userData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Snapshot = {
  stock: StockListContextType;
  setting: React.ContextType<typeof SettingContext>;
};

let latest: Snapshot;

function Probe() {
  latest = {
    stock: useContext(StockListContext),
    setting: useContext(SettingContext),
  };
  return null;
}

let container: HTMLDivElement;
let root: Root;

async function renderWithPending(data: BackupData, exportedAt: string | null = null) {
  await act(async () => {
    root.render(
      <StockListProvider>
        <SettingProvider>
          <RescueProvider>
            <Probe />
            <ImportConfirmModal />
            <ImportUndoCard />
          </RescueProvider>
        </SettingProvider>
      </StockListProvider>
    );
  });
  await act(async () => latest.setting.setPendingImport({ fileName: "backup.json", data, exportedAt }));
}

async function clickButton(label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (b) => b.textContent?.trim() === label
  );
  if (!button) throw new Error(`找不到按鈕：${label}`);
  await act(async () => button.click());
}

function summaryText() {
  return Array.from(container.querySelectorAll("dl > div")).map((row) => row.textContent);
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
  vi.restoreAllMocks();
});

describe("匯入確認視窗（ISSUE-003）", () => {
  const fullBackup: BackupData = {
    setting: userSetting,
    household: userHousehold,
    stockList: userStockList,
    stockTags: userStockTags,
  };

  it("顯示檔名與各區塊摘要", async () => {
    await renderWithPending(fullBackup);

    expect(container.textContent).toContain("backup.json");
    expect(summaryText()).toEqual([
      "物資1 項",
      "家庭成員1 位",
      "標籤1 個",
      "目標天數45 天",
      "輪替天數120 天",
      "盤點時間沒有記錄，匯入後請重新確認庫存",
    ]);
  });

  it("檔案沒有的區塊標示為維持現有資料", async () => {
    await renderWithPending({ stockList: userStockList });

    expect(summaryText()).toEqual([
      "物資1 項",
      "家庭成員維持現有資料",
      "標籤維持現有資料",
      "目標天數維持現有資料",
      "輪替天數維持現有資料",
      "盤點時間沒有記錄，匯入後請重新確認庫存",
    ]);
  });

  it("按「確認匯入」後才覆蓋資料並寫入 localStorage", async () => {
    await renderWithPending(fullBackup);

    expect(latest.stock.stockList).toEqual([]);
    expect(latest.setting.household).toEqual([]);

    await clickButton("確認匯入");

    expect(latest.stock.stockList).toEqual(userStockList);
    expect(latest.setting.household).toEqual(userHousehold);
    expect(latest.setting.stockTags).toEqual(userStockTags);
    expect(latest.setting.setting).toEqual(userSetting);
    expect(latest.setting.pendingImport).toBeNull();

    expect(JSON.parse(localStorage.getItem("stockList") ?? "[]")).toEqual(userStockList);
    expect(JSON.parse(localStorage.getItem("stockpile_household") ?? "[]")).toEqual(userHousehold);
    expect(JSON.parse(localStorage.getItem("stockpile_stockTags") ?? "[]")).toEqual(userStockTags);
    expect(localStorage.getItem("has-onboarded")).toBe("true");
  });

  it("按「取消」時不變更任何資料", async () => {
    await renderWithPending(fullBackup);

    await clickButton("取消");

    expect(latest.stock.stockList).toEqual([]);
    expect(latest.setting.household).toEqual([]);
    expect(latest.setting.stockTags).toEqual([]);
    expect(latest.setting.pendingImport).toBeNull();
    expect(localStorage.getItem("has-onboarded")).toBeNull();
  });

  it("只匯入部分區塊時，其他區塊維持現有資料", async () => {
    localStorage.setItem("stockpile_household", JSON.stringify(userHousehold));
    await renderWithPending({ stockList: userStockList });

    await clickButton("確認匯入");

    expect(latest.stock.stockList).toEqual(userStockList);
    expect(latest.setting.household).toEqual(userHousehold);
  });

  it("標籤沒有單位時，依成員需求與物資補上單位", async () => {
    const { unit: _unit, ...tagWithoutUnit } = userStockTags[0];
    await renderWithPending({ stockTags: [tagWithoutUnit] });

    await clickButton("確認匯入");

    expect(latest.setting.stockTags).toEqual([{ ...tagWithoutUnit, unit: "g" }]);
  });

  it("只有備份包含的區塊視為已補齊（ISSUE-023）", async () => {
    localStorage.setItem("stockList", "{oops");
    localStorage.setItem("stockpile_household", "{oops");
    await renderWithPending({ stockList: userStockList });

    await clickButton("確認匯入");

    const items = readRescueRecords()[0].items;
    expect(items.map((item) => [item.section, item.resolved])).toEqual([["stockList", true], ["household", false]]);
  });
});

describe("盤點時間、匯出時間與復原匯入（ISSUE-012）", () => {
  const INVENTORY = "2026-10-01T04:00:00.000Z";
  const currentStock = [{ ...userStockList[0], id: "current", name: "目前的罐頭" }];
  const storeCurrent = () => {
    localStorage.setItem("stockList", JSON.stringify(currentStock));
    localStorage.setItem("stockpile_household", JSON.stringify(userHousehold));
    localStorage.setItem("lastInventoryConfirmedAt", INVENTORY);
  };

  it("並列備份的匯出時間與目前資料的盤點時間", async () => {
    storeCurrent();
    await renderWithPending({ stockList: userStockList }, "2026-10-03T04:00:00.000Z");
    expect(container.textContent).toContain("2026 年 10 月 3 日匯出");
    expect(container.textContent).toContain("上次盤點：");
  });

  it("舊版備份沒有匯出時間、尚未盤點時明確說明", async () => {
    await renderWithPending({ stockList: userStockList });
    expect(container.textContent).toContain("沒有記錄匯出時間");
    expect(container.textContent).toContain("尚未盤點");
  });

  it("匯入備份的盤點時間", async () => {
    storeCurrent();
    await renderWithPending({ stockList: userStockList, lastInventoryConfirmedAt: "2026-08-01T04:00:00.000Z" });
    await clickButton("確認匯入");
    expect(localStorage.getItem("lastInventoryConfirmedAt")).toBe("2026-08-01T04:00:00.000Z");
  });

  it("備份有物資但沒有盤點時間時清除，沒有物資時維持現有盤點時間", async () => {
    storeCurrent();
    await renderWithPending({ household: [] });
    await clickButton("確認匯入");
    expect(localStorage.getItem("lastInventoryConfirmedAt")).toBe(INVENTORY);

    await act(async () => latest.setting.setPendingImport({ fileName: "b.json", data: { stockList: [] }, exportedAt: null }));
    await clickButton("確認匯入");
    expect(localStorage.getItem("lastInventoryConfirmedAt")).toBeNull();
  });

  it("確認復原後，所有區塊回到匯入前，且不能重複復原", async () => {
    storeCurrent();
    await renderWithPending({ setting: userSetting, household: [], stockList: userStockList, stockTags: userStockTags });
    await clickButton("確認匯入");
    expect(latest.stock.stockList).toEqual(userStockList);

    await clickButton("復原匯入");
    expect(latest.stock.stockList).toEqual(userStockList);
    await clickButton("確定復原");

    expect(JSON.parse(localStorage.getItem("stockList")!)).toEqual(currentStock);
    expect(JSON.parse(localStorage.getItem("stockpile_household")!)).toEqual(userHousehold);
    expect(JSON.parse(localStorage.getItem("stockpile_stockTags")!)).toEqual([]);
    expect(latest.setting.setting).toEqual({ targetDays: 30, rotationDays: 90 });
    expect(localStorage.getItem("lastInventoryConfirmedAt")).toBe(INVENTORY);
    expect(localStorage.getItem(IMPORT_UNDO_KEY)).toBeNull();
    await expect(clickButton("復原匯入")).rejects.toThrow();
  });

  it("重新載入後仍可復原", async () => {
    storeCurrent();
    await renderWithPending({ stockList: userStockList });
    await clickButton("確認匯入");
    await act(async () => root.unmount());
    root = createRoot(container);
    await renderWithPending({ stockList: [] });
    await clickButton("復原匯入");
    await clickButton("確定復原");
    expect(latest.stock.stockList).toEqual(currentStock);
  });

  it("復原時，因匯入而略過的損壞提醒會回來（ISSUE-023）", async () => {
    localStorage.setItem("stockpile_household", "{oops");
    await renderWithPending({ household: userHousehold });
    await clickButton("確認匯入");
    const pending = () => readRescueRecords().flatMap((r) => r.items.filter((i) => !i.resolved)).map((i) => i.section);
    expect(pending()).toEqual([]);
    await clickButton("復原匯入");
    await clickButton("確定復原");
    expect(pending()).toEqual(["household"]);
  });

  it("空間不足以保留目前資料時，先不匯入並提醒，再次確認才覆蓋", async () => {
    storeCurrent();
    await renderWithPending({ stockList: userStockList });
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith(IMPORT_UNDO_KEY)) throw new Error("QuotaExceededError");
      setItem.call(this, key, value);
    });
    await clickButton("確認匯入");
    expect(latest.stock.stockList).toEqual(currentStock);
    expect(container.textContent).toContain("無法復原");

    await clickButton("仍要匯入");
    expect(latest.stock.stockList).toEqual(userStockList);
    await expect(clickButton("復原匯入")).rejects.toThrow();
  });

  describe("復原期限", () => {
    const at = (day: string) => vi.setSystemTime(new Date(`${day}T12:00:00`));
    const remount = async () => {
      await act(async () => root.unmount());
      root = createRoot(container);
      await act(async () => {
        root.render(
          <StockListProvider><SettingProvider><RescueProvider><ImportUndoCard /></RescueProvider></SettingProvider></StockListProvider>
        );
      });
    };

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      at("2026-12-30");
      storeCurrent();
      await renderWithPending({ stockList: userStockList });
      await clickButton("確認匯入");
    });
    afterEach(() => vi.useRealTimers());

    it("標示期限，第 7 天仍可復原", async () => {
      expect(container.textContent).toContain("可復原至 2027 年 1 月 6 日");
      at("2027-01-06");
      await remount();
      await clickButton("復原匯入");
      await clickButton("確定復原");
      expect(JSON.parse(localStorage.getItem("stockList")!)).toEqual(currentStock);
    });

    it("第 8 天自動清除，匯入後的資料不受影響", async () => {
      at("2027-01-07");
      await remount();
      expect(container.textContent).not.toContain("上一次匯入");
      expect(localStorage.getItem(IMPORT_UNDO_KEY)).toBeNull();
      expect(JSON.parse(localStorage.getItem("stockList")!)).toEqual(userStockList);
    });

    it("App 開著跨日時也會清除", async () => {
      at("2027-01-07");
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("focus"));
      });
      expect(container.textContent).not.toContain("上一次匯入");
      expect(localStorage.getItem(IMPORT_UNDO_KEY)).toBeNull();
    });
  });
});
