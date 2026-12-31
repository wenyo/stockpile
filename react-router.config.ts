import type { Config } from "@react-router/dev/config";
import type { VitePluginPWAAPI } from "vite-plugin-pwa";

export default {
  // Config options...
  // Server-side render by default, to enable SPA mode set this to `false`
  ssr: process.env.NODE_ENV !== "production",
  basename: "/stockpile/",
  async prerender() {
    return ["/", "/stock-list", "/setting"];
  },
  // HTML 與 manifest-*.js 在 PWA 外掛掃描後才產生，建置結束時要重新產生 Service Worker，否則離線打不開
  async buildEnd({ viteConfig }) {
    const pwa = viteConfig.plugins.find((plugin) => plugin.name === "vite-plugin-pwa");
    const api: VitePluginPWAAPI | undefined = pwa?.api;
    if (!api) throw new Error("找不到 vite-plugin-pwa，無法產生 Service Worker");
    await api.generateSW();
  },
} satisfies Config;
