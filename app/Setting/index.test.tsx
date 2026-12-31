import { act, useContext } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import SettingPage from "@/Setting";
import { SettingContext, SettingProvider } from "@/store/setting";
import { StockListProvider } from "@/store/stockList";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: React.ContextType<typeof SettingContext>;
let container: HTMLDivElement;
let root: Root;

function Probe() {
  latest = useContext(SettingContext);
  return null;
}

async function mount(setting?: object) {
  if (setting) localStorage.setItem("stockpile_setting", JSON.stringify(setting));
  await act(async () => {
    root.render(<StockListProvider><SettingProvider><Probe /><SettingPage /></SettingProvider></StockListProvider>);
  });
}

const input = (name: string) => container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const saved = () => JSON.parse(localStorage.getItem("stockpile_setting")!);

async function type(name: string, value: string) {
  await act(async () => {
    input(name).focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(name), value);
    input(name).dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function edit(name: string, value: string) {
  await type(name, value);
  await act(async () => input(name).blur());
}

beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("天數設定（ISSUE-008）", () => {
  it("輸入途中可以清空，離開欄位前不改變設定", async () => {
    await mount();
    await type("targetDays", "");
    expect(input("targetDays").value).toBe("");
    expect(latest.setting!.targetDays).toBe(30);
  });

  it("合法的天數在離開欄位後儲存", async () => {
    await mount();
    await edit("targetDays", "45");
    expect(saved()).toEqual({ targetDays: 45, rotationDays: 90 });
  });

  it.each(["", "0", "-3"])("目標天數輸入「%s」時還原並說明原因，畫面與儲存值一致", async (value) => {
    await mount();
    await edit("targetDays", value);
    expect(input("targetDays").value).toBe("30");
    expect(latest.setting!.targetDays).toBe(30);
    expect(container.textContent).toContain("目標天數至少 1 天");
  });

  it("輪替天數小於目標天數時還原並說明原因", async () => {
    await mount();
    await edit("rotationDays", "10");
    expect(input("rotationDays").value).toBe("90");
    expect(latest.setting!.rotationDays).toBe(90);
    expect(container.textContent).toContain("輪替天數不得小於目標天數（30 天）");
  });

  it("目標天數超過輪替天數時，一併提高輪替天數並告知", async () => {
    await mount();
    await edit("targetDays", "120");
    expect(saved()).toEqual({ targetDays: 120, rotationDays: 120 });
    expect(input("rotationDays").value).toBe("120");
    expect(container.textContent).toContain("輪替天數已一併調整為 120 天");
  });

  it("裝置上已存的無效設定，啟動時修正", async () => {
    await mount({ targetDays: 0, rotationDays: 10 });
    expect(latest.setting).toEqual({ targetDays: 30, rotationDays: 30 });
    expect(input("targetDays").value).toBe("30");
  });

  it("匯入備份的無效設定也會修正", async () => {
    await mount();
    await act(async () => latest.replaceSetting({ targetDays: -1, rotationDays: 5 }));
    expect(latest.setting).toEqual({ targetDays: 30, rotationDays: 30 });
  });
});
