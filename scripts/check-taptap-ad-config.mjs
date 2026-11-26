import { loadEnv } from "vite";

const id = loadEnv("taptap", process.cwd(), "VITE_").VITE_TAPTAP_REWARDED_AD_UNIT_ID?.trim();
if (!id || /^(xxxx|your[-_ ]|待填写|示例)/i.test(id)) {
  console.error("TapTap 激励视频广告位 ID 尚未配置。请在本地 .env 中设置 VITE_TAPTAP_REWARDED_AD_UNIT_ID，然后重新打包。");
  process.exitCode = 1;
} else {
  console.log("TapTap 激励视频广告位 ID 已配置。");
}
