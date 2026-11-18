import { useContext, useMemo } from "react";
import { REQUIRED_FIELDS, type MissingInfoItem, type Stock, frequencyType } from "@/interfaces/stock";
import type { HouseholdMember } from "@/interfaces/family";
import { stockType, notRequiredType } from "@/constant/stock";
import { StockListContext } from "@/store/stockList";
import { SettingContext } from "@/store/setting";
import { isExpired } from "@/utils/stock";

export type TagStats = {
  dailyNeed: number;
  stockTotal: number; // 只計未過期庫存
  expiredTotal: number;
  days: number;
  label: string;
  appliesToStockType?: string;
};

// 過期庫存不計入天數，另外換算成「若也用上可多撐幾天」供畫面揭露
export type ExpiredBreakdown = {
  rawDays: number; // 未捨去，供分段進度條使用
  rawDaysWithExpired: number;
  expiredExtraDays: number; // 整數，計入過期庫存後可多撐的天數
};

export type CategoryTagSummary = {
  hasRequirement: boolean;
  days: number;
  bottleneck: string;
  tags: Record<string, TagStats>;
  expired: ExpiredBreakdown;
};

export type SpecialNeedsStatus = {
  infant: CategoryTagSummary | null;
  pet: CategoryTagSummary | null;
  medicine: CategoryTagSummary | null;
};

type SpecialCategory = keyof SpecialNeedsStatus;

const SPECIAL_CATEGORIES: Record<SpecialCategory, {
  stockTypeTarget: "infantStapleFood" | "petStapleFood" | "medicine";
  idName: "feedTagId" | "medicineTagId";
  fallbackBottleneck: string;
}> = {
  infant: { stockTypeTarget: "infantStapleFood", idName: "feedTagId", fallbackBottleneck: "未設定主食" },
  pet: { stockTypeTarget: "petStapleFood", idName: "feedTagId", fallbackBottleneck: "未設定主食" },
  medicine: { stockTypeTarget: "medicine", idName: "medicineTagId", fallbackBottleneck: "未設定藥品" },
};

const EMPTY_BREAKDOWN: ExpiredBreakdown = { rawDays: 0, rawDaysWithExpired: 0, expiredExtraDays: 0 };

// 單筆物資對各維度的貢獻量；加總與「已排除 N 項」共用同一套規則
export function stockCalories(stock: Stock): number {
  return (Number(stock.count) || 0) * (Number(stock.totalCalories) || 0);
}

export function stockWater(stock: Stock): number {
  if (stock.type !== "water") return 0;
  const count = Number(stock.count) || 0;
  // 舊資料以 ml 為計數單位且未填 volume 時，視為每件 1ml
  const fallbackVolume = (stock.unit as string) === "ml" ? 1 : 0;
  return count * (Number(stock.volume) || fallbackVolume);
}

function stockTagAmount(stock: Stock): number {
  const count = stock.type === "medicine"
    ? (stock.count !== undefined && stock.count !== null ? Number(stock.count) : 1)
    : (Number(stock.count) || 0);
  return count * (Number(stock.volume) || 1);
}

function dailyWaterNeed(household: HouseholdMember[]): number {
  let total = 0;
  for (const member of household) {
    total += member.dailyMlWater || 0;
    member.feedPortions?.forEach((portion) => {
      if (!portion.waterAmount) return;
      const freqValue = portion.frequencyValue || 1;
      total += portion.frequencyType === frequencyType.TIMES_PER_DAY
        ? portion.waterAmount * freqValue
        : portion.waterAmount / freqValue;
    });
  }
  return total;
}

function dailyKcalNeed(household: HouseholdMember[]): number {
  return household.reduce((acc, member) => acc + (member.dailyKcalNeed || 0), 0);
}

function toBreakdown(rawDays: number, rawDaysWithExpired: number): ExpiredBreakdown {
  return {
    rawDays,
    rawDaysWithExpired,
    expiredExtraDays: Math.floor(rawDaysWithExpired) - Math.floor(rawDays),
  };
}

function amountBreakdown(valid: number, expired: number, dailyNeed: number): ExpiredBreakdown {
  if (dailyNeed <= 0) return EMPTY_BREAKDOWN;
  return toBreakdown(valid / dailyNeed, (valid + expired) / dailyNeed);
}

function hasRequirement(category: SpecialCategory, household: HouseholdMember[]): boolean {
  if (category === "medicine") {
    return household.some((m) => m.medicineNeeds?.some((n) => !!n.medicineTagId));
  }
  return household.some((m) => m.identity === category);
}

// 各標籤的每日需求量；成員需求沒用到的標籤不列入
function collectTagNeeds(
  category: SpecialCategory,
  household: HouseholdMember[],
): Record<string, number> {
  const needs: Record<string, number> = {};
  household.forEach((member) => {
    if (category !== "medicine" && member.identity !== category) return;
    const portions = category === "medicine"
      ? (member.medicineNeeds || []).map((n) => ({ ...n, tagId: n.medicineTagId }))
      : (member.feedPortions || []).map((p) => ({ ...p, tagId: p.feedTagId }));
    portions.forEach((portion) => {
      if (!portion.tagId) return;
      const freqValue = portion.frequencyValue || 1;
      const dailyAmount = portion.frequencyType === frequencyType.TIMES_PER_DAY
        ? portion.amount * freqValue
        : portion.amount / freqValue;
      needs[portion.tagId] = (needs[portion.tagId] || 0) + dailyAmount;
    });
  });
  return needs;
}

function matchTagId(stock: Stock, category: SpecialCategory): string | undefined {
  const { stockTypeTarget, idName } = SPECIAL_CATEGORIES[category];
  return stock.type === stockTypeTarget ? stock[idName] : undefined;
}

export function computeCategorySummary(params: {
  category: SpecialCategory;
  household: HouseholdMember[];
  stockList: Stock[];
  stockTags: { id: string; label: string; appliesToStockType?: string }[];
  now: number;
}): CategoryTagSummary | null {
  const { category, household, stockList, stockTags, now } = params;
  if (!hasRequirement(category, household)) return null;

  const tags: Record<string, TagStats> = {};
  Object.entries(collectTagNeeds(category, household)).forEach(([tagId, dailyNeed]) => {
    const tag = stockTags.find((t) => t.id === tagId);
    tags[tagId] = {
      dailyNeed,
      stockTotal: 0,
      expiredTotal: 0,
      days: 0,
      label: tag?.label || "未知標籤",
      appliesToStockType: tag?.appliesToStockType,
    };
  });

  stockList.forEach((stock) => {
    const tagId = matchTagId(stock, category);
    if (!tagId || !tags[tagId]) return;
    if (isExpired(stock, now)) {
      tags[tagId].expiredTotal += stockTagAmount(stock);
    } else {
      tags[tagId].stockTotal += stockTagAmount(stock);
    }
  });

  const { fallbackBottleneck } = SPECIAL_CATEGORIES[category];
  const tagEntries = Object.values(tags);
  if (tagEntries.length === 0) {
    return { hasRequirement: true, days: 0, bottleneck: fallbackBottleneck, tags, expired: EMPTY_BREAKDOWN };
  }

  // 類別天數取各標籤最少者；含過期的天數也各自取最少，避免被單一標籤的過期量誇大
  let categoryDays = Infinity;
  let rawDays = Infinity;
  let rawDaysWithExpired = Infinity;
  let bottleneckLabel = "";
  tagEntries.forEach((s) => {
    const raw = s.dailyNeed > 0 ? s.stockTotal / s.dailyNeed : 0;
    const rawWithExpired = s.dailyNeed > 0 ? (s.stockTotal + s.expiredTotal) / s.dailyNeed : 0;
    s.days = Math.floor(raw);
    if (s.days < categoryDays) {
      categoryDays = s.days;
      bottleneckLabel = s.label;
    }
    rawDays = Math.min(rawDays, raw);
    rawDaysWithExpired = Math.min(rawDaysWithExpired, rawWithExpired);
  });

  return {
    hasRequirement: true,
    days: categoryDays,
    bottleneck: bottleneckLabel || fallbackBottleneck,
    tags,
    expired: toBreakdown(rawDays, rawDaysWithExpired),
  };
}

// 過期但若未過期會讓任一維度庫存增加的物資
export function countExcludedExpired(params: {
  stockList: Stock[];
  household: HouseholdMember[];
  now: number;
}): number {
  const { stockList, household, now } = params;
  const neededTags = (Object.keys(SPECIAL_CATEGORIES) as SpecialCategory[]).map((category) => ({
    category,
    tagIds: hasRequirement(category, household) ? collectTagNeeds(category, household) : {},
  }));

  return stockList.filter((stock) => {
    if (!isExpired(stock, now)) return false;
    if (stockCalories(stock) > 0 || stockWater(stock) > 0) return true;
    return neededTags.some(({ category, tagIds }) => {
      const tagId = matchTagId(stock, category);
      return !!tagId && tagId in tagIds && stockTagAmount(stock) > 0;
    });
  }).length;
}

export function useDashboardStats() {
  const { stockList } = useContext(StockListContext);
  const { household, setting, stockTags } = useContext(SettingContext);

  const currentSetting = setting || { targetDays: 30, rotationDays: 90 };

  // 頁面開著時不會隨日期更新（docs/ISSUES.md 第 14 項）
  const now = useMemo(() => Date.now(), [stockList]);

  const { validStock, expiredStock } = useMemo(() => {
    const validStock: Stock[] = [];
    const expiredStock: Stock[] = [];
    stockList.forEach((stock) => (isExpired(stock, now) ? expiredStock : validStock).push(stock));
    return { validStock, expiredStock };
  }, [stockList, now]);

  // 總熱量（不含過期物資）
  const currentCalories = useMemo(() => {
    return validStock.reduce((acc, stock) => acc + stockCalories(stock), 0);
  }, [validStock]);

  const expiredCalories = useMemo(() => {
    return expiredStock.reduce((acc, stock) => acc + stockCalories(stock), 0);
  }, [expiredStock]);

  const kcalNeed = useMemo(() => dailyKcalNeed(household), [household]);

  // 目標熱量
  const targetCalories = useMemo(() => {
    return kcalNeed * currentSetting.targetDays;
  }, [kcalNeed, currentSetting.targetDays]);

  // 剩餘熱量
  const remainingCalories = useMemo(() => {
    return targetCalories - currentCalories < 0 ? 0 : targetCalories - currentCalories;
  }, [targetCalories, currentCalories]);

  // 目前飲水量（不含過期物資）
  const currentWater = useMemo(() => {
    return validStock.reduce((acc, stock) => acc + stockWater(stock), 0);
  }, [validStock]);

  const expiredWater = useMemo(() => {
    return expiredStock.reduce((acc, stock) => acc + stockWater(stock), 0);
  }, [expiredStock]);

  const waterNeed = useMemo(() => dailyWaterNeed(household), [household]);

  // 目標飲水量
  const targetWater = useMemo(() => {
    return waterNeed === 0 ? 0 : Math.floor(waterNeed * currentSetting.targetDays);
  }, [waterNeed, currentSetting.targetDays]);

  // 剩餘飲水量
  const remainingWater = useMemo(() => {
    return targetWater - currentWater < 0 ? 0 : targetWater - currentWater;
  }, [targetWater, currentWater]);

  const foodExpired = useMemo(
    () => amountBreakdown(currentCalories, expiredCalories, kcalNeed),
    [currentCalories, expiredCalories, kcalNeed],
  );

  const waterExpired = useMemo(
    () => amountBreakdown(currentWater, expiredWater, waterNeed),
    [currentWater, expiredWater, waterNeed],
  );

  // 生存天數
  const survivalFoodDays = useMemo(() => Math.floor(foodExpired.rawDays), [foodExpired]);

  // 缺口天數
  const foodGapDays = useMemo(() => {
    return currentSetting.targetDays - survivalFoodDays < 0 ? 0 : currentSetting.targetDays - survivalFoodDays;
  }, [currentSetting.targetDays, survivalFoodDays]);

  // 飲水天數
  const survivalWaterDays = useMemo(() => Math.floor(waterExpired.rawDays), [waterExpired]);

  // 飲水缺口天數
  const gapWaterDays = useMemo(() => {
    return currentSetting.targetDays - survivalWaterDays < 0 ? 0 : currentSetting.targetDays - survivalWaterDays;
  }, [currentSetting.targetDays, survivalWaterDays]);

  // 在輪替天數內的物資
  const withinRotationDaysStock = useMemo(() => {
    return stockList.filter((stock) => {
      if (!stock.expirationDate) return false;
      const today = new Date();
      const expirationDate = new Date(stock.expirationDate);
      const days = Math.floor((expirationDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return days <= currentSetting.rotationDays && days > currentSetting.targetDays;
    });
  }, [stockList, currentSetting.rotationDays, currentSetting.targetDays]);

  // 即將到期物資
  const expiringSoonStock = useMemo(() => {
    return stockList.filter((stock) => {
      if (!stock.expirationDate) return false;
      const today = new Date();
      const expirationDate = new Date(stock.expirationDate);
      const days = Math.floor((expirationDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return days <= currentSetting.targetDays && days > 0;
    });
  }, [stockList, currentSetting.targetDays]);

  // 缺少資訊物資
  const missingInfoStock: MissingInfoItem[] = useMemo(() => {
    let result:MissingInfoItem[] = []
    stockList.forEach((stock) => {
      const requiredFields = REQUIRED_FIELDS[stock.type];
      const missingFields = requiredFields.filter(field => !stock[field]);
      if (missingFields.length > 0) {
        result.push({ stock, missingFields });
      }
    })
    return result;
  }, [stockList]);

  // 三大特殊需求狀態：嬰兒主食、寵物主食、必要用藥
  const specialNeedsStatus = useMemo<SpecialNeedsStatus>(() => {
    const summarize = (category: SpecialCategory) =>
      computeCategorySummary({ category, household, stockList, stockTags, now });
    return {
      infant: summarize("infant"),
      pet: summarize("pet"),
      medicine: summarize("medicine"),
    };
  }, [household, stockList, stockTags, now]);

  const excludedExpiredCount = useMemo(
    () => countExcludedExpired({ stockList, household, now }),
    [stockList, household, now],
  );

  // 各自獨立的 Tag 統計
  const infantTagStats = useMemo(() => specialNeedsStatus.infant?.tags || {}, [specialNeedsStatus]);
  const petTagStats = useMemo(() => specialNeedsStatus.pet?.tags || {}, [specialNeedsStatus]);
  const medicineTagStats = useMemo(() => specialNeedsStatus.medicine?.tags || {}, [specialNeedsStatus]);

  // 向後相容：合併嬰兒與寵物 tag 的 feedTagStats
  const feedTagStats = useMemo(() => {
    return { ...infantTagStats, ...petTagStats };
  }, [infantTagStats, petTagStats]);

  // 缺乏的物資種類（全部過期的類別仍視為已儲備）
  const missingTypeStock = useMemo(() => {
    let allTypes = Object.keys(stockType) as Array<keyof typeof stockType>;

    if (!specialNeedsStatus.infant) {
      allTypes = allTypes.filter(type => type !== 'infantStapleFood');
    }
    if (!specialNeedsStatus.pet) {
      allTypes = allTypes.filter(type => type !== 'petStapleFood');
    }
    if (!specialNeedsStatus.medicine) {
      allTypes = allTypes.filter(type => type !== 'medicine');
    }

    const existingTypes = stockList.map((stock) => stock.type as string);
    return allTypes.filter((type) => !notRequiredType.includes(type) && !existingTypes.includes(type));
  }, [stockList, specialNeedsStatus]);

  // 生存天數 (五大維度共同取最小值)
  const survivalDays = useMemo(() => {
    const days = [survivalFoodDays, survivalWaterDays];
    if (specialNeedsStatus.infant) days.push(specialNeedsStatus.infant.days);
    if (specialNeedsStatus.pet) days.push(specialNeedsStatus.pet.days);
    if (specialNeedsStatus.medicine) days.push(specialNeedsStatus.medicine.days);
    return Math.min(...days);
  }, [survivalFoodDays, survivalWaterDays, specialNeedsStatus]);

  const progressPercent = useMemo(() => {
    return Math.round(Math.min(100, (survivalDays / currentSetting.targetDays) * 100));
  }, [survivalDays, currentSetting.targetDays]);

  return {
    household,
    setting,
    progressPercent,
    // kcal
    currentCalories,
    targetCalories,
    remainingCalories,
    // day
    survivalDays,
    survivalFoodDays,
    foodGapDays,
    survivalWaterDays,
    gapWaterDays,
    // water
    currentWater,
    targetWater,
    remainingWater,
    // expired
    foodExpired,
    waterExpired,
    excludedExpiredCount,
    // stock
    withinRotationDaysStock,
    expiringSoonStock,
    expiredStock,
    missingInfoStock,
    stockCount: stockList.length,
    missingTypeStock,
    // special needs status
    specialNeedsStatus,
    infantTagStats,
    petTagStats,
    medicineTagStats,
    // backward compatibility
    feedTagStats,
  };
}
