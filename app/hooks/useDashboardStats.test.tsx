import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useDashboardStats } from "@/hooks/useDashboardStats";
import StatusSummary from "@/components/dashboard/statusSummary";
import StockRisk from "@/components/dashboard/stockRisk";
import StatusInfoModal from "@/components/modal/statusInfo";
import { StockListProvider } from "@/store/stockList";
import { SettingProvider } from "@/store/setting";
import type { HouseholdMember } from "@/interfaces/family";
import type { Stock } from "@/interfaces/stock";
import { EXCLUDED_IDS, NOW, household, stockList, stockTags } from "../../test/fixtures/expiredStock";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Stats = ReturnType<typeof useDashboardStats>;
let stats: Stats;

function Probe() {
  stats = useDashboardStats();
  return null;
}

let container: HTMLDivElement;
let root: Root;

async function render(data: { stockList: Stock[]; household: HouseholdMember[] }, withStockRisk = false) {
  localStorage.setItem("stockList", JSON.stringify(data.stockList));
  localStorage.setItem("stockpile_household", JSON.stringify(data.household));
  localStorage.setItem("stockpile_stockTags", JSON.stringify(stockTags));
  await act(async () => {
    root.render(
      <StockListProvider>
        <SettingProvider>
          <Probe />
          {withStockRisk && <StockRisk />}
        </SettingProvider>
      </StockListProvider>
    );
  });
}

const byId = (ids: string[]) => stockList.filter((s) => ids.includes(s.id));
const withoutExpired = stockList.filter((s) => !s.expirationDate || s.expirationDate > "2026-11-18");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe("useDashboardStats：過期物資（ISSUE-004）", () => {
  describe("部分物資過期", () => {
    beforeEach(async () => {
      await render({ stockList, household });
    });

    it("總熱量與食物天數只計未過期物資（含沒有到期日的物資）", () => {
      expect(stats.currentCalories).toBe(17500);
      expect(stats.survivalFoodDays).toBe(8);
    });

    it("食物的過期庫存換算為可多撐的天數，以未捨去的值計算", () => {
      expect(stats.foodExpired.rawDays).toBeCloseTo(8.75);
      expect(stats.foodExpired.rawDaysWithExpired).toBeCloseTo(16.25);
      expect(stats.foodExpired.expiredExtraDays).toBe(8);
    });

    it("飲水全部過期時天數為 0，另有 15 天的過期庫存", () => {
      expect(stats.currentWater).toBe(0);
      expect(stats.survivalWaterDays).toBe(0);
      expect(stats.waterExpired.expiredExtraDays).toBe(15);
    });

    it("全部過期的類別仍不列為未儲備", () => {
      expect(stats.missingTypeStock).not.toContain("water");
    });

    it("多標籤類別：天數取最少的標籤，過期天數不被單一標籤的過期量誇大", () => {
      const pet = stats.specialNeedsStatus.pet!;
      expect(pet.tags.tag_dry.days).toBe(3);
      expect(pet.tags.tag_dry.expiredTotal).toBe(1000);
      expect(pet.tags.tag_can.days).toBe(8);
      expect(pet.days).toBe(3);
      expect(pet.bottleneck).toBe("乾糧");
      // 乾糧含過期可撐 13 天，但主食罐只有 8 天，所以只多 5 天
      expect(pet.expired.expiredExtraDays).toBe(5);
    });

    it("整體天數取各維度最小值，與資源瓶頸分析一致", () => {
      expect(stats.survivalDays).toBe(
        Math.min(stats.survivalFoodDays!, stats.survivalWaterDays!, stats.specialNeedsStatus.pet!.days!)
      );
      expect(stats.survivalDays).toBe(0);
      expect(stats.progressPercent).toBe(0);
    });

    it("已排除 N 項只計原本會計入天數的過期物資", () => {
      expect(stats.excludedExpiredCount).toBe(EXCLUDED_IDS.length);
    });

    it("已過期清單仍包含所有過期物資", () => {
      expect(stats.expiredStock.map((s) => s.id).sort()).toEqual(
        stockList.filter((s) => s.expirationDate === "2026-01-01").map((s) => s.id).sort()
      );
    });
  });

  it("沒有過期物資時，數值與排除前相同且沒有補充資訊", async () => {
    await render({ stockList: withoutExpired, household });

    expect(stats.currentCalories).toBe(17500);
    expect(stats.excludedExpiredCount).toBe(0);
    expect(stats.foodExpired.expiredExtraDays).toBe(0);
    expect(stats.waterExpired.expiredExtraDays).toBe(0);
    expect(stats.specialNeedsStatus.pet!.expired.expiredExtraDays).toBe(0);
    expect(stats.expiredStock).toEqual([]);
  });

  it("只有不計入天數的過期物資時，不顯示排除數量", async () => {
    await render({ stockList: byId(["food_valid", "mask_expired", "unused_tag_expired", "food_no_kcal_expired"]), household });

    expect(stats.expiredStock).toHaveLength(3);
    expect(stats.excludedExpiredCount).toBe(0);
  });

  it("所有物資都過期時，各維度天數為 0", async () => {
    await render({ stockList: byId(["food_expired", "water_expired", "dry_expired"]), household });

    expect(stats.currentCalories).toBe(0);
    expect(stats.survivalFoodDays).toBe(0);
    expect(stats.survivalWaterDays).toBe(0);
    expect(stats.specialNeedsStatus.pet!.days).toBe(0);
    expect(stats.survivalDays).toBe(0);
    expect(stats.foodExpired.expiredExtraDays).toBe(7);
    expect(stats.excludedExpiredCount).toBe(3);
  });

  it("每日需求為 0 時不換算過期庫存的天數", async () => {
    const petOnly = household.filter((m) => m.identity === "pet");
    await render({ stockList, household: petOnly });

    expect(stats.foodExpired).toEqual({ rawDays: 0, rawDaysWithExpired: 0, expiredExtraDays: 0 });
    expect(stats.waterExpired.expiredExtraDays).toBe(0);
  });
});

describe("資源瓶頸分析的呈現（ISSUE-004）", () => {
  it("有過期庫存的維度顯示分段進度條與補充文字，並顯示圖例", async () => {
    await render({ stockList, household }, true);
    const text = container.textContent ?? "";

    expect(text).toContain("另有相當於 15 天用量的過期庫存");
    expect(text).toContain("另有相當於 8 天用量的過期庫存");
    expect(text).toContain("另有相當於 5 天用量的過期庫存");
    expect(container.querySelectorAll('[data-slot="segmented-progress"]')).toHaveLength(3);
    expect(text).toContain("有效庫存");
    expect(text).toContain("過期庫存");
    // 最短板是飲水（0 天，另有過期庫存）
    expect(text).toContain("另有過期庫存，建議檢視並更換。");
  });

  it("過期與有效庫存合計超過目標天數時，進度條不超過 100%", async () => {
    const bigExpired = { ...stockList.find((s) => s.id === "water_expired")!, count: 100 };
    await render({ stockList: [bigExpired], household }, true);

    const bar = container.querySelector('[data-slot="segmented-progress"]')!;
    const expired = bar.querySelector<HTMLElement>('[data-segment="expired"]')!;
    expect(expired.style.width).toBe("100%");
    expect(container.textContent).toContain("另有相當於 100 天用量的過期庫存");
  });

  it("沒有過期庫存時維持原本的呈現", async () => {
    await render({ stockList: withoutExpired, household }, true);
    const text = container.textContent ?? "";

    expect(container.querySelector('[data-slot="segmented-progress"]')).toBeNull();
    expect(text).not.toContain("過期庫存");
    expect(text).toContain("建議優先補充。");
  });
});

describe("到期分類（ISSUE-010）", () => {
  it("今天到期的物資計入天數，並列為即將到期", async () => {
    const today = { ...stockList.find((s) => s.id === "food_valid")!, expirationDate: "2026-11-18" };
    await render({ stockList: [today], household });

    expect(stats.survivalFoodDays).toBe(8);
    expect(stats.expiringSoonStock.map((s) => s.id)).toEqual(["food_valid"]);
    expect(stats.expiredStock).toEqual([]);
  });

  it("頁面開著跨日後，昨天到期的物資改列為已過期，並從天數中排除（ISSUE-014）", async () => {
    const today = { ...stockList.find((s) => s.id === "food_valid")!, expirationDate: "2026-11-18" };
    await render({ stockList: [today], household });

    vi.setSystemTime(new Date(2026, 10, 19, 0, 1));
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(stats.survivalFoodDays).toBe(0);
    expect(stats.expiredStock.map((s) => s.id)).toEqual(["food_valid"]);
  });

  it("每筆物資只會落在一種分類", async () => {
    const dates = ["2026-11-17", "2026-11-18", "2026-12-18", "2026-12-19", "2027-02-16", "2027-02-17"];
    await render({ stockList: dates.map((expirationDate, i) => ({ ...stockList[0], id: String(i), expirationDate })), household });

    expect(stats.expiredStock.map((s) => s.id)).toEqual(["0"]);
    expect(stats.expiringSoonStock.map((s) => s.id)).toEqual(["1", "2"]);
    expect(stats.withinRotationDaysStock.map((s) => s.id)).toEqual(["3", "4"]);
  });
});

describe("總熱量只計家庭食物（ISSUE-006）", () => {
  const withCalories = (type: Stock["type"]) =>
    ({ ...stockList[0], id: type, type, count: 1, totalCalories: 9999, feedTagId: undefined }) as Stock;

  it("嬰幼兒與寵物的主食、副食品有填熱量時，不計入全家熱量", async () => {
    const food = stockList.find((s) => s.id === "food_valid")!;
    const others = (["infantStapleFood", "infantNonStapleFood", "petStapleFood", "petNonStapleFood"] as const).map(withCalories);
    await render({ stockList: [food, ...others], household });

    expect(stats.currentCalories).toBe(17000);
    expect(stats.survivalFoodDays).toBe(8);
  });

  it("切換分類後殘留熱量的飲水不計入", async () => {
    await render({ stockList: [withCalories("water")], household });
    expect(stats.currentCalories).toBe(0);
  });

  it("不計入天數的過期寵物副食品，不算在已排除的項數內", async () => {
    await render({ stockList: [{ ...withCalories("petNonStapleFood"), expirationDate: "2026-01-01" }], household });
    expect(stats.excludedExpiredCount).toBe(0);
  });
});

describe("容量未填或為 0（ISSUE-009）", () => {
  const medicineMember: HouseholdMember = {
    ...household[0],
    medicineNeeds: [{ medicineTagId: "tag_med", amount: 1, frequencyType: "timesPerDay", frequencyValue: 1 }],
  };
  const medicine = (volume: number | undefined): Stock =>
    ({ ...stockList[0], id: "med", type: "medicine", count: 1, volume, medicineTagId: "tag_med" });

  it.each([
    ["已用完", 0, 0],
    ["未填", undefined, 0],
    ["剩 5 錠", 5, 5],
  ])("藥品%s時的天數", async (_, volume, expected) => {
    await render({ stockList: [medicine(volume)], household: [medicineMember] });
    expect(stats.specialNeedsStatus.medicine!.days).toBe(expected);
  });

  it("主食未填容量時以 0 計算，並列為待補資料", async () => {
    const dry = { ...stockList.find((s) => s.id === "dry_valid")!, count: 500, volume: undefined };
    await render({ stockList: [dry], household });

    expect(stats.specialNeedsStatus.pet!.tags.tag_dry.days).toBe(0);
    expect(stats.missingInfoStock[0].missingFields).toContain("volume");
  });
});

describe("未設定需求的項目（ISSUE-007）", () => {
  const [adult, pet] = household;
  const valid = stockList.filter((s) => s.expirationDate !== "2026-01-01");
  const water: Stock = { ...stockList.find((s) => s.id === "water_expired")!, id: "water", expirationDate: "2027-12-31" };
  const petWithoutFeed: HouseholdMember = { ...pet, feedPortions: [] };

  // 狀態卡片使用 NavLink，需要 Router
  async function renderScreen(data: { stockList: Stock[]; household: HouseholdMember[] }) {
    localStorage.setItem("stockList", JSON.stringify(data.stockList));
    localStorage.setItem("stockpile_household", JSON.stringify(data.household));
    localStorage.setItem("stockpile_stockTags", JSON.stringify(stockTags));
    await act(async () => {
      root.render(
        <MemoryRouter>
          <StockListProvider>
            <SettingProvider>
              <Probe />
              <StatusSummary />
              <StockRisk />
            </SettingProvider>
          </StockListProvider>
        </MemoryRouter>
      );
    });
    return container.textContent ?? "";
  }

  it("只有寵物的家庭：食物沒有需求，不拉低整體天數，也不提醒", async () => {
    await render({ stockList: [...valid, water], household: [{ ...pet, dailyMlWater: 500 }] });

    expect(stats.survivalFoodDays).toBeNull();
    expect(stats.survivalWaterDays).toBe(60);
    expect(stats.survivalDays).toBe(3); // 乾糧
    expect(stats.unsetNeeds).toEqual([]);
  });

  it("寵物沒設定主食：不拉低整體天數，但明顯提醒", async () => {
    const text = await renderScreen({ stockList: [...valid, water], household: [adult, petWithoutFeed] });

    expect(stats.specialNeedsStatus.pet!.days).toBeNull();
    expect(stats.survivalDays).toBe(8);
    expect(stats.unsetNeeds).toEqual(["pet"]);
    expect(text).toContain("寵物主食尚未設定需求");
    expect(text).toContain("未設定需求");
    expect(text).not.toContain("庫存耗盡需補充");
  });

  it("同類成員只有一位沒設定時，仍計算其他成員並提醒", async () => {
    await render({ stockList: [...valid, water], household: [adult, pet, { ...petWithoutFeed, id: "m_pet2" }] });

    expect(stats.specialNeedsStatus.pet!.days).toBe(3);
    expect(stats.unsetNeeds).toEqual(["pet"]);
  });

  it("單次用量為 0 的標籤視為未設定，不影響其他標籤", async () => {
    const [dry, can] = pet.feedPortions!;
    await render({ stockList: [...valid, water], household: [adult, { ...pet, feedPortions: [{ ...dry, amount: 0 }, can] }] });

    expect(stats.specialNeedsStatus.pet!.tags.tag_dry.days).toBeNull();
    expect(stats.specialNeedsStatus.pet!.days).toBe(8);
    expect(stats.specialNeedsStatus.pet!.bottleneck).toBe("主食罐");
  });

  it("成人缺少熱量或飲水需求時提醒", async () => {
    await render({ stockList: valid, household: [{ ...adult, dailyKcalNeed: 0, dailyMlWater: 0 }] });
    expect(stats.unsetNeeds).toEqual(["food", "water"]);
  });

  it("沒有家庭成員時，顯示未設定需求與設定入口，不顯示 0 天與準備不足", async () => {
    const text = await renderScreen({ stockList: valid, household: [] });

    expect(stats.survivalDays).toBeNull();
    expect(stats.progressPercent).toBeNull();
    expect(text).toContain("尚未設定家庭需求");
    expect(text).not.toContain("準備不足");
    expect(text).not.toContain("家庭生存最短板");
    expect(container.querySelector('a[href="/setting"]')).not.toBeNull();
  });

  it("有需求但沒有庫存時，仍是 0 天", async () => {
    const text = await renderScreen({ stockList: [], household: [adult] });
    expect(stats.survivalDays).toBe(0);
    expect(text).toContain("準備不足");
  });
});

describe("達成率與準備等級（ISSUE-026）", () => {
  const [adult] = household;

  // 食物與飲水都剛好可撐 days 天
  async function renderDays(days: number, targetDays: number) {
    const food: Stock = { ...stockList[0], id: "food", type: "food", count: days, totalCalories: 2000 };
    const water: Stock = { ...stockList[0], id: "water", type: "water", count: days, volume: 2000 };
    localStorage.setItem("stockList", JSON.stringify([food, water]));
    localStorage.setItem("stockpile_household", JSON.stringify([adult]));
    localStorage.setItem("stockpile_setting", JSON.stringify({ targetDays, rotationDays: 999 }));
    await act(async () => {
      root.render(
        <MemoryRouter>
          <StockListProvider>
            <SettingProvider>
              <Probe />
              <div id="summary"><StatusSummary /></div>
              <div id="risk"><StockRisk /></div>
              <div id="info"><StatusInfoModal /></div>
            </SettingProvider>
          </StockListProvider>
        </MemoryRouter>
      );
    });
  }

  const summary = () => container.querySelector("#summary")!;
  const barTransform = () => summary().querySelector<HTMLElement>('[data-slot="progress-indicator"]')!.style.transform;

  it.each([
    [99, 99, "中度準備", "translateX(-1%)"],
    [100, 100, "充足準備", "translateX(-0%)"],
    [199, 199, "充足準備", "translateX(-0%)"],
    [200, 200, "高度準備", "translateX(-0%)"],
    [2000, 2000, "高度準備", "translateX(-0%)"],
  ])("目標 100 天、可撐 %i 天：達成率為 %i，等級為%s，進度條不超出範圍", async (days, percent, level, transform) => {
    await renderDays(days, 100);

    expect(stats.progressPercent).toBe(percent);
    expect(summary().textContent).toContain(`${percent}%`);
    expect(summary().textContent).toContain(level);
    expect(barTransform()).toBe(transform);
  });

  it("未達標時不會因進位顯示為 100%", async () => {
    await renderDays(299, 300);

    expect(stats.progressPercent).toBe(99);
    expect(summary().textContent).toContain("中度準備");
    expect(container.querySelector("#risk")!.textContent).not.toContain("100%");
  });

  it("剛好整除時不受浮點數誤差影響", async () => {
    await renderDays(29, 100); // 0.29 * 100 = 28.999999999999996
    expect(stats.progressPercent).toBe(29);
  });

  it("說明表的對應天數，是真正能達到該等級的最少天數", async () => {
    await renderDays(1, 5); // 25% 為 1.25 天，需要 2 天
    const rows = Array.from(container.querySelectorAll("#info tbody tr"));
    expect(rows.find((row) => row.textContent!.includes("基礎準備"))!.textContent).toContain("2 天以上");
  });
});
