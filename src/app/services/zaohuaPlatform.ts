import { game, initialize, lifecycle } from "zaohua-platform-sdk";

/** 平台宿主的暂停状态。true 时游戏输入、动画和音频都真正停下来。 */
let paused = false;

function applyPaused(next: boolean) {
  paused = next;
  const root = document.documentElement;
  root.classList.toggle("platform-paused", next);
  root.dataset.platformPaused = String(next);
  for (const media of Array.from(document.querySelectorAll("audio, video"))) {
    if (next) {
      void media.pause();
    } else if (media.dataset.platformPausedByHost === "1") {
      void media.play().catch(() => undefined);
    }
    if (next && !media.paused) media.dataset.platformPausedByHost = "1";
    if (!next) delete media.dataset.platformPausedByHost;
  }
  window.dispatchEvent(new CustomEvent("platform:pausechange", { detail: { paused: next } }));
}

/**
 * 必须早于游戏渲染调用：声明实际接入的能力、上报加载开始、注册生命周期适配器。
 * 未运行在造化宿主内时 SDK 使用 dev stub，调用是安全的空操作。
 */
export async function initZaohuaPlatform(): Promise<void> {
  await initialize({ capabilities: ["game.loading", "game.lifecycle"] });
  game.loading({ stage: "boot" });
  lifecycle.register({
    pause: () => applyPaused(true),
    resume: () => applyPaused(false),
    getState: () => ({ paused }),
  });
}

/** 游戏首屏真正可交互后上报加载完成。 */
export function notifyZaohuaLoaded(): void {
  game.loaded();
}
