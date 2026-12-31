import { useEffect, useState } from "react";
import { startOfLocalDay } from "@/utils/date";

const CHECK_INTERVAL_MS = 60 * 1000;

// 今天的本地午夜時間戳，跨日時才會改變；背景分頁的計時器可能暫停，所以回到頁面時也檢查
export function useToday(): number {
  const [today, setToday] = useState(() => startOfLocalDay());

  useEffect(() => {
    const refresh = () => setToday(startOfLocalDay());
    refresh();
    const timer = setInterval(refresh, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return today;
}
