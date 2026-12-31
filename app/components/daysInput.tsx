import { useState } from "react";
import { Input } from "@/components/ui/input";

type DaysInputProps = {
  name: string;
  label: string;
  value: number;
  onCommit: (days: number) => void;
};

// 輸入途中只保存草稿，離開欄位或按 Enter 才送出；是否接受由 onCommit 決定，之後一律顯示實際設定值
export function DaysInput({ name, label, value, onCommit }: DaysInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    onCommit(Number(draft));
  };

  return (
    <Input
      type="number"
      name={name}
      aria-label={label}
      min={1}
      step={1}
      className="h-10 text-center text-lg font-semibold"
      value={draft ?? value}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
    />
  );
}
