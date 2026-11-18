import { afterEach, describe, expect, it, vi } from "vitest";

import { getStockStatus, isExpired } from "@/utils/stock";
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

  it("沿用原本的判斷：到期日當天 UTC 午夜（台灣早上 8 點）之後即過期", () => {
    const morning = new Date("2026-11-18T07:59:00+08:00").getTime();
    const afterEight = new Date("2026-11-18T08:01:00+08:00").getTime();
    expect(isExpired({ expirationDate: "2026-11-18" }, morning)).toBe(false);
    expect(isExpired({ expirationDate: "2026-11-18" }, afterEight)).toBe(true);
  });

  it("清單頁的 getStockStatus 使用相同判斷", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const expired = stockList.find((s) => s.id === "food_expired")!;
    const valid = stockList.find((s) => s.id === "food_valid")!;
    expect(getStockStatus(expired).isExpired).toBe(true);
    expect(getStockStatus(valid).isExpired).toBe(false);
  });
});
