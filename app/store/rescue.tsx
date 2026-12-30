import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { StockListContext } from "@/store/stockList";
import {
  readRescueRecords,
  repairStorage,
  writeRescueRecords,
  type RescueItem,
  type RescueRecord,
  type RescueSection,
} from "@/utils/storageRescue";

type RescueContextType = {
  pendingItems: RescueItem[]; // 使用者尚未補齊的項目
  isHouseholdIncomplete: boolean; // 少算成員會讓天數偏高，補齊前不顯示天數
  rawRecords: RescueRecord[]; // 仍保留原始內容的紀錄
  resolveSections: (sections: RescueSection[]) => void;
  deleteRaw: () => void;
};

export const RescueContext = createContext<RescueContextType>({
  pendingItems: [],
  isHouseholdIncomplete: false,
  rawRecords: [],
  resolveSections: () => {},
  deleteRaw: () => {},
});

export function RescueProvider({ children }: { children: ReactNode }) {
  const { isDemo } = useContext(StockListContext);
  const [records, setRecords] = useState<RescueRecord[]>([]);

  useEffect(() => {
    repairStorage();
    setRecords(readRescueRecords());
  }, []);

  // 每次都從 localStorage 讀取最新內容再改；已補齊且沒有原始內容的紀錄不再保留
  const updateRecords = (update: (record: RescueRecord) => RescueRecord) => {
    const next = readRescueRecords()
      .map(update)
      .filter((record) => record.raw !== null || record.items.some((item) => !item.resolved));
    writeRescueRecords(next);
    setRecords(next);
  };

  const resolveSections = (sections: RescueSection[]) =>
    updateRecords((record) => ({
      ...record,
      items: record.items.map((item) => (sections.includes(item.section) ? { ...item, resolved: true } : item)),
    }));

  const deleteRaw = () => updateRecords((record) => ({ ...record, raw: null }));

  // Demo 使用範例資料，與使用者損壞的資料無關
  const pendingItems = useMemo(
    () => (isDemo ? [] : records.flatMap((record) => record.items.filter((item) => !item.resolved))),
    [records, isDemo]
  );
  const rawRecords = useMemo(() => records.filter((record) => record.raw !== null), [records]);
  const isHouseholdIncomplete = pendingItems.some((item) => item.section === "household");

  return (
    <RescueContext.Provider value={{ pendingItems, isHouseholdIncomplete, rawRecords, resolveSections, deleteRaw }}>
      {children}
    </RescueContext.Provider>
  );
}
