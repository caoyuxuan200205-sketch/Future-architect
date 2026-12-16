import { sampleTriangularNoise } from "./autumnEngine.ts";
import type {
  AutumnCompanyInfo,
  AutumnEducationContext,
  AutumnInternshipContext,
  AutumnStatsSnapshot,
  OfferSalaryTier,
} from "./autumnTypes.ts";

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

interface IndustrySalaryRule {
  eduSensitivity: number;   // 学历敏感度
  internWeight: number;     // 实习背书敏感度
  argueElasticity: number;  // 竞品 Argue 弹性 (0 = 固薪不吃 Argue, 1 = 高弹性)
  maxMultiplier: number;    // 相对白菜基准的最高月薪倍率
  minMultiplier: number;    // 最低月薪倍率
  supportsStock: boolean;   // SSP/SP 是否可能配股票/签字费
  isLockstep: boolean;      // 是否统一固薪（咨询/投行/传统）
}

const INDUSTRY_SALARY_RULES: Record<string, IndustrySalaryRule> = {
  "互联网大厂": { eduSensitivity: 1.0, internWeight: 1.15, argueElasticity: 1.0, maxMultiplier: 1.35, minMultiplier: 0.92, supportsStock: true, isLockstep: false },
  "游戏公司": { eduSensitivity: 0.9, internWeight: 1.2, argueElasticity: 0.95, maxMultiplier: 1.36, minMultiplier: 0.92, supportsStock: true, isLockstep: false },
  "外企科技": { eduSensitivity: 1.2, internWeight: 1.05, argueElasticity: 0.95, maxMultiplier: 1.30, minMultiplier: 0.95, supportsStock: true, isLockstep: false },
  "车企": { eduSensitivity: 0.95, internWeight: 1.05, argueElasticity: 0.85, maxMultiplier: 1.28, minMultiplier: 0.92, supportsStock: true, isLockstep: false },
  "中厂": { eduSensitivity: 0.85, internWeight: 1.0, argueElasticity: 0.85, maxMultiplier: 1.26, minMultiplier: 0.90, supportsStock: false, isLockstep: false },
  "小厂": { eduSensitivity: 0.6, internWeight: 0.85, argueElasticity: 0.7, maxMultiplier: 1.20, minMultiplier: 0.88, supportsStock: false, isLockstep: false },
  "咨询公司": { eduSensitivity: 1.3, internWeight: 1.0, argueElasticity: 0.08, maxMultiplier: 1.08, minMultiplier: 0.98, supportsStock: false, isLockstep: true },
  "投行": { eduSensitivity: 1.3, internWeight: 1.0, argueElasticity: 0.1, maxMultiplier: 1.10, minMultiplier: 0.98, supportsStock: false, isLockstep: true },
  "传统路径": { eduSensitivity: 1.25, internWeight: 0.6, argueElasticity: 0.0, maxMultiplier: 1.10, minMultiplier: 0.94, supportsStock: false, isLockstep: true },
};

const TOP_INTERN_KEYWORDS = [
  "腾讯", "字节", "阿里", "美团", "百度", "京东", "快手", "拼多多", "蚂蚁",
  "Google", "Microsoft", "Apple", "Amazon", "Meta",
  "麦肯锡", "McKinsey", "BCG", "Bain", "贝恩", "中金", "高盛", "摩根",
  "Tesla", "特斯拉", "蔚来", "理想", "小鹏", "网易", "小红书", "B站",
  "米哈游", "鹰角", "莉莉丝", "叠纸", "库洛", "大轩科技",
];

export interface ParsedBaseSalary {
  monthlyK: number;
  months: number;
}

export function parseBaseSalary(salaryStr: string): ParsedBaseSalary {
  const monthlyK = Number(salaryStr.match(/(\d+(?:\.\d+)?)\s*k/i)?.[1] ?? 20);
  const months = Number(salaryStr.match(/[·x×]\s*(\d+(?:\.\d+)?)/i)?.[1] ?? 14);
  return { monthlyK, months };
}

export interface OfferSalaryCandidate {
  company: AutumnCompanyInfo;
  finalScoreDelta: number;
  perkBonus: number;
}

export interface DynamicSalaryResult {
  companyId: string;
  salary: string;            // 如 "31k·15（月）"
  extraPackage?: string;     // 如 "+ 3w 签字费" / "+ 股票包"
  annualTotalWan: number;    // 折合年包（万元）
  tier: OfferSalaryTier;     // "normal" | "sp" | "ssp"
  tags: string[];            // 2~3 个定薪归因标签
}

/**
 * 两阶段动态定薪算法：
 * 阶段 1：结合学历、过往实习背书、终面表现与特质、轻微预算波动，确定初定档位（白菜/SP/SSP）与初定月薪；
 * 阶段 2：若玩家同时手握 >= 2 份 Offer，利用最高竞品年包与商务谈判力（negotiation）触发行业差异化 Argue 抬价。
 */
export function computeDynamicOfferPackages(
  candidates: OfferSalaryCandidate[],
  stats: AutumnStatsSnapshot,
  education: AutumnEducationContext | null,
  internships: AutumnInternshipContext[],
  rng: () => number = Math.random
): Record<string, DynamicSalaryResult> {
  if (candidates.length === 0) return {};

  const edu: AutumnEducationContext = education ?? {
    undergradTier: 3,
    masterTier: 3,
    isOverseas: false,
  };

  interface Stage1Item {
    company: AutumnCompanyInfo;
    rule: IndustrySalaryRule;
    baseMonthlyK: number;
    baseMonths: number;
    monthlyK: number;
    months: number;
    signOnWan: number;
    stockWan: number;
    qScore: number;
    tier: OfferSalaryTier;
    tags: string[];
  }

  // ── 阶段 1：单家初定级 ──
  const stage1: Stage1Item[] = candidates.map(({ company, finalScoreDelta, perkBonus }) => {
    const rule = INDUSTRY_SALARY_RULES[company.category] ?? INDUSTRY_SALARY_RULES["中厂"];
    const { monthlyK: baseMonthlyK, months: baseMonths } = parseBaseSalary(company.salary);
    const tags: string[] = [];

    // 1) 学历背景分
    let combinedTier = 0.4 * edu.undergradTier + 0.6 * edu.masterTier;
    if (edu.isOverseas && ["外企科技", "咨询公司", "投行"].includes(company.category)) {
      combinedTier += 0.5;
    }
    let rawEduScore = 0;
    if (combinedTier >= 3.7) {
      rawEduScore = 8;
      tags.push(edu.isOverseas ? "顶尖海归加成" : "TOP2 名校加成");
    } else if (combinedTier >= 2.8) {
      rawEduScore = 4;
      tags.push("985/老八校背书");
    } else if (combinedTier >= 1.8) {
      rawEduScore = 0;
    } else {
      rawEduScore = -5;
      tags.push("学历定级略受限");
    }
    const eduScore = rawEduScore * rule.eduSensitivity;

    // 2) 过往实习背书分
    let rawInternScore = 0;
    const hasSameCompany = internships.some(
      (i) => i.companyId === company.id || i.companyName.includes(company.name)
    );
    const topInternCount = internships.filter((i) =>
      TOP_INTERN_KEYWORDS.some((kw) => i.companyName.includes(kw))
    ).length;

    if (internships.length === 0) {
      rawInternScore = -7;
      tags.push("无实习压白菜");
    } else if (hasSameCompany) {
      rawInternScore = 14;
      tags.push("同厂实习直通");
    } else if (topInternCount > 0) {
      rawInternScore = Math.min(14, topInternCount * 7 + (internships.length - topInternCount) * 2);
      tags.push("头部名企实习背书");
    } else {
      rawInternScore = Math.min(6, internships.length * 3);
      tags.push("实习经历加分");
    }
    const internScore = rawInternScore * rule.internWeight;

    // 3) 终面表现 + 特质分
    const perfScore = clamp(finalScoreDelta * 0.7 + perkBonus * 0.5, -6, 16);
    if (finalScoreDelta >= 8) {
      tags.push("终面全A评价");
    }

    // 4) 部门预算轻微随机波动
    const budgetNoise = sampleTriangularNoise(4, rng);
    const qScore = eduScore + internScore + perfScore + budgetNoise;

    // 映射初定倍率与档位
    let tier: OfferSalaryTier = "normal";
    let multiplier = 1.0;
    let months = baseMonths;
    let signOnWan = 0;
    let stockWan = 0;

    if (rule.isLockstep) {
      // 咨询/投行/传统设计院：固薪极窄浮动
      multiplier = clamp(1 + qScore * 0.0035, rule.minMultiplier, rule.maxMultiplier);
      tier = qScore >= 16 ? "sp" : "normal";
    } else {
      if (qScore >= 20) {
        tier = "ssp";
        multiplier = clamp(1.22 + (qScore - 20) * 0.009, 1.22, rule.maxMultiplier);
        if (rule.supportsStock) {
          months = baseMonths + 1;
          signOnWan = 5;
          stockWan = Math.round(baseMonthlyK * 0.25);
        }
      } else if (qScore >= 8) {
        tier = "sp";
        multiplier = clamp(1.08 + (qScore - 8) * 0.01, 1.08, 1.21);
        if (rule.supportsStock) {
          signOnWan = 3;
        }
      } else {
        tier = "normal";
        multiplier = clamp(1.0 + qScore * 0.008, rule.minMultiplier, 1.05);
      }
    }

    const monthlyK = Math.max(10, Math.round(baseMonthlyK * multiplier));

    return {
      company,
      rule,
      baseMonthlyK,
      baseMonths,
      monthlyK,
      months,
      signOnWan,
      stockWan,
      qScore,
      tier,
      tags,
    };
  });

  // ── 阶段 2：多 Offer 竞品拉扯（自动 Argue）──
  const negotiation = clamp(stats.negotiation ?? 45, 0, 100);
  const annuals = stage1.map(
    (item) => (item.monthlyK * item.months) / 10 + item.signOnWan + item.stockWan
  );

  const results: Record<string, DynamicSalaryResult> = {};

  stage1.forEach((item, idx) => {
    let finalMonthlyK = item.monthlyK;
    let finalMonths = item.months;
    let finalSignOnWan = item.signOnWan;
    let finalStockWan = item.stockWan;
    let finalTier: OfferSalaryTier = item.tier;
    const finalTags = [...item.tags];

    if (stage1.length >= 2) {
      // 找出“除自己以外”其他 Offer 中的最高年包作为竞品筹码
      const maxOtherAnnual = Math.max(...annuals.filter((_, j) => j !== idx));
      const selfAnnual = annuals[idx];

      if (item.rule.isLockstep) {
        finalTags.push("统一定薪 · 无Argue");
      } else if (item.rule.argueElasticity > 0 && maxOtherAnnual >= selfAnnual * 0.85) {
        const gapRatio = clamp((maxOtherAnnual - selfAnnual) / Math.max(1, selfAnnual), 0.04, 0.22);
        const negotiationFactor = 0.55 + 0.85 * (negotiation / 100);
        const bumpRatio = item.rule.argueElasticity * gapRatio * negotiationFactor;
        const maxAllowedMonthly = Math.round(item.baseMonthlyK * item.rule.maxMultiplier);
        const bumpedMonthly = Math.min(maxAllowedMonthly, Math.round(finalMonthlyK * (1 + bumpRatio)));
        const deltaK = bumpedMonthly - finalMonthlyK;

        if (deltaK >= 1) {
          finalMonthlyK = bumpedMonthly;
          finalTags.push(`竞品Argue +${deltaK}k`);
          // Argue 抬价后若越过 SP/SSP 门槛则晋级档位
          const newRatio = finalMonthlyK / item.baseMonthlyK;
          if (newRatio >= 1.22 && finalTier !== "ssp") {
            finalTier = "ssp";
            if (item.rule.supportsStock && finalSignOnWan < 4) finalSignOnWan = 4;
          } else if (newRatio >= 1.08 && finalTier === "normal") {
            finalTier = "sp";
            if (item.rule.supportsStock && finalSignOnWan < 2) finalSignOnWan = 2;
          }
        }
      }
    } else if (item.rule.isLockstep) {
      finalTags.push("统一定薪");
    } else {
      finalTags.push("单Offer无竞品筹码");
    }

    const extraParts: string[] = [];
    if (finalSignOnWan > 0) extraParts.push(`${finalSignOnWan}w签字费`);
    if (finalStockWan > 0) extraParts.push(`${finalStockWan}w股票包`);
    const extraPackage = extraParts.length > 0 ? `+ ${extraParts.join(" · ")}` : undefined;
    const annualTotalWan =
      Math.round(((finalMonthlyK * finalMonths) / 10 + finalSignOnWan + finalStockWan) * 10) / 10;

    results[item.company.id] = {
      companyId: item.company.id,
      salary: `${finalMonthlyK}k·${finalMonths}（月）`,
      extraPackage,
      annualTotalWan,
      tier: finalTier,
      tags: finalTags.slice(0, 3),
    };
  });

  return results;
}
