import { useContext, useRef, useState } from "react";
import { Plus, Target, RotateCw, UsersRound, Download, Upload, ShieldCheck, Smartphone, Info, MessageCircleQuestionMark } from "lucide-react";
import { getIdentityIcon } from "@/utils/family";
import { type HouseholdMember } from "@/interfaces/family";
import { modalTypeConstant } from "@/interfaces/modal";
import { identityConstants } from "@/constant/family";
import { SettingContext } from "@/store/setting";
import { StockListContext } from "@/store/stockList";
import { ModalContext } from "@/store/modal";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import RescueCard from "@/components/rescueCard";
import { DaysInput } from "@/components/daysInput";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { defaultSetting, type SettingConfig } from "@/utils/setting";
import { BACKUP_VERSION, parseBackup } from "@/utils/backup";

export default function SettingComponent() {
  const { setting, updateSetting, household, setEditHousehold, setDeleteHousehold, stockTags, setPendingImport } = useContext(SettingContext);
  const { isDemo, stockList } = useContext(StockListContext);
  const { openModal } = useContext(ModalContext);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { targetDays, rotationDays } = setting ?? defaultSetting;
  const [daysNotice, setDaysNotice] = useState<{ field: keyof SettingConfig; message: string } | null>(null);

  const commitTargetDays = (input: number) => {
    const days = Math.floor(input);
    if (days < 1) {
      setDaysNotice({ field: "targetDays", message: "目標天數至少 1 天，已還原為原本的設定。" });
      return;
    }
    updateSetting({ targetDays: days });
    setDaysNotice(days > rotationDays ? { field: "rotationDays", message: `輪替天數已一併調整為 ${days} 天，因為不得小於目標天數。` } : null);
  };

  const commitRotationDays = (input: number) => {
    const days = Math.floor(input);
    if (days < targetDays) {
      setDaysNotice({ field: "rotationDays", message: `輪替天數不得小於目標天數（${targetDays} 天），已還原為原本的設定。` });
      return;
    }
    updateSetting({ rotationDays: days });
    setDaysNotice(null);
  };

  const handleExport = () => {
    const data = {
      version: BACKUP_VERSION,
      setting,
      household,
      stockList,
      stockTags,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stockpile_backup_${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 驗證通過才開啟確認視窗，實際覆蓋在 importConfirm 進行
  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isDemo) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = parseBackup(String(event.target?.result ?? ""));
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setPendingImport({ fileName: file.name, data: result.data });
      openModal(modalTypeConstant.IMPORT_CONFIRM);
    };
    reader.onerror = () => toast.error("資料匯入失敗：無法讀取檔案");
    reader.readAsText(file);
  };

  const editMember = (member: HouseholdMember) => {
    setEditHousehold(member);
    openModal(modalTypeConstant.FAMILY);
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 lg:p-8 max-w-[1400px] mx-auto flex flex-col gap-6">
      <div className="flex justify-between items-center mb-2 md:mb-4">
        <h1 className="text-xl md:text-2xl font-bold tracking-tight">設定</h1>
      </div>

      <Card className="border-border/50 bg-card/40 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Target size={20} className="text-muted-foreground" />
            儲備基礎設定
          </CardTitle>
          <CardDescription>管理您家庭物資儲備的基礎參數</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          
          <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between p-4 bg-muted/10 border border-border/40 rounded-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-primary/10 rounded-lg shrink-0 mt-0.5">
                <Target size={18} className="text-primary" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-base text-foreground">目標天數</span>
                <span className="text-sm text-muted-foreground mt-0.5">設定遇到緊急狀況時，期望能維持全家生存的目標天數。</span>
                {daysNotice?.field === "targetDays" && <span role="status" className="text-sm text-warning mt-1">{daysNotice.message}</span>}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 md:w-32">
              <DaysInput name="targetDays" label="目標天數" value={targetDays} onCommit={commitTargetDays} />
              <span className="text-muted-foreground font-medium whitespace-nowrap">天</span>
            </div>
          </div>

          <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between p-4 bg-muted/10 border border-border/40 rounded-xl">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-info/10 rounded-lg shrink-0 mt-0.5">
                <RotateCw size={18} className="text-info" />
              </div>
              <div className="flex flex-col">
                <span className="font-semibold text-base text-foreground">輪替天數</span>
                <span className="text-sm text-muted-foreground mt-0.5">建議定期檢查庫存並將快過期的物資替換掉的天數週期。</span>
                {daysNotice?.field === "rotationDays" && <span role="status" className="text-sm text-warning mt-1">{daysNotice.message}</span>}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 md:w-32">
              <DaysInput name="rotationDays" label="輪替天數" value={rotationDays} onCommit={commitRotationDays} />
              <span className="text-muted-foreground font-medium whitespace-nowrap">天</span>
            </div>
          </div>

        </CardContent>
      </Card>

      <Card className="border-border/50 bg-card/40 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <UsersRound size={20} className="text-muted-foreground" />
            家庭成員
          </CardTitle>
          <CardDescription>新增與管理您的家庭成員，系統會依此計算總熱量與主食需求</CardDescription>
        </CardHeader>
        <CardContent>
          <MessageCircleQuestionMark size={20} onClick={() => openModal(modalTypeConstant.CALCULATOR_INFO)} className="absolute top-5 right-5 cursor-pointer text-muted-foreground hover:bg-muted/60" />
          <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 mt-2">            
            <li 
              id="tour-add-member-btn"
              className="cursor-pointer flex flex-col justify-center items-center bg-transparent p-4 rounded-xl border-2 border-dashed border-border/60 hover:border-primary/50 hover:bg-primary/5 transition-colors gap-2 min-h-[120px]" 
              onClick={() => openModal(modalTypeConstant.FAMILY)}
            >
              <div className="p-2 bg-muted/40 rounded-full">
                <Plus size={24} className="text-muted-foreground" />
              </div>
              <span className="text-sm font-semibold text-muted-foreground">新增成員</span>
            </li>
            
            {household.map((member) => (
              <li 
                key={member.id} 
                id={member.id.includes("tour-demo-member") ? "tour-demo-member" : undefined}
                className="relative group flex flex-col bg-card hover:bg-muted/30 p-4 rounded-xl border border-border/60 hover:border-border transition-colors gap-3 min-h-[120px] overflow-hidden cursor-pointer"
                onClick={() => editMember(member)}
              >
                <div className="flex justify-between items-start">
                  <div className="p-2 bg-muted/40 rounded-full">
                    {getIdentityIcon(member.identity, 26)}
                  </div>
                  <Badge variant="secondary" className="text-xs px-2 py-0.5 opacity-90 font-medium">
                    {identityConstants[member.identity as keyof typeof identityConstants] || member.identity}
                  </Badge>
                </div>
                
                <div className="flex flex-col mt-auto pt-2">
                  <span className="font-bold text-lg text-foreground leading-tight truncate">{member.name}</span>
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <div id="tour-pwa-privacy" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border/50 bg-card/40 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg text-primary">
              <ShieldCheck size={20} />
              隱私聲明：本地端儲存
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground leading-relaxed">
              為了保護您的隱私與物資安全性，本系統採用<strong>本地端儲存 (Local Storage)</strong> 技術。您的所有家庭成員設定與物資資料都僅保存在您目前的瀏覽器中，不會上傳至任何雲端伺服器。
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/50 bg-card/40 backdrop-blur-sm relative">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg text-info">
              <Smartphone size={20} />
              強烈建議安裝 PWA
            </CardTitle>
          </CardHeader>
          <CardContent>
            <MessageCircleQuestionMark size={20} onClick={() => openModal(modalTypeConstant.PWA_NOTICE)} className="absolute top-5 right-5 cursor-pointer text-muted-foreground hover:bg-muted/60" />
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              在遇到斷網的緊急情況下，您仍然需要能夠查看庫存。請將本網頁<strong>「加入主畫面」</strong>以支援離線操作。
            </p>
            <div className="bg-info/10 text-info p-3 rounded-lg text-xs font-medium flex items-start gap-2">
              <Info size={16} className="shrink-0 mt-0.5" />
              <p>如果您已經建立了一些資料，建議您先使用下方的「資料匯出」備份檔案，安裝好 PWA 後再匯入資料，以免切換應用程式導致資料遺失。</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 資料管理 */}
      <Card id="tour-data-management" className="border-border/50 bg-card/40 backdrop-blur-sm">
        <CardHeader>
          <CardTitle className="text-lg">資料管理</CardTitle>
          <CardDescription>備份您的資料或將資料移轉到其他裝置 (例如 PWA App)</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <Button variant="outline" className="border-border/60 gap-2 h-12 text-primary hover:text-primary hover:border-primary/50 hover:bg-primary/5" onClick={handleExport}>
              <Download size={18} />
              備份資料
            </Button>
            <div className="relative">
              <input 
                type="file" 
                accept=".json" 
                className="hidden" 
                ref={fileInputRef} 
                onChange={handleImport}
              />
              <Button variant="outline" disabled={isDemo} className="w-full border-border/60 gap-2 h-12 text-primary hover:text-primary hover:border-primary/50 hover:bg-primary/5" onClick={() => fileInputRef.current?.click()}>
                <Upload size={18} />
                資料匯入
              </Button>
            </div>
          </div>
          {isDemo && (
            <p className="mt-3 text-sm text-muted-foreground">目前在 Demo 模式，請先退出 Demo 模式再匯入資料。</p>
          )}
        </CardContent>
      </Card>
      <RescueCard />
    </div>
  );
}