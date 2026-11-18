import type { HouseholdMember } from "@/interfaces/family";
import type { Stock, Tag } from "@/interfaces/stock";

// 測試以此時間為「現在」，到期日在此之前的物資視為已過期
export const NOW = new Date("2026-11-18T12:00:00+08:00").getTime();

const EXPIRED = "2026-01-01";
const VALID = "2027-12-31";

// 成人每日 2000 kcal、2000 ml；寵物吃兩種主食，各一個標籤
export const household: HouseholdMember[] = [
  { id: "m_adult", identity: "adult", name: "成人", dailyKcalNeed: 2000, dailyMlWater: 2000 },
  {
    id: "m_pet",
    identity: "pet",
    name: "狗",
    dailyMlWater: 0,
    feedPortions: [
      { feedTagId: "tag_dry", amount: 100, frequencyType: "timesPerDay", frequencyValue: 1 },
      { feedTagId: "tag_can", amount: 1, frequencyType: "timesPerDay", frequencyValue: 1 },
    ],
  },
];

export const stockTags: Tag[] = [
  { id: "tag_dry", label: "乾糧", appliesToStockType: "petStapleFood", unit: "g" },
  { id: "tag_can", label: "主食罐", appliesToStockType: "petStapleFood", unit: "unit" },
  { id: "tag_unused", label: "沒人吃的飼料", appliesToStockType: "petStapleFood", unit: "g" },
];

function stock(partial: Partial<Stock> & Pick<Stock, "id" | "name" | "type">): Stock {
  return {
    count: 1,
    unit: "piece",
    totalCalories: undefined,
    volume: undefined,
    expirationDate: VALID,
    ...partial,
  };
}

export const stockList: Stock[] = [
  // 食物：有效 17500 kcal（8.75 天），過期 15000 kcal（含過期共 16.25 天）
  stock({ id: "food_valid", name: "罐頭", type: "food", totalCalories: 17000 }),
  stock({ id: "food_no_date", name: "餅乾", type: "food", totalCalories: 500, expirationDate: "" }),
  stock({ id: "food_expired", name: "過期乾糧", type: "food", totalCalories: 15000, expirationDate: EXPIRED }),
  // 飲水：全部過期，相當於 15 天
  stock({ id: "water_expired", name: "瓶裝水", type: "water", count: 15, volume: 2000, expirationDate: EXPIRED }),
  // 寵物乾糧：有效 3 天、過期 10 天；主食罐：有效 8 天
  stock({ id: "dry_valid", name: "乾糧（新）", type: "petStapleFood", volume: 300, feedTagId: "tag_dry" }),
  stock({ id: "dry_expired", name: "乾糧（舊）", type: "petStapleFood", volume: 1000, feedTagId: "tag_dry", expirationDate: EXPIRED }),
  stock({ id: "can_valid", name: "主食罐", type: "petStapleFood", count: 8, volume: 1, feedTagId: "tag_can" }),
  // 過期但本來就不計入天數
  stock({ id: "mask_expired", name: "口罩", type: "medical", count: 5, expirationDate: EXPIRED }),
  stock({ id: "unused_tag_expired", name: "別的飼料", type: "petStapleFood", volume: 500, feedTagId: "tag_unused", expirationDate: EXPIRED }),
  stock({ id: "food_no_kcal_expired", name: "沒填熱量的食物", type: "food", expirationDate: EXPIRED }),
];

// 過期且原本會計入天數的物資
export const EXCLUDED_IDS = ["food_expired", "water_expired", "dry_expired"];
