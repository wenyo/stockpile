import type { HouseholdMember } from "@/interfaces/family";
import type { Stock, Tag } from "@/interfaces/stock";
import type { SettingConfig } from "@/utils/setting";
import { stockType } from "@/constant/stock";
import { identityConstants } from "@/constant/family";

// 匯出與匯入共用；備份格式有不相容變更時遞增
export const BACKUP_VERSION = 1;

// 沒有的區塊代表匯入時維持現有資料
export type BackupData = {
  setting?: SettingConfig;
  household?: HouseholdMember[];
  stockList?: Stock[];
  stockTags?: Tag[];
  lastInventoryConfirmedAt?: string;
};

// 匯出的完整內容，也用來保留匯入前的資料
export type BackupFile = Required<Omit<BackupData, "lastInventoryConfirmedAt">> & {
  version: number;
  exportedAt: string;
  lastInventoryConfirmedAt: string | null;
};

export function createBackup(data: Omit<BackupFile, "version" | "exportedAt">): BackupFile {
  return { version: BACKUP_VERSION, exportedAt: new Date().toISOString(), ...data };
}

export type BackupParseResult =
  | { ok: true; data: BackupData; exportedAt: string | null } // 舊版備份沒有匯出時間
  | { ok: false; message: string };

export const NEWER_VERSION_MESSAGE =
  "此備份檔由較新版本的 Stockpile 匯出。請連上網路並重新整理頁面以更新，再匯入一次。";

type Dict = Record<string, unknown>;

export function isDict(value: unknown): value is Dict {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNil(value: unknown): value is null | undefined {
  return value === null || value === undefined;
}

function isDateString(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(new Date(value).getTime());
}

// 巢狀物件或陣列被當成文字算繪時會讓 React 崩潰
function findNestedField(item: Dict, allowed: string[] = []): string | null {
  for (const [key, value] of Object.entries(item)) {
    if (allowed.includes(key)) continue;
    if (typeof value === "object" && value !== null) return key;
  }
  return null;
}

export function findSettingError(value: unknown): string | null {
  if (!isDict(value)) return "基礎設定的格式不正確";
  for (const key of ["targetDays", "rotationDays"]) {
    const days = value[key];
    if (!isNil(days) && !(typeof days === "number" && Number.isFinite(days))) {
      return "目標天數或輪替天數不是數字";
    }
  }
  return null;
}

function findNeedsError(value: unknown): string | null {
  if (isNil(value)) return null;
  const isValid = Array.isArray(value) && value.every((need) => isDict(need) && !findNestedField(need));
  return isValid ? null : "的需求設定格式不正確";
}

// 以下檢查單筆資料是否會讓 App 崩潰，匯入備份與啟動救援（storageRescue.ts）共用
export function findHouseholdError(member: unknown): string | null {
  if (!isDict(member)) return "的格式不正確";
  if (typeof member.id !== "string") return "缺少 id";
  if (typeof member.name !== "string") return "缺少名稱";
  if (typeof member.identity !== "string" || !Object.hasOwn(identityConstants, member.identity)) {
    return "的身分無法辨識";
  }
  if (findNestedField(member, ["feedPortions", "medicineNeeds"])) return "的欄位格式不正確";
  return findNeedsError(member.feedPortions) ?? findNeedsError(member.medicineNeeds);
}

export function findStockError(stock: unknown): string | null {
  if (!isDict(stock)) return "的格式不正確";
  if (typeof stock.id !== "string") return "缺少 id";
  if (typeof stock.name !== "string") return "缺少名稱";
  if (typeof stock.type !== "string" || !Object.hasOwn(stockType, stock.type)) return "的類別無法辨識";
  return findNestedField(stock) ? "的欄位格式不正確" : null;
}

export function findTagError(tag: unknown): string | null {
  if (!isDict(tag)) return "的格式不正確";
  if (typeof tag.id !== "string") return "缺少 id";
  if (typeof tag.label !== "string") return "缺少名稱";
  return findNestedField(tag) ? "的欄位格式不正確" : null;
}

function validateList(value: unknown, name: string, findError: (item: unknown) => string | null): string | null {
  if (!Array.isArray(value)) return `${name}不是清單格式`;
  for (let i = 0; i < value.length; i++) {
    const error = findError(value[i]);
    if (error) return `${name}第 ${i + 1} 筆${error}`;
  }
  return null;
}

function fail(reason: string): BackupParseResult {
  return { ok: false, message: `資料匯入失敗：${reason}` };
}

// 只擋會讓 App 崩潰的結構問題；任何一筆不合格就整份拒絕
export function parseBackup(text: string): BackupParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return fail("檔案不是有效的 JSON 格式");
  }
  if (!isDict(raw)) return fail("檔案不是 Stockpile 的備份格式");

  if (typeof raw.version !== "number" || !Number.isFinite(raw.version)) {
    return fail("無法辨識備份檔的版本");
  }
  if (raw.version > BACKUP_VERSION) {
    return { ok: false, message: NEWER_VERSION_MESSAGE };
  }

  // 舊版備份的標籤欄位名稱為 feedTags
  const rawTags = isNil(raw.stockTags) ? raw.feedTags : raw.stockTags;

  const error =
    (isNil(raw.setting) ? null : findSettingError(raw.setting)) ??
    (isNil(raw.household) ? null : validateList(raw.household, "家庭成員", findHouseholdError)) ??
    (isNil(raw.stockList) ? null : validateList(raw.stockList, "物資", findStockError)) ??
    (isNil(rawTags) ? null : validateList(rawTags, "標籤", findTagError)) ??
    (isNil(raw.lastInventoryConfirmedAt) || isDateString(raw.lastInventoryConfirmedAt) ? null : "盤點時間的格式不正確");
  if (error) return fail(error);

  const data: BackupData = {};
  if (!isNil(raw.setting)) data.setting = raw.setting as SettingConfig;
  if (!isNil(raw.household)) data.household = raw.household as HouseholdMember[];
  if (!isNil(raw.stockList)) data.stockList = raw.stockList as Stock[];
  if (!isNil(rawTags)) data.stockTags = rawTags as Tag[];
  if (isDateString(raw.lastInventoryConfirmedAt)) data.lastInventoryConfirmedAt = raw.lastInventoryConfirmedAt;
  return { ok: true, data, exportedAt: isDateString(raw.exportedAt) ? raw.exportedAt : null };
}
