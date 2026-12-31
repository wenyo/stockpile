import { findHouseholdError, findSettingError, findStockError, findTagError, isDict } from "@/utils/backup";
import { markOnboarded } from "@/utils/onboarding";
import { normalizeSetting } from "@/utils/setting";
import { stockType } from "@/constant/stock";

// 只能在 useEffect 或事件處理中呼叫（預先算繪沒有 localStorage）
export const RESCUE_KEY = "stockpile_rescue";

export type RescueSection = "stockList" | "household" | "stockTags" | "setting" | "lastInventoryConfirmedAt";

export type RescueItem = {
  section: RescueSection;
  index: number | null; // 從 1 起算；null 表示整個區塊
  label: string | null; // 讀不到名稱時為 null
  change: "skipped" | "categoryReset"; // 跳過，或保留但分類改為「其他」
  resolved: boolean;
};

export type RescueRecord = {
  createdAt: string;
  raw: Record<string, string> | null; // 損壞區塊的原始內容；使用者刪除後為 null
  items: RescueItem[];
};

export class RescueStorageError extends Error {
  constructor() {
    super("無法保留損壞的原始資料");
    this.name = "RescueStorageError";
  }
}

type Inspection = { items: RescueItem[]; clean: string | null }; // clean 為 null 時移除該 key

const LIST_CHECKS: Record<string, { section: RescueSection; findError: (item: unknown) => string | null }> = {
  stockList: { section: "stockList", findError: findStockError },
  stockpile_household: { section: "household", findError: findHouseholdError },
  stockpile_stockTags: { section: "stockTags", findError: findTagError },
  stockpile_feedTags: { section: "stockTags", findError: findTagError },
};

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function createItem(section: RescueSection, detail: Partial<RescueItem> = {}): RescueItem {
  return { section, index: null, label: null, change: "skipped", resolved: false, ...detail };
}

function readLabel(item: unknown): string | null {
  if (!isDict(item)) return null;
  return [item.name, item.label].find((v): v is string => typeof v === "string" && v.trim() !== "") ?? null;
}

function resetUnknownCategory(item: unknown): unknown {
  if (!isDict(item) || (typeof item.type === "string" && Object.hasOwn(stockType, item.type))) return item;
  return { ...item, type: "other" };
}

function inspectList(key: string, raw: string): Inspection | null {
  const { section, findError } = LIST_CHECKS[key];
  const list = parseJson(raw);
  if (!Array.isArray(list)) return { items: [createItem(section)], clean: "[]" };

  const items: RescueItem[] = [];
  const kept: unknown[] = [];
  list.forEach((original: unknown, i) => {
    const item = section === "stockList" ? resetUnknownCategory(original) : original;
    const skipped = findError(item) !== null;
    if (!skipped) kept.push(item);
    if (skipped || item !== original) {
      items.push(createItem(section, { index: i + 1, label: readLabel(original), change: skipped ? "skipped" : "categoryReset" }));
    }
  });
  return items.length > 0 ? { items, clean: JSON.stringify(kept) } : null;
}

function inspectSetting(raw: string): Inspection | null {
  const setting = parseJson(raw);
  if (findSettingError(setting) === null) return null;
  return { items: [createItem("setting")], clean: JSON.stringify(normalizeSetting(isDict(setting) ? setting : {})) };
}

function inspectInventoryDate(raw: string): Inspection | null {
  return Number.isNaN(new Date(raw).getTime()) ? { items: [createItem("lastInventoryConfirmedAt")], clean: null } : null;
}

function inspect(key: string): Inspection | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  // 已有新名稱時不會讀取舊名稱
  if (key === "stockpile_feedTags" && localStorage.getItem("stockpile_stockTags")) return null;
  if (key === "stockpile_setting") return inspectSetting(raw);
  if (key === "lastInventoryConfirmedAt") return inspectInventoryDate(raw);
  return inspectList(key, raw);
}

const CHECKED_KEYS = ["stockList", "stockpile_household", "stockpile_stockTags", "stockpile_feedTags", "stockpile_setting", "lastInventoryConfirmedAt"];

// 錯誤頁下載用；同網域可能有其他網站的資料，只取本 App 的 key
export function readRawStorage(): Record<string, string> {
  return Object.fromEntries(
    [...CHECKED_KEYS, RESCUE_KEY, "stockpile_importUndo"].flatMap((key) => {
      const raw = localStorage.getItem(key);
      return raw === null ? [] : [[key, raw]];
    })
  );
}

function parseRecords(raw: string | null): RescueRecord[] | null {
  const records = raw ? parseJson(raw) : [];
  const isValid = Array.isArray(records) && records.every((record) => isDict(record) && Array.isArray(record.items));
  return isValid ? (records as RescueRecord[]) : null;
}

export function readRescueRecords(): RescueRecord[] {
  return parseRecords(localStorage.getItem(RESCUE_KEY)) ?? [];
}

export function writeRescueRecords(records: RescueRecord[]): void {
  if (records.length === 0) localStorage.removeItem(RESCUE_KEY);
  else localStorage.setItem(RESCUE_KEY, JSON.stringify(records));
}

// 啟動讀取前檢查各區塊：先另存原始內容，再把原位置換成可讀取的部分。正常資料不會改動，可重複執行
export function repairStorage({ keepRaw = true }: { keepRaw?: boolean } = {}): void {
  const broken = CHECKED_KEYS.flatMap((key) => {
    const result = inspect(key);
    return result ? [{ key, ...result }] : [];
  });
  if (broken.length === 0) return;

  const raw = Object.fromEntries(broken.map(({ key }) => [key, localStorage.getItem(key)!]));
  const rescueRaw = localStorage.getItem(RESCUE_KEY);
  if (rescueRaw && !parseRecords(rescueRaw)) raw[RESCUE_KEY] = rescueRaw;

  const records = [
    ...readRescueRecords(),
    { createdAt: new Date().toISOString(), raw: keepRaw ? raw : null, items: broken.flatMap(({ items }) => items) },
  ];
  const applyClean = () =>
    broken.forEach(({ key, clean }) => (clean === null ? localStorage.removeItem(key) : localStorage.setItem(key, clean)));

  if (keepRaw) {
    try {
      writeRescueRecords(records);
    } catch {
      throw new RescueStorageError();
    }
    applyClean();
  } else {
    // 空間不足時先清理才寫得進去
    applyClean();
    writeRescueRecords(records);
  }
  // 有過資料就是既有使用者，避免從歡迎視窗進入 Demo
  markOnboarded();
}
