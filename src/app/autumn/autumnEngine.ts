import { getActivePerks, getTotalPerkBonus } from "../perks/perkRegistry.ts";
import { diagnoseCompanyFit, getCompanyWeightProfile } from "./companyWeights.ts";
import { computeDynamicOfferPackages } from "./salaryEngine.ts";
import {
  formatDayLabel,
  formatSlotShort,
  slotKey,
  SLOT_LABELS,
  TOTAL_AUTUMN_DAYS,
  type AutumnApplication,
  type AutumnCompanyInfo,
  type AutumnEducationContext,
  type AutumnInternshipContext,
  type AutumnLogEntry,
  type AutumnPoolRevealItem,
  type AutumnRecruitState,
  type AutumnStatsSnapshot,
  type FinalInterviewOption,
  type FinalInterviewPrompt,
  type ProposedSlot,
  type ScheduleItemType,
  type ScheduleSlotItem,
  type TimeSlotIndex,
} from "./autumnTypes.ts";

export const DAILY_APPLY_LIMIT = 8;

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

export interface CompanyRecruitProfile {
  totalRounds: number;
  responseDelayMin: number;
  responseDelayMax: number;
  resultDelay: number;
  offerDeadlineDays: number;
  poolChance: number;
  difficultyPenalty: number;
}

export function getCompanyRecruitProfile(company: AutumnCompanyInfo): CompanyRecruitProfile {
  switch (company.category) {
    case "互联网大厂":
      return { totalRounds: 3, responseDelayMin: 1, responseDelayMax: 3, resultDelay: 1, offerDeadlineDays: 5, poolChance: 0.35, difficultyPenalty: 12 };
    case "游戏公司": {
      const twoRounds = company.id === "papergames" || company.id === "kuro";
      return {
        totalRounds: twoRounds ? 2 : 3,
        responseDelayMin: 1,
        responseDelayMax: 3,
        resultDelay: 1,
        offerDeadlineDays: 5,
        poolChance: 0.35,
        difficultyPenalty: twoRounds ? 6 : 10,
      };
    }
    case "外企科技":
      return { totalRounds: 3, responseDelayMin: 2, responseDelayMax: 3, resultDelay: 2, offerDeadlineDays: 6, poolChance: 0.3, difficultyPenalty: 14 };
    case "咨询公司":
    case "投行":
      return { totalRounds: 3, responseDelayMin: 1, responseDelayMax: 3, resultDelay: 1, offerDeadlineDays: 5, poolChance: 0.35, difficultyPenalty: 15 };
    case "车企":
    case "中厂":
      return { totalRounds: 2, responseDelayMin: 1, responseDelayMax: 2, resultDelay: 1, offerDeadlineDays: 4, poolChance: 0.2, difficultyPenalty: 5 };
    case "小厂":
      return { totalRounds: 2, responseDelayMin: 1, responseDelayMax: 2, resultDelay: 1, offerDeadlineDays: 3, poolChance: 0.1, difficultyPenalty: 0 };
    case "传统路径":
    default:
      return { totalRounds: 2, responseDelayMin: 1, responseDelayMax: 2, resultDelay: 1, offerDeadlineDays: 3, poolChance: 0.08, difficultyPenalty: 0 };
  }
}

export interface MatchEvaluation {
  resumePassRate: number;
  baseInterviewRate: number;
  baseMeanDelta: number;
  perkBonus: number;
  offerBuff: number;
  internshipBonus: number;
  matchTier: "high" | "medium" | "stretch";
  matchLabel: string;
  jdTags: [string, string];
  keyStatsPreview: Array<{ key: string; label: string; met: boolean }>;
  topStrength: { key: string; label: string; value: number; diff: number } | null;
  topWeakness: { key: string; label: string; value: number; diff: number } | null;
}

/**
 * 对称三角分布（ε = (u1 - u2) * sigma）的解析通过概率 P(meanDelta + ε >= 0)
 * 相比纯均匀分布更贴近正态钟形曲线：能力碾压极稳、边缘看备面、越级留奇迹。
 */
export function triangularPassProbability(meanDelta: number, sigma = 14): number {
  const x = clamp(meanDelta / sigma, -1, 1);
  let prob: number;
  if (x >= 0) {
    prob = 1 - 0.5 * (1 - x) * (1 - x);
  } else {
    prob = 0.5 * (1 + x) * (1 + x);
  }
  return Math.round(clamp(prob * 100, 6, 95));
}

export function sampleTriangularNoise(sigma: number, rng: () => number = Math.random): number {
  return (rng() - rng()) * sigma;
}

export function evaluateCompanyMatch(
  company: AutumnCompanyInfo,
  stats: AutumnStatsSnapshot,
  offerBuffs: Record<string, number>,
  internshipCount: number
): MatchEvaluation {
  const weightProfile = getCompanyWeightProfile(company);
  const diagnosis = diagnoseCompanyFit(company, stats);
  const perkBonus = getTotalPerkBonus(stats, company.id, company.category);
  const offerBuff = offerBuffs[company.id] ?? 0;
  const internshipBonus = Math.min(20, internshipCount * 5);

  // 1. 简历初筛：70% 看公司 JD 加权能力分，30% 看“硬门票”分（实习段数 + 人脉 + 声望）
  const ticketScore = clamp(
    42 + internshipCount * 12 + (stats.network ?? 45) * 0.3 + (stats.reputation ?? 45) * 0.3,
    30,
    98
  );
  const screeningScore = diagnosis.weightedScore * 0.7 + ticketScore * 0.3;
  const screeningMeanDelta =
    screeningScore - diagnosis.benchmark - diagnosis.weaknessPenalty * 0.85 + perkBonus * 0.5 + offerBuff * 0.4 + 2;
  const resumePassRate = triangularPassProbability(screeningMeanDelta, 15);

  // 2. 一面基础净差期望（供网申匹配分层与泡池参考）
  const r1Extra = ((stats.fastLearning ?? 50) + (stats.execution ?? 50)) / 2;
  const r1Score = diagnosis.weightedScore * 0.85 + r1Extra * 0.15;
  const baseMeanDelta =
    r1Score - diagnosis.benchmark - diagnosis.weaknessPenalty + perkBonus * 0.7 + offerBuff * 0.5 + 1.5;
  const baseInterviewRate = triangularPassProbability(baseMeanDelta, 14);

  let matchTier: "high" | "medium" | "stretch" = "medium";
  let matchLabel = "可冲刺";
  if (resumePassRate >= 68 && baseInterviewRate >= 64) {
    matchTier = "high";
    matchLabel = "高匹配";
  } else if (resumePassRate < 42 || baseInterviewRate < 38) {
    matchTier = "stretch";
    matchLabel = "越级海投";
  }

  return {
    resumePassRate,
    baseInterviewRate,
    baseMeanDelta,
    perkBonus,
    offerBuff,
    internshipBonus,
    matchTier,
    matchLabel,
    jdTags: weightProfile.jdTags,
    keyStatsPreview: diagnosis.keyStatsPreview,
    topStrength: diagnosis.topStrength,
    topWeakness: diagnosis.topWeakness,
  };
}

function makeLogId(day: number, suffix: string): string {
  return `log-${day}-${suffix}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createInitialAutumnState(stats: AutumnStatsSnapshot): AutumnRecruitState {
  const initialReferrals = clamp(Math.floor((stats.network ?? 40) / 18) + 2, 2, 8);
  const schedule: Record<string, ScheduleSlotItem> = {};

  // 每周三下午预置导师固定组会 / 论文进度检查（真实压迫感）
  const meetingDays = [2, 7, 12, 17];
  const meetingTitles = [
    "导师组会 · 开题复核",
    "导师组会 · 论文初稿检查",
    "导师组会 · 图纸与文献抽查",
    "导师组会 · 预答辩摸底",
  ];
  meetingDays.forEach((day, idx) => {
    const key = slotKey(day, 1);
    schedule[key] = {
      id: `mentor-meeting-${idx}`,
      day,
      slot: 1,
      type: "mentor_meeting",
      label: meetingTitles[idx] ?? "导师组会",
      sublabel: "论文+3 · 好感+2（面试撞车可请假/翘会）",
      locked: true,
    };
  });

  return {
    currentDay: 0,
    dailyAppliedCount: 0,
    referralTokens: initialReferrals,
    globalPrepBuff: 0,
    mentorMeetingSkipped: 0,
    applications: {},
    schedule,
    logs: [
      {
        id: "log-init",
        day: 0,
        tone: "info",
        title: "金九银十 · 秋招日程启动",
        detail: `未来 4 周（20 个工作日）是校招黄金窗口。你拥有 ${initialReferrals} 张内推精投券；每周三下午有导师固定组会，请合理安排海投、备面、面试与回血。`,
      },
    ],
    pendingFinalInterview: null,
    finalInterviewAnswers: {},
    completed: false,
  };
}

export function generateProposedSlots(
  fromDay: number,
  schedule: Record<string, ScheduleSlotItem>,
  rng: () => number = Math.random
): ProposedSlot[] {
  const candidates: ProposedSlot[] = [];
  const startDay = Math.min(TOTAL_AUTUMN_DAYS - 1, fromDay + 1);
  const endDay = Math.min(TOTAL_AUTUMN_DAYS - 1, fromDay + 4);

  for (let d = startDay; d <= endDay; d++) {
    // 面试主要安排在上午/下午，偶尔晚上加面
    const slots: TimeSlotIndex[] = [0, 1, 2];
    for (const s of slots) {
      if (s === 2 && rng() > 0.35) continue;
      const existing = schedule[slotKey(d, s)];
      // 允许偶发撞上导师组会制造抉择，但尽量避开已有面试
      if (existing && existing.type === "interview") continue;
      candidates.push({ day: d, slot: s });
    }
  }

  // 如果候选不够（例如临近第4周末），放宽到剩余所有非面试格
  if (candidates.length < 2) {
    for (let d = fromDay; d < TOTAL_AUTUMN_DAYS; d++) {
      for (const s of [0, 1, 2] as TimeSlotIndex[]) {
        const existing = schedule[slotKey(d, s)];
        if (existing && existing.type === "interview") continue;
        if (!candidates.some((c) => c.day === d && c.slot === s)) {
          candidates.push({ day: d, slot: s });
        }
      }
    }
  }

  // 洗牌并挑出 2~3 个时间段，按时间升序排列
  const shuffled = [...candidates].sort(() => rng() - 0.5);
  const count = Math.min(shuffled.length, rng() < 0.65 ? 3 : 2);
  return shuffled
    .slice(0, count)
    .sort((a, b) => (a.day !== b.day ? a.day - b.day : a.slot - b.slot));
}

export function applyToCompany(
  state: AutumnRecruitState,
  company: AutumnCompanyInfo,
  useReferral: boolean,
  rng: () => number = Math.random
): { nextState: AutumnRecruitState; error?: string } {
  if (state.completed) return { nextState: state, error: "秋招日程已结束" };
  if (state.applications[company.id]) {
    return { nextState: state, error: `已经投递过 ${company.name}` };
  }
  if (state.dailyAppliedCount >= DAILY_APPLY_LIMIT) {
    return { nextState: state, error: `今日投递已达上限（${DAILY_APPLY_LIMIT} 家），先安排日程并推进到明天吧` };
  }
  if (useReferral && state.referralTokens <= 0) {
    return { nextState: state, error: "内推精投券已用完，可在日程表安排「找同门内推」补充" };
  }

  const profile = getCompanyRecruitProfile(company);
  const delaySpan = profile.responseDelayMax - profile.responseDelayMin + 1;
  const delay = profile.responseDelayMin + Math.floor(rng() * delaySpan);
  // 临近第4周末时加快 HR 响应，确保玩家最后几天投保底也有机会出结果
  const resolveDay = Math.min(TOTAL_AUTUMN_DAYS - 1, state.currentDay + delay);

  const app: AutumnApplication = {
    companyId: company.id,
    appliedDay: state.currentDay,
    usedReferral: useReferral,
    status: "screening",
    currentRound: 1,
    totalRounds: profile.totalRounds,
    nextEventDay: resolveDay,
    proposedSlots: [],
    inviteExpireDay: null,
    scheduledDay: null,
    scheduledSlot: null,
    prepBonus: 0,
    offerDeadlineDay: null,
    lastFeedback: useReferral ? "已通过内推通道投递，等待业务简历评估" : "已网申投递，等待 HR 筛选",
  };

  return {
    nextState: {
      ...state,
      dailyAppliedCount: state.dailyAppliedCount + 1,
      referralTokens: useReferral ? state.referralTokens - 1 : state.referralTokens,
      applications: {
        ...state.applications,
        [company.id]: app,
      },
      logs: [
        {
          id: makeLogId(state.currentDay, `apply-${company.id}`),
          day: state.currentDay,
          tone: "info",
          title: `${useReferral ? "内推精投" : "网申投递"} · ${company.name}`,
          detail: `预计 ${Math.max(1, resolveDay - state.currentDay)} 个工作日内收到简历筛选结果。`,
        },
        ...state.logs,
      ].slice(0, 60),
    },
  };
}

export function scheduleInterviewSlot(
  state: AutumnRecruitState,
  company: AutumnCompanyInfo,
  day: number,
  slot: TimeSlotIndex,
  stats: AutumnStatsSnapshot,
  allowReplace = false
): { nextState: AutumnRecruitState; nextStats: AutumnStatsSnapshot; warning?: string; error?: string } {
  const app = state.applications[company.id];
  if (!app || app.status !== "invite_pending") {
    return { nextState: state, nextStats: stats, error: "该公司的约面邀请已失效或已排期" };
  }
  if (day < state.currentDay || day >= TOTAL_AUTUMN_DAYS) {
    return { nextState: state, nextStats: stats, error: "无法排期到过去的日期" };
  }
  const key = slotKey(day, slot);
  const existing = state.schedule[key];
  if (existing && existing.type === "interview" && !allowReplace) {
    return { nextState: state, nextStats: stats, error: "该时段已安排了其他面试，请先取消或换一个时段" };
  }

  let nextStats = { ...stats };
  let warning: string | undefined;
  let mentorMeetingSkipped = state.mentorMeetingSkipped;
  const extraLogs: AutumnLogEntry[] = [];
  const nextApplications: Record<string, AutumnApplication> = { ...state.applications };

  if (existing && existing.type === "interview" && existing.companyId && allowReplace) {
    const oldApp = nextApplications[existing.companyId];
    if (oldApp && oldApp.status === "scheduled") {
      nextApplications[existing.companyId] = {
        ...oldApp,
        status: "withdrawn",
        scheduledDay: null,
        scheduledSlot: null,
        lastFeedback: `因时间冲突，主动取消面试以让位给 ${company.name}`,
      };
      extraLogs.push({
        id: makeLogId(state.currentDay, `replace-${existing.companyId}`),
        day: state.currentDay,
        tone: "warn",
        title: `取消并替换 · ${existing.label}`,
        detail: `你取消了 ${existing.label}，将该时段让给了 ${company.name}。`,
      });
    }
  }

  if (existing && existing.type === "mentor_meeting") {
    mentorMeetingSkipped += 1;
    if ((stats.mentorFavorability ?? 50) >= 55) {
      nextStats.mentorFavorability = clamp((nextStats.mentorFavorability ?? 50) - 3, 0, 100);
      warning = "你向导师请假去参加面试，导师勉强批了假（导师认可度 -3）";
      extraLogs.push({
        id: makeLogId(state.currentDay, `leave-${company.id}`),
        day: state.currentDay,
        tone: "warn",
        title: `请假冲突 · 覆盖${existing.label}`,
        detail: warning,
      });
    } else {
      nextStats.mentorFavorability = clamp((nextStats.mentorFavorability ?? 50) - 8, 0, 100);
      nextStats.thesisScore = clamp((nextStats.thesisScore ?? 60) - 3, 0, 100);
      nextStats.stress = clamp((nextStats.stress ?? 50) - 4, 0, 100);
      warning = "导师没批假，你硬着头皮翘了组会去面试（导师认可度 -8，论文 -3）";
      extraLogs.push({
        id: makeLogId(state.currentDay, `skip-${company.id}`),
        day: state.currentDay,
        tone: "warn",
        title: `翘掉组会 · 强排 ${company.name}`,
        detail: warning,
      });
    }
  }

  const roundName = getRoundLabel(app.currentRound, app.totalRounds);
  const nextSchedule: Record<string, ScheduleSlotItem> = {
    ...state.schedule,
    [key]: {
      id: `iv-${company.id}-r${app.currentRound}`,
      day,
      slot,
      type: "interview",
      companyId: company.id,
      round: app.currentRound,
      label: `${company.name} · ${roundName}`,
      sublabel: company.category,
    },
  };

  const nextApp: AutumnApplication = {
    ...app,
    status: "scheduled",
    scheduledDay: day,
    scheduledSlot: slot,
    proposedSlots: [],
    inviteExpireDay: null,
    lastFeedback: `已预约 ${formatSlotShort(day, slot)} 进行${roundName}`,
  };

  return {
    nextStats,
    warning,
    nextState: {
      ...state,
      mentorMeetingSkipped,
      schedule: nextSchedule,
      applications: {
        ...nextApplications,
        [company.id]: nextApp,
      },
      logs: [
        ...extraLogs,
        {
          id: makeLogId(state.currentDay, `sched-${company.id}`),
          day: state.currentDay,
          tone: "info",
          title: `已约面 · ${company.name} ${roundName}`,
          detail: `排入 ${formatSlotShort(day, slot)}。记得在面试前抽空安排「针对性备面」提高胜率。`,
        },
        ...state.logs,
      ].slice(0, 60),
    },
  };
}

export function assignDailyActivity(
  state: AutumnRecruitState,
  day: number,
  slot: TimeSlotIndex,
  type: Exclude<ScheduleItemType, "interview" | "mentor_meeting">,
  targetCompany?: AutumnCompanyInfo
): { nextState: AutumnRecruitState; error?: string } {
  if (day < state.currentDay || day >= TOTAL_AUTUMN_DAYS) {
    return { nextState: state, error: "只能安排今天或未来的时段" };
  }
  const key = slotKey(day, slot);
  const existing = state.schedule[key];
  if (existing && (existing.type === "interview" || existing.type === "mentor_meeting")) {
    return { nextState: state, error: "该时段已被面试或导师组会占用" };
  }

  let label = "";
  let sublabel = "";
  if (type === "prep") {
    label = targetCompany ? `备面 · ${targetCompany.name}` : "通用刷面经";
    sublabel = targetCompany ? "该场面试表现分 +11" : "下场表现分 +5 · 逻辑微涨";
  } else if (type === "thesis") {
    label = "赶论文 / 改图";
    sublabel = "论文估分 +4 · 导师认可 +2 · 抗压 -2";
  } else if (type === "rest") {
    label = "喘息回血 / 倾诉";
    sublabel = "抗压 +11 · 自我怀疑 -6 · 焦虑 -4";
  } else {
    label = "找同门内推 & 模面";
    sublabel = "内推精投券 +2 · 表达 +1 · 催促泡池进度";
  }

  return {
    nextState: {
      ...state,
      schedule: {
        ...state.schedule,
        [key]: {
          id: `act-${day}-${slot}-${type}`,
          day,
          slot,
          type,
          companyId: targetCompany?.id,
          label,
          sublabel,
        },
      },
    },
  };
}

export function clearScheduleSlot(
  state: AutumnRecruitState,
  day: number,
  slot: TimeSlotIndex
): AutumnRecruitState {
  if (day < state.currentDay) return state;
  const key = slotKey(day, slot);
  const existing = state.schedule[key];
  if (!existing || existing.locked) return state;

  const nextSchedule = { ...state.schedule };
  delete nextSchedule[key];

  // 如果取消的是一场已预约面试，退回为“待约面”（仅保留原剩余天数的重新选座机会）或直接放弃
  if (existing.type === "interview" && existing.companyId) {
    const app = state.applications[existing.companyId];
    if (app && app.status === "scheduled") {
      return {
        ...state,
        schedule: nextSchedule,
        applications: {
          ...state.applications,
          [existing.companyId]: {
            ...app,
            status: "withdrawn",
            scheduledDay: null,
            scheduledSlot: null,
            lastFeedback: "主动取消了已预约的面试，流程终止",
          },
        },
        logs: [
          {
            id: makeLogId(state.currentDay, `cancel-${existing.companyId}`),
            day: state.currentDay,
            tone: "warn",
            title: `取消面试 · ${existing.label}`,
            detail: "你主动退出了该场面试以腾出时间段。",
          },
          ...state.logs,
        ].slice(0, 60),
      };
    }
  }

  return {
    ...state,
    schedule: nextSchedule,
  };
}

export function respondToOffer(
  state: AutumnRecruitState,
  company: AutumnCompanyInfo,
  accept: boolean
): AutumnRecruitState {
  const app = state.applications[company.id];
  if (!app || app.status !== "offered") return state;

  const nextStatus = accept ? "offer_accepted" : "offer_declined";
  return {
    ...state,
    applications: {
      ...state.applications,
      [company.id]: {
        ...app,
        status: nextStatus,
        offerDeadlineDay: null,
        lastFeedback: accept
          ? "已确认接下意向书，纳入最终毕业 Offer 抉择池"
          : "已礼貌婉拒该 Offer，继续冲刺其他目标",
      },
    },
    logs: [
      {
        id: makeLogId(state.currentDay, `offer-${accept ? "acc" : "dec"}-${company.id}`),
        day: state.currentDay,
        tone: accept ? "offer" : "info",
        title: accept ? `锁定 Offer · ${company.name}` : `婉拒 Offer · ${company.name}`,
        detail: accept
          ? `已稳稳收入囊中（${company.salary}），可继续冲击其他梦校/大厂，最终在毕业前统一决断。`
          : "已释放名额给其他同学，轻装上阵继续冲刺。",
      },
      ...state.logs,
    ].slice(0, 60),
  };
}

export function getRoundLabel(round: number, totalRounds: number): string {
  if (round >= totalRounds) return "终面";
  if (round === 1) return "一面";
  if (round === 2) return "二面";
  return `第${round}面`;
}

function buildFinalInterviewPrompt(
  company: AutumnCompanyInfo,
  day: number,
  slot: TimeSlotIndex,
  stats: AutumnStatsSnapshot
): FinalInterviewPrompt {
  const activePerks = getActivePerks(stats);
  const hasPerk = (id: string) => activePerks.some((p) => p.id === id);

  const byCategory: Record<string, { q: string; opts: FinalInterviewOption[] }> = {
    "互联网大厂": {
      q: `「${company.name} · 终面总监」：你本科研究生都是建筑学，为什么不继续画图而要跨行做互联网？如果进组后发现日常全是写文档和扯皮，你能坚持下来吗？`,
      opts: [
        {
          id: "spatial_transfer",
          text: "把建筑空间动线与商业用户路径类比，用过往作品/实习案例拆解我如何做需求权衡",
          bonus: hasPerk("spatial_pm") || hasPerk("ai_pm_track") ? 18 : 10,
          perkId: hasPerk("spatial_pm") ? "spatial_pm" : hasPerk("ai_pm_track") ? "ai_pm_track" : undefined,
          perkName: hasPerk("spatial_pm") ? "空间型产品经理" : hasPerk("ai_pm_track") ? "AI 产品预备役" : undefined,
          feedback: "总监点头：跨界迁移讲得很透彻，不是空喊口号。",
        },
        {
          id: "humble_grit",
          text: "坦承建筑行业下行，强调自己熬夜赶图练就的极强抗压和落地执行力",
          bonus: 6,
          feedback: "总监评价：诚实且耐操，但产品视角略显朴素。",
        },
        {
          id: "bold_critique",
          text: "直接指出公司近期一款核心产品的交互痛点并给出重构建议",
          bonus: (stats.logic ?? 50) >= 72 ? 14 : -4,
          feedback: (stats.logic ?? 50) >= 72 ? "锋芒毕露但切中要害，总监眼前一亮！" : "略显激进，被总监反问业务背景时有点接不住。",
        },
      ],
    },
    "咨询公司": {
      q: `「${company.name} · 合伙人终面」：现在给你 3 分钟，如果一家传统地产集团想向新能源园区转型，你会从哪三个维度搭建诊断框架？`,
      opts: [
        {
          id: "mece_framework",
          text: "立刻用 MECE 拆解「政策补贴 × 资产盘活率 × 运营现金流」，结合建筑空间坪效给出测算思路",
          bonus: hasPerk("consulting_brain") ? 18 : 10,
          perkId: hasPerk("consulting_brain") ? "consulting_brain" : undefined,
          perkName: hasPerk("consulting_brain") ? "咨询型大脑" : undefined,
          feedback: "合伙人赞许：结构极其清晰，还有行业实体体感。",
        },
        {
          id: "case_compare",
          text: "列举国内外两个标杆园区案例，从对标角度切入分析",
          bonus: 7,
          feedback: "案例扎实，但结构化推演稍慢半拍。",
        },
        {
          id: "design_first",
          text: "先从绿色建筑节能规范和场地微气候讲起",
          bonus: -3,
          feedback: "合伙人提醒：我们看的是商业回报，不是建筑方案汇报。",
        },
      ],
    },
    "外企科技": {
      q: `「${company.name} · Hiring Manager」：Tell me about a time you disagreed with a senior authority (like your thesis advisor) and how you resolved it.`,
      opts: [
        {
          id: "star_english",
          text: "用流畅的 STAR 法则复盘一次用数据与原型说服导师改方案的经历",
          bonus: hasPerk("design_compound") ? 18 : (stats.english ?? 50) >= 75 ? 12 : 5,
          perkId: hasPerk("design_compound") ? "design_compound" : undefined,
          perkName: hasPerk("design_compound") ? "设计复合体" : undefined,
          feedback: "Hiring Manager: Clear, empathetic, and data-driven collaboration.",
        },
        {
          id: "respect_compromise",
          text: "强调团队和谐，说明自己如何折中平衡各方意见",
          bonus: 6,
          feedback: "稳妥得体，但个人 Ownership 感稍弱。",
        },
        {
          id: "tech_detail",
          text: "重点展示自己独立攻坚的技术与审美细节",
          bonus: 8,
          feedback: "专业能力在线，沟通节奏略紧张。",
        },
      ],
    },
    "传统路径": {
      q: `「${company.name} · 总建筑师终面」：现在院里项目周期压得很紧，同时你论文也在收尾，你怎么证明你不是拿我们当“保底过渡”的？`,
      opts: [
        {
          id: "craft_passion",
          text: "展示自己扎实的空间构造功底与落地项目图纸，表达对好建筑的长期热爱",
          bonus: hasPerk("academic_elite") ? 18 : 11,
          perkId: hasPerk("academic_elite") ? "academic_elite" : undefined,
          perkName: hasPerk("academic_elite") ? "学院派" : undefined,
          feedback: "总师欣慰：现在沉得下心画好图的研究生不多了。",
        },
        {
          id: "efficiency_tools",
          text: "强调自己会参数化与 AI 辅助出图，能帮团队把方案效率翻倍",
          bonus: 10,
          feedback: "总师很感兴趣，觉得你能带来新工作流。",
        },
        {
          id: "salary_honest",
          text: "委婉询问加班强度与项目提成发放周期",
          bonus: -4,
          feedback: "总师笑了笑：年轻人关心待遇正常，但氛围瞬间微妙了起来。",
        },
      ],
    },
    "游戏公司": {
      q: `「${company.name} · 主策划/制作人终面」：我们面过不少建筑系同学，作品集渲染图都很惊艳。但游戏关卡不是静态雕塑——你如何证明你做的空间不会“看着宏大，玩家跑起来却迷路、动线死板”？`,
      opts: [
        {
          id: "level_whitebox",
          text: "从玩家视角而非上帝视角切入：先用「兴趣点 POI + 视线引导 + 节奏张弛」做可玩白盒原型，跑通核心体验再谈建筑表皮",
          bonus: hasPerk("level_architect") || hasPerk("spatial_pm") ? 18 : 11,
          perkId: hasPerk("level_architect") ? "level_architect" : hasPerk("spatial_pm") ? "spatial_pm" : undefined,
          perkName: hasPerk("level_architect") ? "关卡建筑师" : hasPerk("spatial_pm") ? "空间型产品经理" : undefined,
          feedback: "制作人眼前一亮：你真的懂白盒测试和玩家视线引导，不是纸上谈兵！",
        },
        {
          id: "player_emotion",
          text: "拆解贵司代表作里一段让我印象最深的地图体验，从玩家情绪曲线角度提出一套微调方案",
          bonus: (stats.empathy ?? 50) >= 65 ? 13 : 7,
          feedback: (stats.empathy ?? 50) >= 65 ? "主策频频点头：对我们游戏的体验细节拆得很准。" : "诚意满满，但拆解颗粒度还可以再深一点。",
        },
        {
          id: "pure_arch_model",
          text: "强调自己在历史建筑测绘与高精度建模上的功底，承诺能把场景还原度拉满",
          bonus: -3,
          feedback: "制作人提醒：我们招的是懂玩法的策划，不是只管还原度的外包建模。",
        },
      ],
    },
  };

  const fallback = byCategory["互联网大厂"];
  const picked = byCategory[company.category] ?? fallback;

  return {
    companyId: company.id,
    companyName: company.name,
    category: company.category,
    day,
    slot,
    question: picked.q,
    options: picked.opts,
  };
}

interface DayResolutionContext {
  state: AutumnRecruitState;
  stats: AutumnStatsSnapshot;
  companiesMap: Map<string, AutumnCompanyInfo>;
  offerBuffs: Record<string, number>;
  internshipCount: number;
  rng: () => number;
  finalInterviewBonusMap?: Record<string, { bonus: number; feedback: string }>;
}

export interface AutumnInterviewOutcomeLog {
  day: number;
  companyId: string;
  companyName: string;
  category: string;
  round: number;
  totalRounds: number;
  isFinal: boolean;
  passed: boolean;
  expectedRate: number;
  prepBonus: number;
  fatigueTriggered: boolean;
}

export interface AdvanceDayResult {
  nextState: AutumnRecruitState;
  nextStats: AutumnStatsSnapshot;
  pausedForFinal: boolean;
  interviewOutcomes: AutumnInterviewOutcomeLog[];
}

function resolveDayCore(ctx: DayResolutionContext): AdvanceDayResult {
  const { companiesMap, offerBuffs, internshipCount, rng } = ctx;
  const finalInterviewBonusMap: Record<string, { bonus: number; feedback: string }> = {
    ...(ctx.state.finalInterviewAnswers ?? {}),
    ...(ctx.finalInterviewBonusMap ?? {}),
  };
  const day = ctx.state.currentDay;
  if (day >= TOTAL_AUTUMN_DAYS || ctx.state.completed) {
    return { nextState: { ...ctx.state, completed: true }, nextStats: ctx.stats, pausedForFinal: false, interviewOutcomes: [] };
  }

  // 先检查今天是否有尚未回答的“终面”
  const todaySlots: TimeSlotIndex[] = [0, 1, 2];
  for (const s of todaySlots) {
    const item = ctx.state.schedule[slotKey(day, s)];
    if (item && item.type === "interview" && item.companyId && !item.resolved) {
      const app = ctx.state.applications[item.companyId];
      const company = companiesMap.get(item.companyId);
      if (
        app &&
        company &&
        app.currentRound >= app.totalRounds &&
        !finalInterviewBonusMap[company.id]
      ) {
        const prompt = buildFinalInterviewPrompt(company, day, s, ctx.stats);
        return {
          nextState: {
            ...ctx.state,
            pendingFinalInterview: prompt,
            finalInterviewAnswers: finalInterviewBonusMap,
          },
          nextStats: ctx.stats,
          pausedForFinal: true,
          interviewOutcomes: [],
        };
      }
    }
  }

  let nextStats: AutumnStatsSnapshot = { ...ctx.stats };
  const nextSchedule: Record<string, ScheduleSlotItem> = { ...ctx.state.schedule };
  const nextApps: Record<string, AutumnApplication> = { ...ctx.state.applications };
  let referralTokens = ctx.state.referralTokens;
  let globalPrepBuff = ctx.state.globalPrepBuff;
  const newLogs: AutumnLogEntry[] = [];
  const interviewOutcomes: AutumnInterviewOutcomeLog[] = [];

  // 统计今日面试场次（用于判断第3场脑雾疲劳）
  let interviewsDoneToday = 0;

  // 1. 依次结算今天上午 / 下午 / 晚上 3 个时段
  for (const s of todaySlots) {
    const key = slotKey(day, s);
    const item = nextSchedule[key];

    if (!item) {
      // 空闲格轻微自然回血
      nextStats.stress = clamp((nextStats.stress ?? 50) + 2, 0, 100);
      continue;
    }

    if (item.type === "mentor_meeting") {
      nextStats.thesisScore = clamp((nextStats.thesisScore ?? 60) + 3, 0, 100);
      nextStats.mentorFavorability = clamp((nextStats.mentorFavorability ?? 50) + 2, 0, 100);
      nextStats.stress = clamp((nextStats.stress ?? 50) - 3, 0, 100);
      nextSchedule[key] = { ...item, resolved: true, outcomeText: "按时汇报 · 论文+3 好感+2", outcomeTone: "neutral" };
      newLogs.push({
        id: makeLogId(day, `meeting-${s}`),
        day,
        tone: "info",
        title: `完成 ${item.label}`,
        detail: "顶着秋招压力完成了导师的阶段检查（论文 +3，导师认可度 +2，抗压 -3）。",
      });
    } else if (item.type === "prep") {
      nextStats.stress = clamp((nextStats.stress ?? 50) - 2, 0, 100);
      if (item.companyId && nextApps[item.companyId]) {
        const target = nextApps[item.companyId];
        nextApps[item.companyId] = {
          ...target,
          prepBonus: Math.min(16, target.prepBonus + 11),
        };
        nextSchedule[key] = { ...item, resolved: true, outcomeText: "针对性备面完成 · 表现分 +11", outcomeTone: "success" };
        newLogs.push({
          id: makeLogId(day, `prep-${s}`),
          day,
          tone: "info",
          title: `备面完成 · ${item.label}`,
          detail: "针对该公司 JD 深挖了业务真题并打磨作品集案例，该场面试表现分 +11。",
        });
      } else {
        globalPrepBuff = Math.min(9, globalPrepBuff + 5);
        nextStats.logic = clamp((nextStats.logic ?? 50) + 1, 0, 100);
        nextSchedule[key] = { ...item, resolved: true, outcomeText: "面经积累 · 下场表现分 +5", outcomeTone: "success" };
      }
    } else if (item.type === "thesis") {
      nextStats.thesisScore = clamp((nextStats.thesisScore ?? 60) + 4, 0, 100);
      nextStats.mentorFavorability = clamp((nextStats.mentorFavorability ?? 50) + 2, 0, 100);
      nextStats.stress = clamp((nextStats.stress ?? 50) - 2, 0, 100);
      nextSchedule[key] = { ...item, resolved: true, outcomeText: "论文推进 +4 · 导师认可 +2", outcomeTone: "success" };
    } else if (item.type === "rest") {
      nextStats.stress = clamp((nextStats.stress ?? 50) + 11, 0, 100);
      nextStats.selfDoubt = clamp((nextStats.selfDoubt ?? 20) - 6, 0, 100);
      nextStats.ageAnxiety = clamp((nextStats.ageAnxiety ?? 20) - 4, 0, 100);
      nextSchedule[key] = { ...item, resolved: true, outcomeText: "心态回血 · 抗压 +11", outcomeTone: "success" };
    } else if (item.type === "referral") {
      referralTokens = Math.min(10, referralTokens + 2);
      nextStats.expression = clamp((nextStats.expression ?? 50) + 1, 0, 100);
      // 顺便帮正在泡池子的公司加速 1 天
      let spedUp = 0;
      for (const cid of Object.keys(nextApps)) {
        if (nextApps[cid].status === "pooled" && nextApps[cid].nextEventDay > day + 1) {
          nextApps[cid] = { ...nextApps[cid], nextEventDay: nextApps[cid].nextEventDay - 1 };
          spedUp += 1;
        }
      }
      nextSchedule[key] = {
        ...item,
        resolved: true,
        outcomeText: spedUp > 0 ? "内推券 +2 · 催促了泡池进度" : "内推精投券 +2 · 表达 +1",
        outcomeTone: "success",
      };
    } else if (item.type === "interview" && item.companyId) {
      interviewsDoneToday += 1;
      const app = nextApps[item.companyId];
      const company = companiesMap.get(item.companyId);
      if (!app || !company) continue;

      const evalInfo = evaluateCompanyMatch(company, nextStats, offerBuffs, internshipCount);
      const diagnosis = diagnoseCompanyFit(company, nextStats);
      const profile = getCompanyRecruitProfile(company);
      const isFinal = app.currentRound >= app.totalRounds;
      const roundLabel = getRoundLabel(app.currentRound, app.totalRounds);

      // 分轮次能力侧重偏移：一面重硬实力，二面重业务深挖，终面重软实力格局
      let roundScore = diagnosis.weightedScore;
      if (isFinal) {
        const softAvg =
          ((nextStats.expression ?? 50) +
            (nextStats.empathy ?? 50) +
            (nextStats.leadership ?? 45) +
            (nextStats.alignment ?? 50) +
            (nextStats.stress ?? 50)) /
          5;
        roundScore = diagnosis.weightedScore * 0.55 + softAvg * 0.45;
      } else if (app.currentRound === 2) {
        const deepAvg =
          ((nextStats.structured ?? 50) +
            (nextStats.commercial ?? 45) +
            (nextStats.industryResearch ?? 45) +
            (nextStats.writingDepth ?? 45)) /
            4 +
          Math.min(16, internshipCount * 4);
        roundScore = diagnosis.weightedScore * 0.7 + deepAvg * 0.3;
      } else {
        const r1Extra = ((nextStats.fastLearning ?? 50) + (nextStats.execution ?? 50)) / 2;
        roundScore = diagnosis.weightedScore * 0.85 + r1Extra * 0.15;
      }

      // 运营与状态修正项 M_mod
      const roundStepPenalty = isFinal ? -4 : app.currentRound === 2 ? -2 : 0;
      let mod =
        roundStepPenalty +
        app.prepBonus +
        globalPrepBuff +
        evalInfo.perkBonus * 0.7 +
        evalInfo.offerBuff * 0.5 +
        1.5;
      const notes: string[] = [];

      if (app.prepBonus > 0) notes.push(`针对备面+${app.prepBonus}`);
      if (evalInfo.perkBonus > 0) notes.push(`特质+${Math.round(evalInfo.perkBonus * 0.7)}`);

      // 连轴转疲劳惩罚
      if (interviewsDoneToday >= 3) {
        mod -= 9;
        nextStats.stress = clamp((nextStats.stress ?? 50) - 6, 0, 100);
        notes.push("一日三面脑雾-9");
      }

      // 极端心态影响
      if ((nextStats.stress ?? 50) < 25 || (nextStats.selfDoubt ?? 20) > 75) {
        mod -= 6;
        notes.push("心态波动-6");
      }

      // 终面回答加成
      const finalExtra = finalInterviewBonusMap?.[company.id];
      if (finalExtra) {
        const mappedBonus = Math.round(finalExtra.bonus * 0.75);
        mod += mappedBonus;
        notes.push(`终面应答${mappedBonus >= 0 ? "+" : ""}${mappedBonus}`);
      }

      // 钟形随机因子 ε = (u1 - u2) * sigma
      const sigma = isFinal ? 16 : 14;
      const meanDelta = roundScore - diagnosis.benchmark - diagnosis.weaknessPenalty + mod;
      const expectedRate = triangularPassProbability(meanDelta, sigma);
      const eps = sampleTriangularNoise(sigma, rng);
      const netDelta = meanDelta + eps;
      const passed = netDelta >= 0;

      interviewOutcomes.push({
        day,
        companyId: company.id,
        companyName: company.name,
        category: company.category,
        round: app.currentRound,
        totalRounds: app.totalRounds,
        isFinal,
        passed,
        expectedRate: Math.round(expectedRate),
        prepBonus: app.prepBonus,
        fatigueTriggered: interviewsDoneToday >= 3,
      });

      // 极端面试官运气事件文案
      let luckTag = "";
      if (eps >= 10.5) {
        luckTag = "遇到极度投缘的神仙面试官，现场聊得非常顺畅；";
      } else if (eps <= -10.5) {
        luckTag = "撞上硬核压力面，被连环追问细节；";
      }

      // 可解释亮点 / 短板归因
      const strengthHint = diagnosis.topStrength
        ? `「${diagnosis.topStrength.label}」表现亮眼`
        : "综合基础稳健";
      const weaknessHint = diagnosis.topWeakness
        ? `面试官指出「${diagnosis.topWeakness.label}」相对偏弱`
        : "临场细节发挥略逊一筹";

      // 通用面经消耗一半，针对备面清零
      globalPrepBuff = Math.floor(globalPrepBuff / 2);
      nextStats.stress = clamp((nextStats.stress ?? 50) - 5, 0, 100);
      nextStats.expression = clamp((nextStats.expression ?? 50) + (passed ? 1 : 0), 0, 100);

      if (passed) {
        nextStats.selfDoubt = clamp((nextStats.selfDoubt ?? 20) - 3, 0, 100);
        if (isFinal) {
          // 现实映射：终面通过不立刻发 Offer，全部进入漫长的横向比较/排序池，记录终面表现分留到毕业开奖
          const checkDay = Math.min(TOTAL_AUTUMN_DAYS - 1, day + (profile.totalRounds >= 3 ? 3 : 2));
          nextApps[company.id] = {
            ...app,
            status: "pooled",
            prepBonus: 0,
            finalScoreDelta: Math.round(netDelta * 10) / 10,
            scheduledDay: null,
            scheduledSlot: null,
            nextEventDay: checkDay,
            lastFeedback: `终面已通过（${strengthHint}，预估胜率 ${expectedRate}%），进入漫长横向排序池`,
          };
          nextSchedule[key] = { ...item, resolved: true, outcomeText: `终面通过 · 横向泡池中`, outcomeTone: "success" };
          newLogs.push({
            id: makeLogId(day, `pool-${company.id}`),
            day,
            tone: "pass",
            title: `${company.name} 终面通过 → 进入横向排序`,
            detail: `${luckTag}${finalExtra?.feedback ?? `你的${strengthHint}获总监认可`}（预估 ${expectedRate}%${notes.length ? `，${notes.join(" / ")}` : ""}）。HR 表示需多部门横向对比，最终 OC 待揭晓。`,
          });
        } else {
          // 晋级下一轮：等待 1~2 天 HR 约下一面
          const nextNotifyDay = Math.min(TOTAL_AUTUMN_DAYS - 1, day + profile.resultDelay);
          nextApps[company.id] = {
            ...app,
            status: "waiting_result",
            currentRound: app.currentRound + 1,
            prepBonus: 0,
            scheduledDay: null,
            scheduledSlot: null,
            nextEventDay: nextNotifyDay,
            lastFeedback: `${roundLabel}顺利通过（${strengthHint}），等待 HR 约${getRoundLabel(app.currentRound + 1, app.totalRounds)}`,
          };
          nextSchedule[key] = { ...item, resolved: true, outcomeText: `${roundLabel}通过（${expectedRate}%）`, outcomeTone: "success" };
          newLogs.push({
            id: makeLogId(day, `pass-${company.id}`),
            day,
            tone: "pass",
            title: `${company.name} ${roundLabel}通过`,
            detail: `${luckTag}你的${strengthHint}（预估 ${expectedRate}%${notes.length ? `，${notes.join(" / ")}` : ""}），预计 ${Math.max(1, nextNotifyDay - day)} 天后收到下一面约面。`,
          });
        }
      } else {
        // 面试挂
        nextStats.selfDoubt = clamp((nextStats.selfDoubt ?? 20) + 5, 0, 100);
        nextStats.ageAnxiety = clamp((nextStats.ageAnxiety ?? 20) + 3, 0, 100);
        nextApps[company.id] = {
          ...app,
          status: "interview_rejected",
          prepBonus: 0,
          scheduledDay: null,
          scheduledSlot: null,
          lastFeedback: `${roundLabel}止步：${weaknessHint}`,
        };
        nextSchedule[key] = { ...item, resolved: true, outcomeText: `${roundLabel}遗憾止步`, outcomeTone: "fail" };
        newLogs.push({
          id: makeLogId(day, `fail-${company.id}`),
          day,
          tone: "reject",
          title: `感谢信 · ${company.name} ${roundLabel}未通过`,
          detail: `${luckTag}${finalExtra?.feedback ? `${finalExtra.feedback} ` : ""}${weaknessHint}（预估 ${expectedRate}%${notes.length ? `，${notes.join(" / ")}` : ""}）。调整策略，继续下一场！`,
        });
      }
    }
  }

  // 2. 推进到次日，触发异步 HR 筛选、约面通知、泡池子开奖、过期清理
  const nextDay = day + 1;
  const completed = nextDay >= TOTAL_AUTUMN_DAYS;

  if (!completed) {
    for (const cid of Object.keys(nextApps)) {
      const app = nextApps[cid];
      const company = companiesMap.get(cid);
      if (!company) continue;

      // (a) 过期未约面
      if (app.status === "invite_pending" && app.inviteExpireDay !== null && nextDay > app.inviteExpireDay) {
        nextApps[cid] = {
          ...app,
          status: "withdrawn",
          proposedSlots: [],
          lastFeedback: "超过 HR 约面截止日期未确认，面试名额已释放",
        };
        newLogs.push({
          id: makeLogId(nextDay, `invexp-${cid}`),
          day: nextDay,
          tone: "warn",
          title: `约面过期 · ${company.name}`,
          detail: "未能在截止日期前排入日程，HR 已释放该面试席位。",
        });
        continue;
      }

      // (b) Offer 逼签倒计时到期
      if (app.status === "offered" && app.offerDeadlineDay !== null && nextDay > app.offerDeadlineDay) {
        nextApps[cid] = {
          ...app,
          status: "offer_expired",
          offerDeadlineDay: null,
          lastFeedback: "未在逼签截止日前确认，意向书已作废",
        };
        newLogs.push({
          id: makeLogId(nextDay, `offexp-${cid}`),
          day: nextDay,
          tone: "warn",
          title: `Offer 超期作废 · ${company.name}`,
          detail: "因观望超时未签三方意向，公司已取消该 Offer。",
        });
        continue;
      }

      // (c) 简历初筛到期
      if (app.status === "screening" && nextDay >= app.nextEventDay) {
        const evalInfo = evaluateCompanyMatch(company, nextStats, offerBuffs, internshipCount);
        const finalResumeRate = clamp(evalInfo.resumePassRate + (app.usedReferral ? 22 : 0), 12, 96);
        if (rng() * 100 < finalResumeRate) {
          const proposed = generateProposedSlots(nextDay, nextSchedule, rng);
          if (proposed.length > 0) {
            nextApps[cid] = {
              ...app,
              status: "invite_pending",
              proposedSlots: proposed,
              inviteExpireDay: Math.min(TOTAL_AUTUMN_DAYS - 1, nextDay + 2),
              lastFeedback: `简历通过筛选！HR 发来一面约面（${proposed.length} 个可选时段）`,
            };
            newLogs.push({
              id: makeLogId(nextDay, `inv1-${cid}`),
              day: nextDay,
              tone: "invite",
              title: `收到一面邀请 · ${company.name}`,
              detail: `请在日程表从 ${proposed.map((p) => formatSlotShort(p.day, p.slot)).join(" / ")} 中择一排期。`,
            });
          } else {
            nextApps[cid] = { ...app, status: "resume_rejected", lastFeedback: "秋招收官时段已满，遗憾进入人才库" };
          }
        } else {
          nextStats.selfDoubt = clamp((nextStats.selfDoubt ?? 20) + 2, 0, 100);
          nextApps[cid] = {
            ...app,
            status: "resume_rejected",
            lastFeedback: `简历初筛未通过（匹配通过率 ${finalResumeRate}%），进入人才库`,
          };
          newLogs.push({
            id: makeLogId(nextDay, `resrej-${cid}`),
            day: nextDay,
            tone: "reject",
            title: `简历感谢信 · ${company.name}`,
            detail: "很遗憾你的简历未能进入面试环节，已纳入人才库。",
          });
        }
        continue;
      }

      // (d) 面试晋级后 HR 发下一轮约面
      if (app.status === "waiting_result" && nextDay >= app.nextEventDay) {
        const proposed = generateProposedSlots(nextDay, nextSchedule, rng);
        const rLabel = getRoundLabel(app.currentRound, app.totalRounds);
        if (proposed.length > 0) {
          nextApps[cid] = {
            ...app,
            status: "invite_pending",
            proposedSlots: proposed,
            inviteExpireDay: Math.min(TOTAL_AUTUMN_DAYS - 1, nextDay + 2),
            lastFeedback: `HR 发来${rLabel}约面邀请，请尽快排入日程`,
          };
          newLogs.push({
            id: makeLogId(nextDay, `invn-${cid}`),
            day: nextDay,
            tone: "invite",
            title: `收到${rLabel}邀请 · ${company.name}`,
            detail: `可选时段：${proposed.map((p) => formatSlotShort(p.day, p.slot)).join(" / ")}`,
          });
        } else {
          // 秋招尾声直接快评
          nextApps[cid] = {
            ...app,
            status: "pooled",
            nextEventDay: TOTAL_AUTUMN_DAYS - 1,
            lastFeedback: "秋招临近尾声，HR 将根据前面轮次综合评估",
          };
        }
        continue;
      }

      // (e) 终面横向泡池中途动态：不提前发 Offer，但可能突发“没有 HC”或“一直没消息”的焦虑感
      if (app.status === "pooled" && nextDay >= app.nextEventDay) {
        const profile = getCompanyRecruitProfile(company);
        // 大厂/外企/咨询/投行横向期更容易出现中途无 HC 通知
        const midNoHcChance = profile.totalRounds >= 3 ? 0.22 : 0.12;
        if (rng() < midNoHcChance) {
          nextStats.selfDoubt = clamp((nextStats.selfDoubt ?? 20) + 5, 0, 100);
          nextStats.ageAnxiety = clamp((nextStats.ageAnxiety ?? 20) + 4, 0, 100);
          nextApps[cid] = {
            ...app,
            status: "interview_rejected",
            lastFeedback: "终面通过但部门临时缩编（暂无 HC），遗憾进入人才库",
          };
          newLogs.push({
            id: makeLogId(nextDay, `nohc-${cid}`),
            day: nextDay,
            tone: "reject",
            title: `无 HC 通知 · ${company.name}`,
            detail: "HR 致电致歉：你的终面评价很好，但业务线本季 HC 临时冻结，暂时无法发放 Offer。",
          });
        } else {
          // 继续保持横向泡池，直到毕业结局前统一揭晓
          nextApps[cid] = {
            ...app,
            nextEventDay: TOTAL_AUTUMN_DAYS + 5, // 不再重复触发中途检查
            lastFeedback: "终面后一直没消息 · 官网仍显示「横向评估中」，最终结果待毕业前揭晓",
          };
          newLogs.push({
            id: makeLogId(nextDay, `silent-${cid}`),
            day: nextDay,
            tone: "warn",
            title: `漫长横向中 · ${company.name}`,
            detail: "终面过去好几天依旧杳无音信，群里都在问进度，只能先留着悬念继续冲下一家。",
          });
        }
      }
    }
  } else {
    // 第 4 周全部结束：保留所有终面通过（pooled）悬念，不在此刻公布 Offer，留到结局前统一开奖！
    const pooledCount = Object.values(nextApps).filter((a) => a.status === "pooled").length;
    newLogs.push({
      id: makeLogId(day, "autumn-end"),
      day,
      tone: "info",
      title: `秋招日程收官 · 共 ${pooledCount} 家终面通过等待开奖`,
      detail: "漫长的横向排序仍在后台发酵，最终哪些会发来正式 OC、哪些会无 HC 或石沉大海，将在毕业前正式揭晓。",
    });
  }

  return {
    pausedForFinal: false,
    interviewOutcomes,
    nextStats,
    nextState: {
      ...ctx.state,
      currentDay: nextDay,
      dailyAppliedCount: 0,
      referralTokens,
      globalPrepBuff,
      applications: nextApps,
      schedule: nextSchedule,
      logs: [...newLogs, ...ctx.state.logs].slice(0, 80),
      pendingFinalInterview: null,
      finalInterviewAnswers: {},
      completed,
    },
  };
}

export function advanceAutumnDay(
  state: AutumnRecruitState,
  companies: AutumnCompanyInfo[],
  stats: AutumnStatsSnapshot,
  offerBuffs: Record<string, number>,
  internshipCount: number,
  rng: () => number = Math.random
): AdvanceDayResult {
  const companiesMap = new Map(companies.map((c) => [c.id, c]));
  return resolveDayCore({
    state,
    stats,
    companiesMap,
    offerBuffs,
    internshipCount,
    rng,
  });
}

export function resolveFinalInterviewAndAdvance(
  state: AutumnRecruitState,
  optionId: string,
  companies: AutumnCompanyInfo[],
  stats: AutumnStatsSnapshot,
  offerBuffs: Record<string, number>,
  internshipCount: number,
  rng: () => number = Math.random
): AdvanceDayResult {
  const prompt = state.pendingFinalInterview;
  if (!prompt) {
    return advanceAutumnDay(state, companies, stats, offerBuffs, internshipCount, rng);
  }
  const chosen = prompt.options.find((o) => o.id === optionId) ?? prompt.options[0];
  const companiesMap = new Map(companies.map((c) => [c.id, c]));
  const mergedAnswers = {
    ...(state.finalInterviewAnswers ?? {}),
    [prompt.companyId]: { bonus: chosen.bonus, feedback: chosen.feedback },
  };
  return resolveDayCore({
    state: { ...state, pendingFinalInterview: null, finalInterviewAnswers: mergedAnswers },
    stats,
    companiesMap,
    offerBuffs,
    internshipCount,
    rng,
    finalInterviewBonusMap: mergedAnswers,
  });
}

export function getFinalPassedCompanyIds(state: AutumnRecruitState): string[] {
  return Object.values(state.applications)
    .filter(
      (app) =>
        app.status === "pooled" ||
        app.status === "offer_accepted" ||
        app.status === "offered"
    )
    .map((app) => app.companyId);
}

/** 保持旧导出名兼容 */
export function getFinalEarnedOfferIds(state: AutumnRecruitState): string[] {
  return getFinalPassedCompanyIds(state);
}

export function getFinalPassedScoreMap(state: AutumnRecruitState): Record<string, number> {
  const map: Record<string, number> = {};
  for (const app of Object.values(state.applications)) {
    if (app.status === "pooled" || app.status === "offer_accepted" || app.status === "offered") {
      map[app.companyId] = app.finalScoreDelta ?? 0;
    }
  }
  return map;
}

export interface PoolRevealOptions {
  education?: AutumnEducationContext | null;
  internships?: AutumnInternshipContext[];
  finalScoreDeltas?: Record<string, number>;
}

/**
 * 毕业前最终开奖：将秋招期间“通过终面、进入横向排序池”的公司逐一结算为
 * 正式 Offer（含两阶段动态定薪 + 多 Offer 竞品 Argue） / 无 HC 冻结 / 终面后一直没消息。
 */
export function resolveFinalPoolOutcomes(
  passedCompanyIds: string[],
  companies: AutumnCompanyInfo[],
  stats: AutumnStatsSnapshot,
  offerBuffs: Record<string, number>,
  internshipCount: number,
  rng: () => number = Math.random,
  options?: PoolRevealOptions
): { offeredIds: string[]; reveals: AutumnPoolRevealItem[] } {
  const companiesMap = new Map(companies.map((c) => [c.id, c]));
  const reveals: AutumnPoolRevealItem[] = [];
  const offeredIds: string[] = [];

  const scoredReveals: Array<{ item: AutumnPoolRevealItem; ocRate: number; perkBonus: number; finalScoreDelta: number }> = [];

  for (const cid of passedCompanyIds) {
    const comp = companiesMap.get(cid);
    if (!comp) continue;
    const evalInfo = evaluateCompanyMatch(comp, stats, offerBuffs, internshipCount);
    const weightProfile = getCompanyWeightProfile(comp);
    const savedDelta = options?.finalScoreDeltas?.[cid];
    const effectiveDelta = typeof savedDelta === "number" ? savedDelta : evalInfo.baseMeanDelta;

    // 赛道横向基准线 + 终面表现净差 + 特质/同门加成 + 市场 HC 轻微随机波动
    const hcNoise = sampleTriangularNoise(10, rng);
    const ocRate = clamp(
      weightProfile.ocBaseRate +
        effectiveDelta * 1.8 +
        evalInfo.perkBonus * 0.7 +
        evalInfo.offerBuff * 0.4 +
        hcNoise,
      18,
      92
    );

    if (rng() * 100 < ocRate) {
      offeredIds.push(comp.id);
      const item: AutumnPoolRevealItem = {
        companyId: comp.id,
        companyName: comp.name,
        category: comp.category,
        salary: comp.salary,
        outcome: "offered",
        reason: evalInfo.topStrength
          ? `熬过漫长横向排序，你的「${evalInfo.topStrength.label}」在候选池脱颖而出，HR 正式打来 OC！`
          : "熬过漫长横向排序，HR 正式打来 OC 电话发放意向书！",
      };
      reveals.push(item);
      scoredReveals.push({ item, ocRate, perkBonus: evalInfo.perkBonus, finalScoreDelta: effectiveDelta });
    } else {
      const isNoHc = rng() < weightProfile.noHcRatio;
      const item: AutumnPoolRevealItem = {
        companyId: comp.id,
        companyName: comp.name,
        category: comp.category,
        salary: comp.salary,
        outcome: isNoHc ? "no_hc" : "ghosted",
        reason: isNoHc
          ? "终面评价不错，但年终部门 HC 临时冻结，最终没能批下来编制。"
          : evalInfo.topWeakness
          ? `终面后一直没消息（横向对比中「${evalInfo.topWeakness.label}」略逊一筹），几周后官网悄然变为「流程已结束」。`
          : "终面后一直没消息，几周后官网状态悄然变成「流程已结束」。",
      };
      reveals.push(item);
      scoredReveals.push({ item, ocRate, perkBonus: evalInfo.perkBonus, finalScoreDelta: effectiveDelta });
    }
  }

  // 温和保底：若通过了 ≥3 家终面却全军覆没，保底从 OC 胜率最高的一家捞回 1 份补录 Offer
  if (offeredIds.length === 0 && scoredReveals.length >= 3) {
    const best = [...scoredReveals].sort((a, b) => b.ocRate - a.ocRate)[0];
    best.item.outcome = "offered";
    best.item.reason = "原本以为石沉大海，临近毕业突然接到 HR 压哨补录 OC 电话！";
    offeredIds.push(best.item.companyId);
  }

  // 两阶段动态定薪 + 多 Offer 竞品 Argue 结算
  const offerCandidates = scoredReveals
    .filter((entry) => entry.item.outcome === "offered")
    .map((entry) => {
      const comp = companiesMap.get(entry.item.companyId)!;
      return {
        company: comp,
        finalScoreDelta: entry.finalScoreDelta,
        perkBonus: entry.perkBonus,
      };
    });

  if (offerCandidates.length > 0) {
    const syntheticInternships: AutumnInternshipContext[] =
      options?.internships ??
      Array.from({ length: internshipCount }, (_, idx) => ({
        id: `intern_${idx}`,
        companyName: "相关行业实习",
      }));
    const salaryMap = computeDynamicOfferPackages(
      offerCandidates,
      stats,
      options?.education ?? null,
      syntheticInternships,
      rng
    );
    for (const reveal of reveals) {
      const dyn = salaryMap[reveal.companyId];
      if (dyn) {
        reveal.salary = dyn.salary;
        reveal.extraPackage = dyn.extraPackage;
        reveal.annualTotalWan = dyn.annualTotalWan;
        reveal.salaryTier = dyn.tier;
        reveal.salaryTags = dyn.tags;
      }
    }
  }

  return { offeredIds, reveals };
}

export function countInterviewsOnDay(state: AutumnRecruitState, day: number): number {
  let count = 0;
  for (const s of [0, 1, 2] as TimeSlotIndex[]) {
    if (state.schedule[slotKey(day, s)]?.type === "interview") count += 1;
  }
  return count;
}

export function getSlotDisplayTitle(slot: TimeSlotIndex): string {
  return `${SLOT_LABELS[slot].short} ${SLOT_LABELS[slot].range}`;
}
