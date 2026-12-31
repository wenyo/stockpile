import { useContext, useState } from "react";
import { Undo2 } from "lucide-react";
import { toast } from "sonner";
import { RescueContext } from "@/store/rescue";
import { SettingContext } from "@/store/setting";
import { StockListContext } from "@/store/stockList";
import { Button } from "@/components/ui/button";
import { formatLocalDate } from "@/utils/date";
import { clearImportUndo, getUndoDeadline } from "@/utils/importUndo";

// 有可復原的匯入時才顯示
export default function ImportUndoCard() {
  const { isDemo, replaceStockList, replaceLastInventoryConfirmedAt } = useContext(StockListContext);
  const { importUndo, setImportUndo, replaceSetting, replaceHousehold, replaceStockTags } = useContext(SettingContext);
  const { restorePendingItems } = useContext(RescueContext);
  const [isConfirming, setIsConfirming] = useState(false);
  if (!importUndo || isDemo) return null;

  const { previous, pendingItems, fileName, importedAt } = importUndo;

  const handleUndo = () => {
    replaceSetting(previous.setting);
    replaceHousehold(previous.household);
    replaceStockTags(previous.stockTags);
    replaceStockList(previous.stockList);
    replaceLastInventoryConfirmedAt(previous.lastInventoryConfirmedAt ? new Date(previous.lastInventoryConfirmedAt) : null);
    clearImportUndo(); // 先釋出空間再寫入提醒
    restorePendingItems(pendingItems);
    setImportUndo(null);
    setIsConfirming(false);
    toast.success("已復原為匯入前的資料");
  };

  return (
    <div className="mt-4 p-4 bg-muted/10 border border-border/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0 text-sm">
        <p className="font-semibold text-foreground">上一次匯入：{formatLocalDate(new Date(importedAt))}</p>
        <p className="text-muted-foreground break-all">{fileName}</p>
        <p className="text-muted-foreground">可復原至 {formatLocalDate(getUndoDeadline(importUndo))}，之後自動清除</p>
        {isConfirming && (
          <p className="mt-2 text-warning">
            會還原成匯入前的資料（物資 {previous.stockList.length} 項、家庭成員 {previous.household.length} 位）。匯入後所做的修改會消失，無法找回。
          </p>
        )}
      </div>
      {isConfirming ? (
        <div className="flex gap-2 shrink-0">
          <Button variant="ghost" className="text-muted-foreground" onClick={() => setIsConfirming(false)}>取消</Button>
          <Button onClick={handleUndo}>確定復原</Button>
        </div>
      ) : (
        <Button variant="outline" className="shrink-0 self-start sm:self-center" onClick={() => setIsConfirming(true)}>
          <Undo2 size={16} />復原匯入
        </Button>
      )}
    </div>
  );
}
