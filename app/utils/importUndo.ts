import { localDaysBetween } from "@/utils/date";
import { isDict, type BackupFile } from "@/utils/backup";
import type { RescueItem } from "@/utils/storageRescue";

// 只能在 useEffect 或事件處理中呼叫（預先算繪沒有 localStorage）
export const IMPORT_UNDO_KEY = "stockpile_importUndo";

// 匯入前的完整資料，只保留最近一次
export type ImportUndo = {
  importedAt: string;
  fileName: string;
  previous: BackupFile;
  pendingItems: RescueItem[]; // 因匯入而視為已補齊的項目，復原時要重新提醒
};

export const IMPORT_UNDO_DAYS = 7;

// 最後可復原的日期（當天仍可復原）
export function getUndoDeadline(undo: ImportUndo): Date {
  const deadline = new Date(undo.importedAt);
  deadline.setDate(deadline.getDate() + IMPORT_UNDO_DAYS);
  return deadline;
}

export function isUndoExpired(undo: ImportUndo, today: number): boolean {
  return localDaysBetween(new Date(undo.importedAt).getTime(), today) > IMPORT_UNDO_DAYS;
}

export function readImportUndo(): ImportUndo | null {
  try {
    const undo: unknown = JSON.parse(localStorage.getItem(IMPORT_UNDO_KEY) ?? "null");
    if (!isDict(undo) || !isDict(undo.previous) || !Array.isArray(undo.pendingItems)) return null;
    const { setting, household, stockList, stockTags } = undo.previous;
    const hasDate = !Number.isNaN(new Date(String(undo.importedAt)).getTime());
    const isValid = hasDate && isDict(setting) && [household, stockList, stockTags].every(Array.isArray);
    return isValid ? (undo as ImportUndo) : null;
  } catch {
    return null;
  }
}

// 空間不足時回傳 false，並維持原本的內容；incoming 是即將寫入的資料，一併確認放得下
export function saveImportUndo(undo: ImportUndo, incoming: unknown): boolean {
  const probeKey = `${IMPORT_UNDO_KEY}_probe`;
  const existing = localStorage.getItem(IMPORT_UNDO_KEY);
  try {
    localStorage.setItem(IMPORT_UNDO_KEY, JSON.stringify(undo));
    localStorage.setItem(probeKey, JSON.stringify(incoming));
    localStorage.removeItem(probeKey);
    return true;
  } catch {
    localStorage.removeItem(IMPORT_UNDO_KEY);
    if (existing !== null) localStorage.setItem(IMPORT_UNDO_KEY, existing);
    return false;
  }
}

export function clearImportUndo(): void {
  localStorage.removeItem(IMPORT_UNDO_KEY);
}
