import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import type { Route } from "./+types/root";
import "./app.css";

import { ModalProvider } from "@/store/modal";
import { StockListProvider } from "@/store/stockList";
import { SettingProvider } from "@/store/setting";
import { RescueProvider } from "@/store/rescue";
import ErrorPage from "@/components/errorPage";
import RescueBanner from "@/components/rescueBanner";
import { PWABadge } from "@/components/pwa-badge";
import Header from "@/components/header";
import Modal from "@/components/modal/index";
import { Toaster } from "@/components/ui/sonner";
import AppTour from "@/components/tour";

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-TW">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <link rel="icon" href={`${import.meta.env.BASE_URL}favicon.ico`} />
        <link rel="manifest" href={`${import.meta.env.BASE_URL}manifest.webmanifest`} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "Stockpile｜家庭防災物資管理系統・計算可支撐天數",
              url: "https://wenyo.github.io/stockpile/",
              description: "Stockpile 是免費的家庭防災物資管理工具，可依家庭成員需求計算食物、飲水、嬰幼兒與寵物主食、必要用藥的可支撐天數，掌握物資短缺與保存期限，協助你知道目前還能撐多久、接下來最需要補充什麼。",
              applicationCategory: "UtilitiesApplication",
              operatingSystem: "All",
              offers: {
                "@type": "Offer",
                price: "0",
                priceCurrency: "TWD",
              },
            }),
          }}
        />
        <Meta />
        <meta name="google-site-verification" content="xx5BYzrsRiV0CG0aplj_megYBM_KYdEA2WF0ARkrkM4" />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return (
    <>
      <PWABadge />
      <ModalProvider>
        <StockListProvider>
          <SettingProvider>
            <RescueProvider>
              <AppTour />
              <Modal />
              <Header />
              <RescueBanner />
              <Outlet />
              <Toaster position="top-right" offset={{top:96, right:12}} mobileOffset={{top: "calc(env(safe-area-inset-top) + 100px)"}}/>
            </RescueProvider>
          </SettingProvider>
        </StockListProvider>
      </ModalProvider>
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  return <ErrorPage error={error} isNotFound={isRouteErrorResponse(error) && error.status === 404} />;
}
