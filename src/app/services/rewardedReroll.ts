/** TapTap H5 builds alone may offer a rewarded reroll. Web builds keep free rerolls. */
export const IS_TAPTAP_BUILD = import.meta.env?.MODE === "taptap";
/** Set VITE_TAPTAP_KEEP_REAL_NAMES=1 to build a v3-style package with real school/company names. */
export const TAPTAP_KEEP_REAL_NAMES = (import.meta.env?.VITE_TAPTAP_KEEP_REAL_NAMES || "").trim() === "1";
const AD_UNIT_ID = (import.meta.env?.VITE_TAPTAP_REWARDED_AD_UNIT_ID || "").trim();
export const HAS_TAPTAP_AD_UNIT_ID = AD_UNIT_ID.length > 0;
export const TAPTAP_AD_DELAY_MS = 60_000;
export const TAPTAP_AD_READY_AT = Date.now() + TAPTAP_AD_DELAY_MS;

export type AdResult = "completed" | "dismissed" | "unavailable";

export interface RewardedAd {
  load(): Promise<unknown>;
  show(): Promise<unknown>;
  onLoad(listener: () => void): void;
  onError(listener: (error: unknown) => void): void;
  onClose(listener: (result?: { isEnded?: boolean }) => void): void;
}

export class RewardedRerollGateway {
  private ad: RewardedAd | null = null;
  private loaded = false;
  private finishPending: ((result: AdResult) => void) | null = null;
  private readonly createAd: () => RewardedAd | null;

  constructor(createAd: () => RewardedAd | null) {
    this.createAd = createAd;
  }

  isAvailable(): boolean {
    return this.ensureAd() !== null;
  }

  private ensureAd(): RewardedAd | null {
    if (this.ad) return this.ad;
    try {
      const ad = this.createAd();
      if (!ad) return null;
      ad.onLoad(() => { this.loaded = true; });
      ad.onError(() => {
        this.loaded = false;
        this.finishPending?.("unavailable");
      });
      ad.onClose((result) => {
        this.loaded = false;
        this.finishPending?.(result?.isEnded === true ? "completed" : "dismissed");
      });
      this.ad = ad;
      return ad;
    } catch {
      return null;
    }
  }

  async watch(): Promise<AdResult> {
    const ad = this.ensureAd();
    if (!ad || this.finishPending) return "unavailable";

    return new Promise<AdResult>((resolve) => {
      const finish = (result: AdResult) => {
        if (this.finishPending !== finish) return;
        this.finishPending = null;
        resolve(result);
      };
      this.finishPending = finish;
      void (async () => {
        try {
          if (!this.loaded) await ad.load();
          if (this.finishPending !== finish) return;
          await ad.show();
        } catch {
          this.loaded = false;
          finish("unavailable");
        }
      })();
    });
  }
}

let gateway: RewardedRerollGateway | null = null;

export function getTapTapRewardedReroll(): RewardedRerollGateway | null {
  if (!IS_TAPTAP_BUILD || !HAS_TAPTAP_AD_UNIT_ID) return null;
  if (!gateway) {
    gateway = new RewardedRerollGateway(() => {
      const tapApi = (globalThis as typeof globalThis & {
        tap?: { createRewardedVideoAd?: (options: { adUnitId: string }) => RewardedAd };
      }).tap;
      return tapApi?.createRewardedVideoAd?.({ adUnitId: AD_UNIT_ID }) ?? null;
    });
  }
  return gateway.isAvailable() ? gateway : null;
}
