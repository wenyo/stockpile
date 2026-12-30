import { describe, expect, it } from "vitest";

import { normalizeSetting } from "@/utils/setting";

describe("normalizeSetting（ISSUE-008）", () => {
  it.each([
    ["合法值不變", { targetDays: 45, rotationDays: 120 }, { targetDays: 45, rotationDays: 120 }],
    ["兩者相同時不變", { targetDays: 60, rotationDays: 60 }, { targetDays: 60, rotationDays: 60 }],
    ["目標天數為 0 時用預設值", { targetDays: 0, rotationDays: 90 }, { targetDays: 30, rotationDays: 90 }],
    ["負數用預設值", { targetDays: -5, rotationDays: -1 }, { targetDays: 30, rotationDays: 90 }],
    ["缺少欄位用預設值", {}, { targetDays: 30, rotationDays: 90 }],
    ["小數無條件捨去", { targetDays: 7.9, rotationDays: 14.2 }, { targetDays: 7, rotationDays: 14 }],
    ["輪替小於目標時提高到目標天數", { targetDays: 100, rotationDays: 90 }, { targetDays: 100, rotationDays: 100 }],
    ["不是數字時用預設值", { targetDays: NaN, rotationDays: Infinity }, { targetDays: 30, rotationDays: 90 }],
  ])("%s", (_, input, expected) => {
    expect(normalizeSetting(input)).toEqual(expected);
  });
});
