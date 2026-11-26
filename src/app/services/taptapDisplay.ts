import { fictionalizeText } from "../../../scripts/taptap-fictional-names.mjs";
import { IS_TAPTAP_BUILD, TAPTAP_KEEP_REAL_NAMES } from "./rewardedReroll";

/** Sanitize restored saves and shared server rows that may have come from the web build. */
export function fictionalizeTapTapData<T>(value: T): T {
  if (!IS_TAPTAP_BUILD || TAPTAP_KEEP_REAL_NAMES) return value;
  if (typeof value === "string") return fictionalizeText(value) as T;
  if (Array.isArray(value)) return value.map((item) => fictionalizeTapTapData(item)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fictionalizeTapTapData(item)])) as T;
  }
  return value;
}
