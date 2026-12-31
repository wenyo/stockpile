import { useContext, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { RescueContext } from "@/store/rescue";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadJson } from "@/utils/download";

// 只有仍保留損壞的原始資料時才顯示
export default function RescueCard() {
  const { rawRecords, deleteRaw } = useContext(RescueContext);
  const [isConfirming, setIsConfirming] = useState(false);
  if (rawRecords.length === 0) return null;

  return (
    <Card className="border-danger/25 bg-card/40 backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="text-lg">損壞的原始資料</CardTitle>
        <CardDescription>
          這是資料損壞時保留的原始內容，可下載後自行修復或找人協助。這個檔案無法直接匯入。
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isConfirming ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-danger">刪除後無法復原，確定不再需要這份原始資料嗎？</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setIsConfirming(false)}>取消</Button>
              <Button variant="destructive" onClick={() => { deleteRaw(); setIsConfirming(false); }}>確定刪除</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => downloadJson("stockpile_rescue", rawRecords)}>
              <Download size={16} />下載原始資料
            </Button>
            <Button variant="ghost" className="text-muted-foreground" onClick={() => setIsConfirming(true)}>
              <Trash2 size={16} />刪除原始資料
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
