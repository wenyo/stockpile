import { X, Upload, TriangleAlert } from "lucide-react";
import { useContext, useState } from "react";
import { toast } from "sonner";
import { StockListContext } from "@/store/stockList";
import { SettingContext, migrateTagsWithUnits } from "@/store/setting";
import { RescueContext } from "@/store/rescue";
import { ModalContext } from "@/store/modal";
import { Button } from "@/components/ui/button";
import { createBackup } from "@/utils/backup";
import { formatLocalDate } from "@/utils/date";
import { IMPORT_UNDO_DAYS, clearImportUndo, saveImportUndo } from "@/utils/importUndo";
import { normalizeSetting } from "@/utils/setting";
import type { RescueSection } from "@/utils/storageRescue";
import { markOnboarded } from "@/utils/onboarding";

const KEEP_CURRENT = "維持現有資料";

function inventoryDate(value: string | undefined): string {
  return value ? formatLocalDate(new Date(value)) : "沒有記錄，匯入後請重新確認庫存";
}

export default function ImportConfirmModal() {
  const { closeModal } = useContext(ModalContext);
  const { stockList, relativeTime, lastInventoryConfirmedAt, replaceStockList, replaceLastInventoryConfirmedAt } = useContext(StockListContext);
  const { setting: currentSetting, household, stockTags, pendingImport, setPendingImport, setImportUndo, replaceSetting, replaceHousehold, replaceStockTags } = useContext(SettingContext);

  const { pendingItems, resolveSections } = useContext(RescueContext);
  const [isUndoUnavailable, setIsUndoUnavailable] = useState(false);

  const data = pendingImport?.data;
  // 顯示匯入後實際生效的天數
  const setting = data?.setting && normalizeSetting(data.setting);

  const summary = [
    { label: "物資", value: data?.stockList ? `${data.stockList.length} 項` : null },
    { label: "家庭成員", value: data?.household ? `${data.household.length} 位` : null },
    { label: "標籤", value: data?.stockTags ? `${data.stockTags.length} 個` : null },
    { label: "目標天數", value: setting ? `${setting.targetDays} 天` : null },
    { label: "輪替天數", value: setting ? `${setting.rotationDays} 天` : null },
    { label: "盤點時間", value: data?.stockList ? inventoryDate(data.lastInventoryConfirmedAt) : null },
  ];

  function handleCancel() {
    setPendingImport(null);
    closeModal();
  }

  function handleConfirm() {
    if (!data || !pendingImport) {
      handleCancel();
      return;
    }
    const sections: RescueSection[] = (["setting", "household", "stockList", "stockTags"] as const).filter((section) => data[section]);
    if (data.stockList) sections.push("lastInventoryConfirmedAt");

    if (isUndoUnavailable) {
      // 使用者已同意不保留；舊的復原點與這次匯入無關，一併清除
      clearImportUndo();
      setImportUndo(null);
    } else if (currentSetting) {
      const undo = {
        importedAt: new Date().toISOString(),
        fileName: pendingImport.fileName,
        previous: createBackup({
          setting: currentSetting,
          household,
          stockList,
          stockTags,
          lastInventoryConfirmedAt: lastInventoryConfirmedAt?.toISOString() ?? null,
        }),
        pendingItems: pendingItems.filter((item) => sections.includes(item.section)),
      };
      if (!saveImportUndo(undo, data)) {
        setIsUndoUnavailable(true);
        return;
      }
      setImportUndo(undo);
    }

    if (data.setting) replaceSetting(data.setting);
    if (data.household) replaceHousehold(data.household);
    if (data.stockList) {
      replaceStockList(data.stockList);
      // 盤點時間跟著物資走；備份沒有記錄時清除，避免舊資料看起來剛盤點過
      replaceLastInventoryConfirmedAt(data.lastInventoryConfirmedAt ? new Date(data.lastInventoryConfirmedAt) : null);
    }
    if (data.stockTags) {
      const { migratedTags } = migrateTagsWithUnits(
        data.stockTags,
        data.household || [],
        data.stockList || []
      );
      replaceStockTags(migratedTags);
    }
    resolveSections(sections);
    markOnboarded();
    toast.success("資料匯入成功");
    setPendingImport(null);
    closeModal();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={handleCancel}>
      <div
        className="bg-card w-full max-w-lg rounded-xl border border-border/50 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex justify-between items-center p-5 md:p-6 border-b border-border/40 bg-muted/20">
          <h2 className="text-xl font-bold flex items-center gap-2 text-foreground">
            <Upload size={22} className="text-primary" />
            確認匯入資料
          </h2>
          <Button variant="ghost" size="icon" onClick={handleCancel} className="text-muted-foreground hover:bg-muted/50 rounded-full h-8 w-8" aria-label="關閉">
            <X size={18} />
          </Button>
        </div>
        <div className="p-5 md:p-6 overflow-y-auto max-h-[calc(90vh-140px)]">
          <p className="text-sm text-muted-foreground">檔案</p>
          <p className="font-semibold text-foreground break-all">{pendingImport?.fileName}</p>

          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-muted-foreground">這份備份</p>
              <p className="font-semibold text-foreground">
                {pendingImport?.exportedAt ? `${formatLocalDate(new Date(pendingImport.exportedAt))}匯出` : "沒有記錄匯出時間"}
              </p>
            </div>
            <div className="bg-muted/50 p-3 rounded-lg">
              <p className="text-muted-foreground">目前資料</p>
              <p className="font-semibold text-foreground">
                {relativeTime?.timeFormat ? `上次盤點：${relativeTime.timeFormat}` : "尚未盤點"}
              </p>
            </div>
          </div>

          <dl className="mt-4 bg-muted/50 p-4 rounded-lg flex flex-col gap-2">
            {summary.map(({ label, value }) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className={value ? "font-semibold text-foreground" : "text-muted-foreground"}>{value ?? KEEP_CURRENT}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 bg-warning/10 text-warning p-3 rounded-lg text-sm font-medium flex items-start gap-2">
            <TriangleAlert size={16} className="shrink-0 mt-0.5" />
            <p>
              {isUndoUnavailable
                ? "瀏覽器空間不足，無法保留目前的資料。繼續匯入後將無法復原，建議先取消，到設定頁備份資料。"
                : `匯入後會完全覆蓋上列區塊目前的資料。目前的資料會自動保留 ${IMPORT_UNDO_DAYS} 天，期間可在設定頁復原。`}
            </p>
          </div>

          <div className="flex justify-end gap-2 mt-6">
            <Button variant="ghost" onClick={handleCancel} className="text-muted-foreground">取消</Button>
            <Button onClick={handleConfirm} className="px-6">{isUndoUnavailable ? "仍要匯入" : "確認匯入"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
