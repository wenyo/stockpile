import { afterEach, describe, expect, it, vi } from "vitest";

import { daysUntil, getExpiryStatus, getStockStatus, isExpired } from "@/utils/stock";
import { NOW, stockList } from "../../test/fixtures/expiredStock";

afterEach(() => {
  vi.useRealTimers();
});

describe("isExpired（ISSUE-004）", () => {
  it("到期時間早於現在時為過期", () => {
    expect(isExpired({ expirationDate: "2026-01-01" }, NOW)).toBe(true);
  });

  it("到期時間晚於現在時未過期", () => {
    expect(isExpired({ expirationDate: "2027-12-31" }, NOW)).toBe(false);
  });

  it.each([
    ["空字串", ""],
    ["未填", undefined],
  ])("沒有到期日（%s）時視為未過期", (_, expirationDate) => {
    expect(isExpired({ expirationDate }, NOW)).toBe(false);
  });

  it("清單頁的 getStockStatus 使用相同判斷", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const expired = stockList.find((s) => s.id === "food_expired")!;
    const valid = stockList.find((s) => s.id === "food_valid")!;
    expect(getStockStatus(expired, 30).isExpired).toBe(true);
    expect(getStockStatus(valid, 30).isExpired).toBe(false);
  });
});

describe("到期判斷（ISSUE-010）", () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime();

  it.each([
    ["前一天", at(17, 12), 1],
    ["當天剛過午夜", at(18, 0, 1), 0],
    ["當天早上 8 點前", at(18, 7, 59), 0],
    ["當天早上 8 點後", at(18, 8, 1), 0],
    ["當天深夜", at(18, 23, 59), 0],
    ["隔天剛過午夜", at(19, 0, 1), -1],
  ])("以本地日期計算天數，同一天內結果不變：%s", (_, now, expected) => {
    expect(daysUntil("2026-11-18", now)).toBe(expected);
  });

  it("跨月、跨年與日期格式錯誤", () => {
    expect(daysUntil("2027-01-01", new Date(2026, 11, 31, 23).getTime())).toBe(1);
    expect(daysUntil("不是日期", at(18, 12))).toBeNull();
  });

  it("到期當天仍可使用，隔天才算過期", () => {
    expect(isExpired({ expirationDate: "2026-11-18" }, at(18, 23, 59))).toBe(false);
    expect(isExpired({ expirationDate: "2026-11-18" }, at(19, 0, 1))).toBe(true);
  });

  it.each([
    ["2026-11-17", "expired"],
    ["2026-11-18", "expiringSoon"],
    ["2026-12-18", "expiringSoon"], // 30 天
    ["2026-12-19", "rotation"], // 31 天
    ["2027-02-16", "rotation"], // 90 天
    ["2027-02-17", null],
    ["", null],
  ])("到期日 %s 的分類為 %s", (expirationDate, expected) => {
    expect(getExpiryStatus({ expirationDate }, { targetDays: 30, rotationDays: 90 }, at(18, 12))).toBe(expected);
  });

  it("清單頁的即將到期以目標天數判斷", () => {
    const stock = { ...stockList[0], expirationDate: "2027-01-02" }; // 45 天後
    expect(getStockStatus(stock, 30, at(18, 12)).isExpiringSoon).toBe(false);
    expect(getStockStatus(stock, 60, at(18, 12)).isExpiringSoon).toBe(true);
  });
});
