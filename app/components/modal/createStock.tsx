import { useState, useContext, useEffect, useMemo } from "react";
import { X, PackagePlus, Edit } from "lucide-react";
import { toast } from "sonner";
import { type Stock, initialStock, REQUIRED_FIELDS, HIDE_FIELD_TYPE } from "@/interfaces/stock";
import { stockType, stockItemUnit, medicineUnit, volumeUnit, stockFieldLabel, tagAllowedType } from "@/constant/stock";
import { getStockStatus } from "@/utils/stock";
import { StockListContext } from "@/store/stockList";
import { SettingContext } from "@/store/setting";
import { ModalContext } from "@/store/modal";
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type FieldErrors = { name?: string; type?: string };

// 其他缺漏可先存，由儀表板的「待補資料」提醒
function findErrors(stock: Stock): FieldErrors {
  const errors: FieldErrors = {};
  if (!stock.name?.trim()) errors.name = "請填寫名稱";
  if (!stock.type) errors.type = "請選擇分類";
  return errors;
}

export default function CreateModal() {
  const { addStock, updateStock, editStock, setEditStock, stockList, activeTab } = useContext(StockListContext);
  const [newStock, setNewStock] = useState<Stock>(() => editStock || initialStock);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const errors = hasSubmitted ? findErrors(newStock) : {};
  const { stockTags, household, setting } = useContext(SettingContext);
  const { closeModal } = useContext(ModalContext);
  const targetDays = setting?.targetDays || 30;
  const isMedicine = newStock.type === 'medicine';
  const stockVolumeUnits = isMedicine ? medicineUnit : volumeUnit;
  const idName = isMedicine ? 'medicineTagId' : 'feedTagId';
  const isEditing = !!newStock.id;
  const isTagRequired = tagAllowedType.includes(newStock.type);
  const availableTags = stockTags.filter(t => t.appliesToStockType === newStock.type);

  const handleClose = () => {
    setNewStock(initialStock);
    setEditStock(null);
    closeModal();
  };

  const selectedTagUnit = useMemo(() => {
    if (!newStock[idName]) return null;
    const tag = stockTags.find((t) => t.id === newStock[idName]);
    if (tag?.unit) {
      return tag.unit;
    }

    for (const member of household) {
      if (['petStapleFood', 'infantStapleFood'].includes(newStock.type) && member.feedPortions) {
        const portion = member.feedPortions.find(p => p.feedTagId === newStock[idName]);
        if (portion && portion.unit) {
          return portion.unit;
        }
      }
      if (newStock.type === 'medicine' && member.medicineNeeds) {
        const need = member.medicineNeeds.find(n => n.medicineTagId === newStock[idName]);
        if (need && need.unit) {
          return need.unit;
        }
      }
    }
    return null;
  }, [newStock[idName], stockTags, household]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { id, value } = e.target;

    let parsedValue: string | number | undefined = value;
    if (id === 'count' || id === 'totalCalories' || id === 'volume') {
      parsedValue = value === '' ? undefined : Number(value);
    }

    if (id === 'type') {
      setNewStock(prev => ({
        ...prev,
        type: value as any,
        feedTagId: undefined,
        medicineTagId: undefined,
      }));
      return;
    }

    setNewStock(prev => ({ ...prev, [id]: parsedValue }));
  };

  const handleEditStock = () => {
    const firstError = Object.keys(findErrors(newStock))[0];
    if (firstError) {
      setHasSubmitted(true);
      document.getElementById(firstError)?.focus();
      return;
    }

    const stockToAdd = { ...newStock, name: newStock.name.trim(), id: newStock.id || Date.now().toString() };

    if (newStock.id) {
      const oldStock = stockList.find(s => s.id === newStock.id);
      const oldStatus = oldStock ? getStockStatus(oldStock, targetDays) : null;
      const newStatus = getStockStatus(stockToAdd, targetDays);

      const oldWasPriority = oldStatus?.isExpired || oldStatus?.isExpiringSoon || oldStatus?.isLowStock;
      const newIsPriority = newStatus.isExpired || newStatus.isExpiringSoon || newStatus.isLowStock;

      updateStock(stockToAdd.id, stockToAdd);

      if (activeTab === "priority" && oldWasPriority && !newIsPriority) {
        toast("已更新", {
          description: "此項目已移出優先處理清單",
        });
      }
    } else {
      addStock(stockToAdd);
    }

    handleClose();
  };

  const requiredDom = <span className="text-danger ml-1">*</span>;
  const checkIsRequired = (key: keyof Stock) => {
    if (!newStock.type) return false;
    const isRequire = REQUIRED_FIELDS[newStock.type]?.includes(key);
    return isRequire ? requiredDom : "";
  }

  const checkIsAble = (key: keyof Stock) => {
    if (!newStock.type) return true;
    const isHide = HIDE_FIELD_TYPE[newStock.type]?.includes(key);
    return !isHide;
  }

  useEffect(() => {
    if (selectedTagUnit && newStock.volumeUnit !== selectedTagUnit) {
      setNewStock(prev => ({ ...prev, volumeUnit: selectedTagUnit as any }));
    }
  }, [selectedTagUnit, newStock.volumeUnit]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={handleClose}
    >
      <div
        className="bg-card w-full h-dvh sm:h-auto sm:max-h-[85vh] sm:max-w-2xl sm:rounded-xl border-0 sm:border border-border/50 shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex justify-between items-center p-4 md:p-6 border-b border-border/40 bg-muted/20">
          <h2 className="text-lg md:text-xl font-bold flex items-center gap-2 text-foreground">
            {isEditing ? <Edit size={20} className="text-info" /> : <PackagePlus size={20} className="text-primary" />}
            {isEditing ? "編輯物資" : "新增物資"}
          </h2>
          <Button variant="ghost" size="icon" onClick={handleClose} className="text-muted-foreground hover:bg-muted/50 rounded-full h-8 w-8">
            <X size={18} />
          </Button>
        </div>

        {/* Body */}
        <div className="bg-background flex-1 overflow-y-auto p-4 md:p-6">
          <ul className="grid grid-cols-2 gap-x-3 md:gap-x-6 gap-y-3 md:gap-y-4">
            {checkIsAble('name') && <li className="flex flex-col gap-1.5 col-span-2">
              <label htmlFor="name" className="text-sm font-semibold text-muted-foreground">{stockFieldLabel.name}{requiredDom}</label>
              <Input type="text" id="name" value={newStock.name ?? ""} onChange={handleInputChange} className="h-10 border-border/60" placeholder="e.g. 礦泉水, 止痛藥..." aria-invalid={!!errors.name} aria-describedby={errors.name && "name-error"} />
              {errors.name && <p id="name-error" role="alert" className="text-sm text-danger">{errors.name}</p>}
            </li>}

            <li className="flex flex-col gap-1.5">
              <label htmlFor="type" className="text-sm font-semibold text-muted-foreground">{stockFieldLabel.type}{requiredDom}</label>
              <Select value={newStock.type} onValueChange={(value) => handleInputChange({ target: { id: 'type', value } } as React.ChangeEvent<HTMLInputElement | HTMLSelectElement>)}>
                <SelectTrigger id="type" className="h-10 border-border/60" aria-invalid={!!errors.type} aria-describedby={errors.type && "type-error"}>
                  <SelectValue placeholder="選擇分類..." />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(stockType).map(([key, value]) => (
                    <SelectItem key={key} value={key}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.type && <p id="type-error" role="alert" className="text-sm text-danger">{errors.type}</p>}
            </li>

            {isTagRequired && (
              <li className="flex flex-col gap-1.5">
                <label htmlFor={idName} className="text-sm font-semibold text-muted-foreground">{stockFieldLabel[idName]}{requiredDom}</label>
                {availableTags.length === 0 ? (
                  <div className="flex items-center gap-2 p-3 bg-warning/10 text-warning border border-warning/20 rounded-lg text-sm">
                    <span>尚未建立相關{stockFieldLabel[idName]}，請先至「家庭成員」設定中新增{stockType[newStock.type]}設定。</span>
                  </div>
                ) : (
                  <Select value={newStock[idName] || ""} onValueChange={(value) => handleInputChange({ target: { id: idName, value } } as React.ChangeEvent<HTMLInputElement | HTMLSelectElement>)}>
                    <SelectTrigger className="h-10 border-border/60">
                      <SelectValue placeholder={`請選擇${stockFieldLabel[idName]}...`} />
                    </SelectTrigger>
                    <SelectContent>
                      {availableTags.map((tag) => (
                        <SelectItem key={tag.id} value={tag.id}>{tag.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </li>
            )}
            {checkIsAble('count') && <li className="flex flex-col gap-1.5">
              <label htmlFor="count" className="text-sm font-semibold text-muted-foreground">{stockFieldLabel.count}{checkIsRequired("count")}</label>
              <Input type="number" id="count" value={newStock.count ?? ""} onChange={handleInputChange} className="h-10 border-border/60" placeholder="0" />
            </li>}

            {checkIsAble('unit') && <li className="flex flex-col gap-1.5">
              <label htmlFor="unit" className="text-sm font-semibold text-muted-foreground">單位{checkIsRequired("unit")}</label>
              <Select value={newStock.unit} onValueChange={(value) => handleInputChange({ target: { id: 'unit', value } } as React.ChangeEvent<HTMLInputElement | HTMLSelectElement>)}>
                <SelectTrigger className="h-10 border-border/60">
                  <SelectValue placeholder="選擇單位..." />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(stockItemUnit).map(([key, value]) => (
                    <SelectItem key={key} value={key}>{value}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </li>
            }
            {checkIsAble('volume') && <li className="flex flex-col gap-1.5">
              <label htmlFor="volume" className="text-sm font-semibold text-muted-foreground">{stockFieldLabel.volume}{checkIsRequired("volume")}</label>
              <div className="flex flex-col gap-1.5">
                <div className="flex gap-2">
                  <Input type="number" id="volume" value={newStock.volume ?? ""} onChange={handleInputChange} className="h-10 border-border/60" placeholder="e.g. 600" />
                  <Select disabled={!!selectedTagUnit} value={newStock.volumeUnit} onValueChange={(value) => handleInputChange({ target: { id: 'volumeUnit', value } } as React.ChangeEvent<HTMLInputElement | HTMLSelectElement>)}>
                    <SelectTrigger className="h-10 w-24 shrink-0 border-border/60">
                      <SelectValue placeholder="單位" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(stockVolumeUnits).map(([key, value]) => {
                        return <SelectItem key={key} value={key}>{value}</SelectItem>
                      })}
                    </SelectContent>
                  </Select>
                </div>
                {selectedTagUnit && (
                  <span className="text-[11px] text-info font-medium tracking-wide">※ 單位依藥品標籤設定</span>
                )}
              </div>
            </li>}

            {checkIsAble('totalCalories') && <li className="flex flex-col gap-1.5 col-span-2 sm:col-span-1">
              <label htmlFor="totalCalories" className="text-sm font-semibold text-muted-foreground">熱量 (kcal){checkIsRequired("totalCalories")}</label>
              <Input type="number" id="totalCalories" value={newStock.totalCalories ?? ""} onChange={handleInputChange} className="h-10 border-border/60" placeholder="e.g. 250" />
            </li>}

            {checkIsAble('expirationDate') && <li className="flex flex-col gap-1.5">
              <label htmlFor="expirationDate" className="text-sm font-semibold text-muted-foreground">保存期限{checkIsRequired("expirationDate")}</label>
              <Input type="date" id="expirationDate" value={newStock.expirationDate ?? ""} onChange={handleInputChange} className="appearance-none h-10 border-border/60 text-sm md:text-base" />
            </li>}

            {checkIsAble('purchaseDate') && <li className="flex flex-col gap-1.5">
              <label htmlFor="purchaseDate" className="text-sm font-semibold text-muted-foreground">{stockFieldLabel.purchaseDate}{checkIsRequired("purchaseDate")}</label>
              <Input type="date" id="purchaseDate" value={newStock.purchaseDate ?? ""} onChange={handleInputChange} className="appearance-none h-10 border-border/60 text-sm md:text-base" />
            </li>}

            {checkIsAble('remark') && <li className="flex flex-col gap-1.5 col-span-2">
              <label htmlFor="remark" className="text-sm font-semibold text-muted-foreground">{stockFieldLabel.remark}{checkIsRequired("remark")}</label>
              <Input type="text" id="remark" value={newStock.remark ?? ""} onChange={handleInputChange} className="h-10 border-border/60" placeholder="新增一些補充說明..." />
            </li>}
          </ul>
        </div>

        {/* Footer */}
        <div className="shrink-0 p-4 md:p-6 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-border/40 bg-muted/10 flex justify-end gap-3">
          <Button variant="outline" onClick={handleClose} className="px-6 border-border/60 hover:bg-muted/50">
            取消
          </Button>
          <Button
            onClick={handleEditStock}
            className="px-8 shadow-sm"
            disabled={isTagRequired && (!newStock[idName] || availableTags.length === 0)}
          >
            {isEditing ? "儲存更新" : "確認新增"}
          </Button>
        </div>
      </div>
    </div>
  );
}