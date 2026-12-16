import type { PerkStats } from "../perks/perkRegistry.ts";

export type TimeSlotIndex = 0 | 1 | 2; // 0: 上午, 1: 下午, 2: 晚上

export const SLOT_LABELS: Record<TimeSlotIndex, { short: string; range: string }> = {
  0: { short: "上午", range: "09:30 - 12:00" },
  1: { short: "下午", range: "14:00 - 17:30" },
  2: { short: "晚上", range: "19:30 - 22:00" },
};

export const WEEK_LABELS = [
  { week: 0, title: "第1周", subtitle: "提前批冲刺" },
  { week: 1, title: "第2周", subtitle: "金九高峰" },
  { week: 2, title: "第3周", subtitle: "白热化混战" },
  { week: 3, title: "第4周", subtitle: "十月收官" },
] as const;

export const WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五"] as const;

export const TOTAL_AUTUMN_DAYS = 20; // 4 周 × 5 个工作日

export interface AutumnCompanyInfo {
  id: string;
  name: string;
  category: string;
  thresholds: Record<string, number>;
  description: string;
  salary: string;
  perks: string;
  level: string;
  logo?: string;
}

export type ApplicationStatus =
  | "screening"          // 简历筛选中（等待响应）
  | "resume_rejected"    // 简历挂
  | "invite_pending"     // HR 已发约面，等待玩家选时间
  | "scheduled"          // 已排入日程表，等待面试
  | "waiting_result"     // 面试完毕，等待结果反馈
  | "pooled"             // 终面后进入 HR 排序池
  | "offered"            // 已发正式 Offer（带逼签倒计时）
  | "offer_accepted"     // 玩家已确认接下（最终进入 Offer 抉择池）
  | "offer_declined"     // 玩家主动拒掉
  | "offer_expired"      // 超期未确认自动作废
  | "interview_rejected" // 面试挂 / 排序挂
  | "withdrawn";         // 过期未约面 / 爽约放弃

export interface ProposedSlot {
  day: number; // 0..19
  slot: TimeSlotIndex;
}

export interface AutumnApplication {
  companyId: string;
  appliedDay: number;
  usedReferral: boolean;
  status: ApplicationStatus;
  currentRound: number;      // 1 = 一面, 2 = 二面, 3 = 终面
  totalRounds: number;       // 1..3
  nextEventDay: number;      // 筛简历/等反馈/泡池子结果揭晓的日期
  proposedSlots: ProposedSlot[]; // HR 给出的可选时间段
  inviteExpireDay: number | null;
  scheduledDay: number | null;
  scheduledSlot: TimeSlotIndex | null;
  prepBonus: number;         // 针对性备面叠加的等效能力分加成
  finalScoreDelta?: number;  // 终面净差表现分（带入横向泡池开奖）
  offerDeadlineDay: number | null;
  lastFeedback: string;
}

export type ScheduleItemType =
  | "interview"
  | "prep"
  | "thesis"
  | "rest"
  | "referral"
  | "mentor_meeting";

export interface ScheduleSlotItem {
  id: string;
  day: number;
  slot: TimeSlotIndex;
  type: ScheduleItemType;
  companyId?: string;        // interview 或 针对性 prep 绑定的公司
  round?: number;            // interview 轮次
  label: string;
  sublabel?: string;
  locked?: boolean;          // 如导师固定组会（可强行请假覆盖）
  resolved?: boolean;
  outcomeText?: string;
  outcomeTone?: "success" | "fail" | "neutral" | "warn";
}

export interface FinalInterviewOption {
  id: string;
  text: string;
  bonus: number;
  perkId?: string;
  perkName?: string;
  feedback: string;
}

export interface FinalInterviewPrompt {
  companyId: string;
  companyName: string;
  category: string;
  day: number;
  slot: TimeSlotIndex;
  question: string;
  options: FinalInterviewOption[];
}

export interface AutumnLogEntry {
  id: string;
  day: number;
  tone: "offer" | "invite" | "pass" | "reject" | "warn" | "info";
  title: string;
  detail: string;
}

export type AutumnPoolOutcome = "offered" | "no_hc" | "ghosted";

export type OfferSalaryTier = "normal" | "sp" | "ssp";

export interface AutumnEducationContext {
  undergradTier: number; // 1=双非, 2=211, 3=985/老八校, 4=TOP2
  masterTier: number;
  isOverseas: boolean;
}

export interface AutumnInternshipContext {
  id: string;
  companyId?: string;
  companyName: string;
}

export interface AutumnPoolRevealItem {
  companyId: string;
  companyName: string;
  category: string;
  salary: string;            // 兼容 parseAnnualSalary 的动态月薪×月数字符串，如 "31k·15（月）"
  extraPackage?: string;     // 签字费/股票包附加说明，如 "+ 3w 签字费"
  annualTotalWan?: number;   // 折合总年包（万元，保留1位小数）
  salaryTier?: OfferSalaryTier; // "normal"(白菜) | "sp" | "ssp"
  salaryTags?: string[];     // 定薪归因标签，如 ["985/老八校", "大厂实习背书", "竞品Argue +3k"]
  outcome: AutumnPoolOutcome;
  reason: string;
}

export interface AutumnStatsSnapshot extends PerkStats {
  thesisScore: number;
}

export interface AutumnRecruitState {
  currentDay: number;        // 0..19, 20 表示四周全部结束
  dailyAppliedCount: number; // 今日已投递数量（软上限 8 家/天）
  referralTokens: number;    // 精投/内推券
  globalPrepBuff: number;    // 通用面经加成（下一场面试生效后衰减）
  mentorMeetingSkipped: number;
  applications: Record<string, AutumnApplication>;
  schedule: Record<string, ScheduleSlotItem>; // key = `${day}-${slot}`
  logs: AutumnLogEntry[];
  pendingFinalInterview: FinalInterviewPrompt | null;
  finalInterviewAnswers?: Record<string, { bonus: number; feedback: string }>;
  completed: boolean;
}

export function slotKey(day: number, slot: TimeSlotIndex): string {
  return `${day}-${slot}`;
}

export function formatDayLabel(day: number): string {
  const w = Math.floor(day / 5) + 1;
  const d = WEEKDAY_LABELS[day % 5] ?? "周一";
  return `第${w}周 ${d}`;
}

export function formatSlotShort(day: number, slot: TimeSlotIndex): string {
  return `${formatDayLabel(day)} ${SLOT_LABELS[slot].short}`;
}
