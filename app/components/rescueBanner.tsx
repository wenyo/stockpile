import { useContext } from "react";
import { AlertTriangle } from "lucide-react";
import { NavLink } from "react-router";
import { RescueContext } from "@/store/rescue";
import { Button } from "@/components/ui/button";
import type { RescueItem, RescueSection } from "@/utils/storageRescue";

const SECTION_LABELS: Record<RescueSection, string> = {
  stockList: "物資",
  household: "家庭成員",
  stockTags: "標籤",
  setting: "基礎設定",
  lastInventoryConfirmedAt: "盤點時間",
};

const MAX_NAMES = 10;

function joinNames(items: RescueItem[]): string {
  const names = items.slice(0, MAX_NAMES).map((item) => item.label ?? `第 ${item.index} 筆`).join("、");
  return items.length > MAX_NAMES ? `${names}等 ${items.length} 筆` : names;
}

function describe(section: RescueSection, items: RescueItem[]): string[] {
  if (section === "setting") return ["部分天數無法讀取，已改用預設值，請確認目標天數與輪替天數。"];
  if (section === "lastInventoryConfirmedAt") return ["上次確認庫存的時間無法讀取，請重新確認庫存。"];

  const lines: string[] = [];
  const skipped = items.filter((item) => item.change === "skipped" && item.index !== null);
  const reset = items.filter((item) => item.change === "categoryReset");
  if (items.some((item) => item.index === null)) lines.push("整份資料無法讀取，目前從空白開始。");
  if (skipped.length > 0) lines.push(`無法讀取：${joinNames(skipped)}`);
  if (reset.length > 0) lines.push(`分類無法辨識，已改為「其他」且不列入天數，請重新選擇分類：${joinNames(reset)}`);
  if (section === "household") lines.push("成員補齊前，暫不顯示可支撐天數，避免高估。");
  return lines;
}

export default function RescueBanner() {
  const { pendingItems, resolveSections } = useContext(RescueContext);
  if (pendingItems.length === 0) return null;

  const sections = (Object.keys(SECTION_LABELS) as RescueSection[])
    .map((section) => ({ section, items: pendingItems.filter((item) => item.section === section) }))
    .filter(({ items }) => items.length > 0);

  return (
    <div className="px-3 pt-3 sm:px-4 sm:pt-4 md:px-6 md:pt-6 lg:px-8 lg:pt-8 max-w-[1400px] mx-auto">
      <section aria-label="資料不完整" className="p-3.5 sm:p-4 rounded-xl border bg-danger/10 border-danger/25">
        <h2 className="flex items-center gap-2 font-bold text-sm sm:text-base text-danger">
          <AlertTriangle className="shrink-0" size={20} />
          資料不完整：部分資料損壞，無法讀取
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-foreground/80">
          請對照實際狀況補齊，或到<NavLink to="/setting" className="mx-1 font-semibold text-primary hover:underline">設定頁</NavLink>匯入備份、下載損壞的原始資料。
        </p>
        <ul className="mt-3 flex flex-col divide-y divide-border/40">
          {sections.map(({ section, items }) => (
            <li key={section} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0 text-xs sm:text-sm">
                <span className="font-semibold text-foreground">{SECTION_LABELS[section]}</span>
                {describe(section, items).map((line) => (
                  <p key={line} className="text-foreground/80 break-words">{line}</p>
                ))}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0 self-start sm:self-center"
                aria-label={`${SECTION_LABELS[section]}已補齊`}
                onClick={() => resolveSections([section])}
              >
                我已補齊
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
