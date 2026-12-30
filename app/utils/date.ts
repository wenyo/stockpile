const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfLocalDay(time: number = Date.now()): number {
  return new Date(time).setHours(0, 0, 0, 0);
}

// 兩個時間相差幾個本地日期；換成 UTC 午夜再相減，避免日光節約時間造成誤差
export function localDaysBetween(from: number, to: number): number {
  const toUtcMidnight = (time: number) => {
    const date = new Date(time);
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  };
  return (toUtcMidnight(to) - toUtcMidnight(from)) / DAY_MS;
}

// 本地日期 YYYY-MM-DD
export function toLocalDateString(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatLocalDate(date: Date): string {
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}
