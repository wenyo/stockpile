import { toLocalDateString } from "@/utils/date";

// 檔名附上本地日期
export function downloadJson(prefix: string, data: unknown): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${prefix}_${toLocalDateString(new Date())}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
