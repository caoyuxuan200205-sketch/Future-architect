
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import App from "./app/App.tsx";
import { applyTapTapTopInset } from "./app/services/taptapSafeArea";
import { initZaohuaPlatform } from "./app/services/zaohuaPlatform";
import "./styles/index.css";

// TapTap 容器胶囊按钮遮挡顶部 HUD：渲染前把安全区写入 CSS 变量（仅 taptap 构建）。
applyTapTapTopInset();

async function boot() {
  // 造化平台 SDK 必须在游戏启动前完成初始化，并声明实际接入的能力。
  await initZaohuaPlatform();

  createRoot(document.getElementById("root")!).render(
    <>
      <App />
      <Analytics />
    </>
  );

  window.dispatchEvent(new Event("arch-app-started"));

  // 生产环境按需缓存已访问过的视觉与音频资源；不预下载整包，兼顾首屏速度和流量。
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      const serviceWorkerUrl = new URL("sw.js", document.baseURI);
      navigator.serviceWorker.register(serviceWorkerUrl, { scope: "./" }).catch((error) => {
        console.warn("[ServiceWorker] 注册失败，将继续使用浏览器默认缓存：", error);
      });
    });
  }
}

void boot();
