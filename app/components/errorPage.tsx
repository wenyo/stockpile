import { useState } from "react";
import { Button } from "@/components/ui/button";
import { downloadJson } from "@/utils/download";
import { RescueStorageError, readRawStorage, repairStorage } from "@/utils/storageRescue";

type ErrorPageProps = { error: unknown; isNotFound?: boolean };

// 在所有 Provider 之外算繪，不可使用 Context
export default function ErrorPage({ error, isNotFound = false }: ErrorPageProps) {
  const [hasDownloaded, setHasDownloaded] = useState(false);
  const home = import.meta.env.BASE_URL;

  if (isNotFound) {
    return (
      <main className="pt-16 p-4 container mx-auto flex flex-col items-start gap-4">
        <h1 className="text-2xl font-bold">找不到這個頁面</h1>
        <Button asChild><a href={home}>回到首頁</a></Button>
      </main>
    );
  }

  const isRescueFailed = error instanceof RescueStorageError;

  const handleDownload = () => {
    downloadJson("stockpile_raw", readRawStorage());
    setHasDownloaded(true);
  };

  const handleSkip = () => {
    repairStorage({ keepRaw: false });
    window.location.reload();
  };

  return (
    <main className="pt-16 p-4 container mx-auto flex flex-col items-start gap-4 max-w-2xl">
      <h1 className="text-2xl font-bold">Stockpile 無法開啟</h1>
      <p className="text-muted-foreground">
        {isRescueFailed
          ? "部分資料損壞，而且瀏覽器空間不足，無法另外保留原始資料。目前沒有改動任何資料，請先下載原始資料，再略過損壞的部分。"
          : "程式發生錯誤，您的資料仍保留在這個瀏覽器中。請先重新載入；若仍無法開啟，請下載原始資料保存。"}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={handleDownload}>下載原始資料</Button>
        <Button variant="outline" onClick={() => window.location.reload()}>重新載入</Button>
        {isRescueFailed && (
          <Button variant="destructive" disabled={!hasDownloaded} onClick={handleSkip}>略過損壞的資料並開啟</Button>
        )}
      </div>
      {import.meta.env.DEV && error instanceof Error && (
        <pre className="w-full p-4 overflow-x-auto text-xs"><code>{error.stack}</code></pre>
      )}
    </main>
  );
}
