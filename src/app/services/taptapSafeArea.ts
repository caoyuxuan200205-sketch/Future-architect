import { IS_TAPTAP_BUILD } from "./rewardedReroll";

/**
 * TapTap 容器会在 webview 内部右上角绘制胶囊菜单（"···" 与关闭圆点），
 * 它不属于网页文档流，普通网页既拿不到 env(safe-area-inset-top) 也无法感知它，
 * 顶部 HUD 的按钮会和胶囊重叠、触摸被胶囊拦截。
 *
 * 这里在 taptap 构建中向容器查询胶囊矩形 / 状态栏高度，换算成 CSS 变量
 * `--taptap-top-inset` 供顶栏与弹窗避让使用；查不到时退回保底估算，
 * 并在容器 API 就绪后自动重试升级为精确值。
 * 网页构建不注入该变量（默认 0px），布局与现在完全一致。
 */

interface TapCapsuleRect {
  top?: number;
  bottom?: number;
  height?: number;
}

interface TapSystemInfo {
  statusBarHeight?: number;
  safeArea?: { top?: number };
}

interface TapContainerLike {
  getMenuButtonBoundingClientRect?: () => TapCapsuleRect;
  getSystemInfoSync?: () => TapSystemInfo;
}

/** 胶囊下缘与游戏内容之间保留的间距（px）。 */
const CAPSULE_BOTTOM_GAP = 4;
/** 容器 API 不可用时的兜底余量。 */
const FALLBACK_EXTRA = 48;
/** 兜底保底值：真机实测胶囊下缘可达 ~100px（容器顶栏 + 状态栏 + 胶囊），
 *  低于这个值会继续压住游戏顶部按钮；测量成功后会被精确值覆盖。 */
const MIN_GUARANTEED = 106;
/** 容器 API 可能延后才就绪，兜底路径下重试精确测量的次数与间隔。 */
const RETRY_LIMIT = 6;
const RETRY_DELAY_MS = 500;
let retriesUsed = 0;

function readMeasuredInset(container: TapContainerLike | undefined): number | null {
  // 优先用胶囊矩形：bottom 自视口顶部（含状态栏）度量，直接可作安全线下缘。
  try {
    const rect = container?.getMenuButtonBoundingClientRect?.();
    const bottom = rect?.bottom;
    if (typeof bottom === "number" && bottom > 0 && Number.isFinite(bottom)) {
      return Math.ceil(bottom + CAPSULE_BOTTOM_GAP);
    }
  } catch {
    /* 容器未提供该 API，继续尝试 */
  }
  // 其次用状态栏高度 + 估算胶囊区高度。
  try {
    const info = container?.getSystemInfoSync?.();
    const statusBar = info?.statusBarHeight;
    if (typeof statusBar === "number" && statusBar > 0 && Number.isFinite(statusBar)) {
      return Math.ceil(statusBar + FALLBACK_EXTRA);
    }
  } catch {
    /* 容器未提供该 API，走兜底 */
  }
  return null;
}

export function applyTapTapTopInset(): void {
  if (!IS_TAPTAP_BUILD || typeof document === "undefined") return;
  const root = document.documentElement;
  const container = (globalThis as typeof globalThis & { tap?: TapContainerLike }).tap;

  const measured = readMeasuredInset(container);
  if (measured !== null) {
    root.style.setProperty("--taptap-top-inset", `${measured}px`);
    return;
  }

  // 兜底：状态栏安全区 + 固定余量，且不低于保底值（保证 env=0 的小屏也盖得住胶囊区）。
  root.style.setProperty(
    "--taptap-top-inset",
    `max(calc(env(safe-area-inset-top) + ${FALLBACK_EXTRA}px), ${MIN_GUARANTEED}px)`,
  );

  // 容器 API 可能延后才可用：定时重试，拿到精确测量值后覆盖兜底。
  if (retriesUsed < RETRY_LIMIT) {
    retriesUsed += 1;
    window.setTimeout(() => {
      const later = readMeasuredInset(
        (globalThis as typeof globalThis & { tap?: TapContainerLike }).tap,
      );
      if (later !== null) {
        root.style.setProperty("--taptap-top-inset", `${later}px`);
      } else {
        applyTapTapTopInset();
      }
    }, RETRY_DELAY_MS);
  }
}
