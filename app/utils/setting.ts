export type SettingConfig = {
  targetDays: number;
  rotationDays: number;
};

export const defaultSetting: SettingConfig = {
  targetDays: 30,
  rotationDays: 90,
};

// 目標天數至少 1，輪替天數不小於目標天數；無效值改用預設值（舊資料與備份可能存有 0、負數或缺少欄位）
export function normalizeSetting(setting: Partial<SettingConfig>): SettingConfig {
  const toDays = (value: number | undefined, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback;
  const targetDays = toDays(setting.targetDays, defaultSetting.targetDays);
  return { targetDays, rotationDays: Math.max(targetDays, toDays(setting.rotationDays, defaultSetting.rotationDays)) };
}
