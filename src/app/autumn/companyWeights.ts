import type { AutumnCompanyInfo, AutumnStatsSnapshot } from "./autumnTypes.ts";

export type WeightStatKey = keyof AutumnStatsSnapshot;

export interface CompanyWeightProfile {
  weights: Partial<Record<WeightStatKey, number>>;
  jdTags: [string, string];
  categoryPremium: number; // 赛道竞争溢价（叠加到公司基准线上）
  ocBaseRate: number;      // 终面横向池最终 OC 基准概率 (%)
  noHcRatio: number;       // 未发 OC 时，归因为「暂无 HC」的比例（其余为「一直没消息」）
}

export const STAT_CN_LABELS: Record<string, string> = {
  arch: "建筑专业力",
  logic: "逻辑推理",
  expression: "口头表达",
  english: "外语能力",
  structured: "结构化思维",
  stress: "心理抗压",
  network: "人脉资源",
  dataSense: "数据敏感度",
  visualTaste: "审美品味",
  writingDepth: "写作深度",
  codeBasic: "技术/代码理解",
  commercial: "商业嗅觉",
  industryResearch: "行业研究",
  negotiation: "商务谈判",
  leadership: "领导力",
  empathy: "用户共情",
  execution: "落地执行力",
  fastLearning: "快速学习",
  alignment: "向上对齐",
  reputation: "个人声望",
  aestheticTheory: "建筑理论",
  infoChannels: "信息渠道",
};

/** 8 大赛道默认能力权重模板（每组权重之和 = 1.00） */
const CATEGORY_DEFAULT_PROFILES: Record<string, CompanyWeightProfile> = {
  "互联网大厂": {
    weights: { logic: 0.25, structured: 0.20, dataSense: 0.20, execution: 0.15, expression: 0.10, fastLearning: 0.10 },
    jdTags: ["重逻辑", "重数据"],
    categoryPremium: 2,
    ocBaseRate: 48,
    noHcRatio: 0.55,
  },
  "外企科技": {
    weights: { english: 0.30, logic: 0.25, structured: 0.15, empathy: 0.15, expression: 0.15 },
    jdTags: ["重英语", "重逻辑"],
    categoryPremium: 2,
    ocBaseRate: 42,
    noHcRatio: 0.50,
  },
  "咨询公司": {
    weights: { structured: 0.28, logic: 0.24, commercial: 0.18, english: 0.15, industryResearch: 0.15 },
    jdTags: ["重结构化", "重商业"],
    categoryPremium: 4,
    ocBaseRate: 42,
    noHcRatio: 0.52,
  },
  "投行": {
    weights: { commercial: 0.26, dataSense: 0.22, english: 0.18, logic: 0.14, negotiation: 0.10, stress: 0.10 },
    jdTags: ["重商业", "重抗压"],
    categoryPremium: 4,
    ocBaseRate: 40,
    noHcRatio: 0.58,
  },
  "车企": {
    weights: { logic: 0.22, structured: 0.20, commercial: 0.18, execution: 0.16, industryResearch: 0.14, visualTaste: 0.10 },
    jdTags: ["重落地", "重行业"],
    categoryPremium: 0,
    ocBaseRate: 60,
    noHcRatio: 0.40,
  },
  "中厂": {
    weights: { logic: 0.22, expression: 0.20, structured: 0.18, execution: 0.15, visualTaste: 0.15, empathy: 0.10 },
    jdTags: ["重表达", "重综合"],
    categoryPremium: 0,
    ocBaseRate: 60,
    noHcRatio: 0.38,
  },
  "小厂": {
    weights: { execution: 0.25, expression: 0.22, logic: 0.20, fastLearning: 0.18, empathy: 0.15 },
    jdTags: ["重执行", "重成长"],
    categoryPremium: -2,
    ocBaseRate: 72,
    noHcRatio: 0.30,
  },
  "传统路径": {
    weights: { arch: 0.42, aestheticTheory: 0.20, visualTaste: 0.20, execution: 0.18 },
    jdTags: ["重建筑", "重审美"],
    categoryPremium: -2,
    ocBaseRate: 72,
    noHcRatio: 0.35,
  },
  "游戏公司": {
    weights: { visualTaste: 0.24, arch: 0.20, logic: 0.20, empathy: 0.18, writingDepth: 0.18 },
    jdTags: ["重空间", "重审美"],
    categoryPremium: 1,
    ocBaseRate: 46,
    noHcRatio: 0.48,
  },
};

/** 头部与特色公司个性化权重覆写 */
const COMPANY_OVERRIDES: Record<string, Partial<CompanyWeightProfile>> = {
  // 互联网大厂
  bytedance: {
    weights: { logic: 0.24, dataSense: 0.24, fastLearning: 0.18, execution: 0.18, stress: 0.16 },
    jdTags: ["重数据", "重迭代"],
  },
  pdd: {
    weights: { execution: 0.30, stress: 0.25, dataSense: 0.20, logic: 0.15, commercial: 0.10 },
    jdTags: ["重执行", "极抗压"],
  },
  tencent: {
    weights: { empathy: 0.24, logic: 0.22, visualTaste: 0.20, structured: 0.18, expression: 0.16 },
    jdTags: ["重共情", "重体验"],
  },
  meituan: {
    weights: { structured: 0.26, logic: 0.24, commercial: 0.22, dataSense: 0.16, execution: 0.12 },
    jdTags: ["重结构", "重商业"],
  },
  baidu: {
    weights: { codeBasic: 0.28, logic: 0.26, dataSense: 0.20, structured: 0.14, fastLearning: 0.12 },
    jdTags: ["重技术", "重AI"],
  },
  antgroup: {
    weights: { logic: 0.24, structured: 0.24, dataSense: 0.22, commercial: 0.18, alignment: 0.12 },
    jdTags: ["重金融", "重结构"],
  },
  // 外企科技
  apple: {
    weights: { visualTaste: 0.28, english: 0.24, aestheticTheory: 0.20, empathy: 0.16, logic: 0.12 },
    jdTags: ["重美学", "重英语"],
  },
  google: {
    weights: { logic: 0.28, english: 0.26, codeBasic: 0.20, structured: 0.16, fastLearning: 0.10 },
    jdTags: ["重算法", "重英语"],
  },
  amazon: {
    weights: { structured: 0.26, english: 0.24, execution: 0.22, leadership: 0.16, writingDepth: 0.12 },
    jdTags: ["重原则", "重写作"],
  },
  // 中厂与小厂特色
  iflytek: {
    weights: { codeBasic: 0.28, logic: 0.26, dataSense: 0.20, structured: 0.14, fastLearning: 0.12 },
    jdTags: ["重技术", "重AI"],
  },
  xiaohongshu: {
    weights: { visualTaste: 0.26, empathy: 0.24, writingDepth: 0.20, expression: 0.16, logic: 0.14 },
    jdTags: ["重审美", "重社区"],
  },
  bilibili: {
    weights: { visualTaste: 0.24, empathy: 0.24, writingDepth: 0.22, expression: 0.16, fastLearning: 0.14 },
    jdTags: ["重社区", "重内容"],
  },
  dewu: {
    weights: { visualTaste: 0.28, commercial: 0.24, empathy: 0.20, expression: 0.16, execution: 0.12 },
    jdTags: ["重审美", "重消费"],
  },
  chayan: {
    weights: { visualTaste: 0.28, commercial: 0.24, empathy: 0.20, expression: 0.16, execution: 0.12 },
    jdTags: ["重审美", "重品牌"],
  },
  beike: {
    weights: { arch: 0.22, logic: 0.22, structured: 0.20, dataSense: 0.18, commercial: 0.18 },
    jdTags: ["重空间", "重数据"],
  },
  // 车企特色
  tesla: {
    weights: { logic: 0.24, codeBasic: 0.22, execution: 0.20, english: 0.18, structured: 0.16 },
    jdTags: ["重硬核", "重效率"],
  },
  xpeng: {
    weights: { logic: 0.24, codeBasic: 0.22, execution: 0.20, dataSense: 0.18, structured: 0.16 },
    jdTags: ["重智驾", "重技术"],
  },
  nio: {
    weights: { empathy: 0.24, visualTaste: 0.22, commercial: 0.20, structured: 0.18, expression: 0.16 },
    jdTags: ["重用户", "重体验"],
  },
  li: {
    weights: { empathy: 0.24, visualTaste: 0.22, commercial: 0.20, structured: 0.18, execution: 0.16 },
    jdTags: ["重产品", "重体验"],
  },
  // 传统路径细分：地产开发 / 商办五大行 / 传统设计院
  vanke: {
    weights: { arch: 0.26, commercial: 0.24, network: 0.22, negotiation: 0.16, execution: 0.12 },
    jdTags: ["重地产", "重商务"],
    noHcRatio: 0.55,
  },
  longfor: {
    weights: { arch: 0.26, commercial: 0.24, network: 0.22, negotiation: 0.16, execution: 0.12 },
    jdTags: ["重地产", "重商务"],
    noHcRatio: 0.55,
  },
  cushman: {
    weights: { english: 0.26, commercial: 0.24, arch: 0.20, network: 0.16, negotiation: 0.14 },
    jdTags: ["重商办", "重英语"],
  },
  cbre: {
    weights: { english: 0.26, commercial: 0.24, arch: 0.20, network: 0.16, negotiation: 0.14 },
    jdTags: ["重商办", "重英语"],
  },
  jll: {
    weights: { english: 0.26, commercial: 0.24, arch: 0.20, network: 0.16, negotiation: 0.14 },
    jdTags: ["重商办", "重英语"],
  },
  cadg: {
    weights: { arch: 0.44, aestheticTheory: 0.22, visualTaste: 0.18, execution: 0.16 },
    jdTags: ["重建筑", "重功底"],
  },
  ecadi: {
    weights: { arch: 0.44, aestheticTheory: 0.22, visualTaste: 0.18, execution: 0.16 },
    jdTags: ["重建筑", "重功底"],
  },
  seu_design: {
    weights: { arch: 0.44, aestheticTheory: 0.22, visualTaste: 0.18, execution: 0.16 },
    jdTags: ["重建筑", "重功底"],
  },
  gad: {
    weights: { arch: 0.40, visualTaste: 0.26, aestheticTheory: 0.18, execution: 0.16 },
    jdTags: ["重建筑", "重审美"],
  },
  // 游戏公司特色覆写
  mihoyo: {
    weights: { visualTaste: 0.24, arch: 0.22, logic: 0.22, aestheticTheory: 0.16, execution: 0.16 },
    jdTags: ["重关卡", "重审美"],
    ocBaseRate: 40,
    noHcRatio: 0.55,
  },
  hypergryph: {
    weights: { aestheticTheory: 0.26, visualTaste: 0.24, writingDepth: 0.22, arch: 0.16, empathy: 0.12 },
    jdTags: ["重美学", "重世界观"],
    ocBaseRate: 42,
    noHcRatio: 0.50,
  },
  papergames: {
    weights: { empathy: 0.28, visualTaste: 0.26, writingDepth: 0.22, aestheticTheory: 0.14, expression: 0.10 },
    jdTags: ["重情感", "重审美"],
    ocBaseRate: 52,
    noHcRatio: 0.42,
  },
  lilith: {
    weights: { logic: 0.24, commercial: 0.22, empathy: 0.20, english: 0.18, structured: 0.16 },
    jdTags: ["重玩法", "重出海"],
    ocBaseRate: 48,
    noHcRatio: 0.45,
  },
  netease_game: {
    weights: { logic: 0.24, structured: 0.22, writingDepth: 0.20, execution: 0.18, dataSense: 0.16 },
    jdTags: ["重系统", "重数值"],
    ocBaseRate: 50,
    noHcRatio: 0.45,
  },
  daxuan_tech: {
    weights: { arch: 0.24, visualTaste: 0.24, writingDepth: 0.22, logic: 0.18, empathy: 0.12 },
    jdTags: ["重叙事", "重创意"],
    ocBaseRate: 52,
    noHcRatio: 0.35,
  },
};

export function getCompanyWeightProfile(company: AutumnCompanyInfo): CompanyWeightProfile {
  const base = CATEGORY_DEFAULT_PROFILES[company.category] ?? CATEGORY_DEFAULT_PROFILES["中厂"];
  const override = COMPANY_OVERRIDES[company.id];
  if (!override) return base;
  return {
    weights: override.weights ?? base.weights,
    jdTags: override.jdTags ?? base.jdTags,
    categoryPremium: override.categoryPremium ?? base.categoryPremium,
    ocBaseRate: override.ocBaseRate ?? base.ocBaseRate,
    noHcRatio: override.noHcRatio ?? base.noHcRatio,
  };
}

/** 计算公司标准基准线 B_company = 门槛均值 + 赛道竞争溢价 */
export function getCompanyBenchmark(company: AutumnCompanyInfo): number {
  const profile = getCompanyWeightProfile(company);
  const vals = Object.values(company.thresholds).filter((v) => Number.isFinite(v));
  const avgThreshold = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 60;
  return avgThreshold + profile.categoryPremium;
}

export interface StatDiagnosis {
  weightedScore: number;
  benchmark: number;
  weaknessPenalty: number;
  topStrength: { key: string; label: string; value: number; diff: number } | null;
  topWeakness: { key: string; label: string; value: number; diff: number } | null;
  keyStatsPreview: Array<{ key: string; label: string; met: boolean }>;
}

/** 基于公司 JD 权重计算玩家加权能力分、短板熔断扣分与最大亮点/短板 */
export function diagnoseCompanyFit(
  company: AutumnCompanyInfo,
  stats: AutumnStatsSnapshot
): StatDiagnosis {
  const profile = getCompanyWeightProfile(company);
  const benchmark = getCompanyBenchmark(company);
  const entries = Object.entries(profile.weights) as Array<[WeightStatKey, number]>;

  let weightSum = 0;
  let scoreSum = 0;

  const ranked = entries
    .map(([key, weight]) => {
      const value = Number(stats[key] ?? 45);
      weightSum += weight;
      scoreSum += value * weight;
      return {
        key,
        label: STAT_CN_LABELS[key] ?? key,
        weight,
        value,
        diff: value - benchmark,
      };
    })
    .sort((a, b) => b.weight - a.weight);

  const weightedScore = weightSum > 0 ? scoreSum / weightSum : 50;

  // 短板熔断：权重最高的前 2 项核心能力若低于基准线超 15 分，触发扣分
  const topTwo = ranked.slice(0, 2);
  const minTopTwo = topTwo.length > 0 ? Math.min(...topTwo.map((x) => x.value)) : weightedScore;
  const weaknessPenalty = Math.max(0, (benchmark - 15) - minTopTwo) * 0.45;

  // 亮点与短板（从权重 >= 0.14 的核心维度中挑选）
  const coreDims = ranked.filter((r) => r.weight >= 0.14);
  const pool = coreDims.length > 0 ? coreDims : ranked;

  const sortedByBest = [...pool].sort((a, b) => b.diff - a.diff);
  const sortedByWorst = [...pool].sort((a, b) => a.diff - b.diff);

  const best = sortedByBest[0];
  const worst = sortedByWorst[0];

  const topStrength = best && best.diff >= -2
    ? { key: best.key, label: best.label, value: best.value, diff: best.diff }
    : null;
  const topWeakness = worst && worst.diff < 0
    ? { key: worst.key, label: worst.label, value: worst.value, diff: worst.diff }
    : null;

  const keyStatsPreview = ranked.slice(0, 2).map((r) => ({
    key: r.key,
    label: r.label,
    met: r.value >= benchmark - 4,
  }));

  return {
    weightedScore,
    benchmark,
    weaknessPenalty,
    topStrength,
    topWeakness,
    keyStatsPreview,
  };
}
