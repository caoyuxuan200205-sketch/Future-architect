import React, { useMemo, useRef, useState } from "react";
import { safeStorage } from "../../lib/safeStorage";
import { tracker } from "../services/tracker";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BookOpen,
  BriefcaseBusiness,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Clock,
  Coffee,
  FileText,
  Flame,
  Inbox,
  Layers,
  Lock,
  Plus,
  Send,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  advanceAutumnDay,
  applyToCompany,
  assignDailyActivity,
  clearScheduleSlot,
  countInterviewsOnDay,
  DAILY_APPLY_LIMIT,
  evaluateCompanyMatch,
  getCompanyRecruitProfile,
  getFinalEarnedOfferIds,
  getRoundLabel,
  resolveFinalInterviewAndAdvance,
  respondToOffer,
  scheduleInterviewSlot,
  type AdvanceDayResult,
} from "../autumn/autumnEngine";
import {
  formatDayLabel,
  formatSlotShort,
  SLOT_LABELS,
  slotKey,
  TOTAL_AUTUMN_DAYS,
  WEEK_LABELS,
  WEEKDAY_LABELS,
  type AutumnCompanyInfo,
  type AutumnRecruitState,
  type AutumnStatsSnapshot,
  type ScheduleItemType,
  type TimeSlotIndex,
} from "../autumn/autumnTypes";

interface AutumnRecruitStageProps {
  state: AutumnRecruitState;
  stats: AutumnStatsSnapshot;
  companies: AutumnCompanyInfo[];
  offerBuffs: Record<string, number>;
  internshipCount: number;
  isSandbox?: boolean;
  onUpdate: (nextState: AutumnRecruitState, nextStats: AutumnStatsSnapshot) => void;
  onFinishAutumn: (earnedOfferIds: string[], finalStats: AutumnStatsSnapshot) => void;
  onReturnHome?: () => void;
}

type RightTab = "workspace" | "pipeline";
type MobileView = "schedule" | "workspace" | "pipeline";
type Tone = "gray" | "blue" | "green" | "orange" | "red" | "purple";

const CATEGORIES = [
  "全部",
  "互联网大厂",
  "游戏公司",
  "外企科技",
  "咨询公司",
  "车企",
  "投行",
  "中厂",
  "小厂",
  "传统路径",
] as const;

/**
 * 深蓝分层设计（不死黑，靠明度区分层级）
 *   L0 页面底     #0a1124
 *   L1 侧栏/顶栏  #0f1a36
 *   L2 主卡片     #14223f
 *   L3 卡片内元素 #1b2d52
 *   L4 悬停/选中  #243a66
 *   边框          #2a3f6b
 *   文字：主 #e8eefc / 次 #9fb0d3 / 弱 #6f82aa
 *   强调：金 #c9a84c（主操作）、亮蓝 #4f8cff（交互/选中）
 */
const CHIP: Record<Tone, string> = {
  gray: "bg-[#2a3f6b]/70 text-[#b6c4e4]",
  blue: "bg-[#4f8cff]/20 text-[#9fc1ff]",
  green: "bg-emerald-400/15 text-emerald-300",
  orange: "bg-amber-400/15 text-amber-200",
  red: "bg-rose-400/18 text-rose-300",
  purple: "bg-violet-400/20 text-violet-200",
};

function Chip({ children, tone = "gray" }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium leading-none ${CHIP[tone]}`}
    >
      {children}
    </span>
  );
}

const AUTUMN_GUIDE_STORAGE_KEY = "arch_autumn_guide_seen_v1";

const AUTUMN_GUIDE_STEPS: Array<{
  eyebrow: string;
  title: string;
  description: string;
  items?: Array<{ label: string; copy: string }>;
}> = [
  {
    eyebrow: "第一步 · 网申海投",
    title: "先在右侧网申大厅投递简历",
    description:
      "研三秋招持续 4 周（20 个工作日），每天最多投递 8 家公司。投递后 HR 不会立刻回复，通常隔 1~3 天才发筛选结果或约面邀请。",
    items: [
      { label: "普通海投", copy: "无额外消耗，广撒网攒面试机会，靠实力与运气过筛。" },
      { label: "内推精投", copy: "消耗 1 张内推券，显著提升简历初筛通过率。" },
    ],
  },
  {
    eyebrow: "第二步 · 日程排期",
    title: "在 4 周日程表里排面试与日常",
    description:
      "收到 HR 约面后，可从 2~3 个可选时段里一键排入日历；点击任意空闲格还能安排备面、赶论文、回血或找同门补内推券。",
    items: [
      { label: "针对性备面", copy: "在面试前绑定具体公司备面，大幅提高该场面试表现。" },
      { label: "三面脑雾", copy: "同一天排满 3 场面试会触发疲劳惩罚，注意劳逸结合。" },
      { label: "导师组会", copy: "每周三下午为固定红线，面试撞车时可权衡请假或翘会。" },
      { label: "取消/替换", copy: "已约面试可点右上角 × 取消，或在约面冲突时一键替换。" },
    ],
  },
  {
    eyebrow: "第三步 · 状态底线",
    title: "随时留意左侧心态与学业状态",
    description:
      "连吃感谢信和高压面试会狂掉心理抗压；抗压过低或自我怀疑爆表时，后续面试发挥也会波动。记得穿插安排「喘息回血」和「赶论文」。",
  },
  {
    eyebrow: "第四步 · 推进与开奖",
    title: "点「推进今天」结算当日 3 时段",
    description:
      "安排好今天的上午/下午/晚上后，点击右上角推进。一面、二面自动结算战报，终面会弹出关键问答抉择。",
    items: [
      { label: "漫长横向", copy: "终面通过不立刻发 Offer，全部进入横向排序池，中途可能无 HC 或没消息。" },
      { label: "毕业开奖", copy: "四周结束后进入拆封开奖仪式，届时才揭晓正式 OC 与动态薪资包（白菜/SP/SSP）。" },
    ],
  },
];

function SectionTitle({
  icon,
  children,
  right,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#e8eefc]">
        <span className="text-[#c9a84c]">{icon}</span>
        {children}
      </p>
      {right}
    </div>
  );
}

export function AutumnRecruitStage({
  state,
  stats,
  companies,
  offerBuffs,
  internshipCount,
  isSandbox = false,
  onUpdate,
  onFinishAutumn,
  onReturnHome,
}: AutumnRecruitStageProps) {
  const currentWeek = Math.min(3, Math.floor(state.currentDay / 5));
  const [viewWeek, setViewWeek] = useState<number>(currentWeek);
  const [rightTab, setRightTab] = useState<RightTab>("workspace");
  const [mobileView, setMobileView] = useState<MobileView>("schedule");
  const [categoryFilter, setCategoryFilter] = useState<string>("全部");

  const [schedulingCompanyId, setSchedulingCompanyId] = useState<string | null>(null);
  const [pickingSlot, setPickingSlot] = useState<{ day: number; slot: TimeSlotIndex } | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "warn" | "success" } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    tone?: "warn" | "primary";
    onConfirm: () => void;
  } | null>(null);
  const [showGuide, setShowGuide] = useState<boolean>(() => {
    try {
      return safeStorage.getItem(AUTUMN_GUIDE_STORAGE_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const [guideStep, setGuideStep] = useState<number>(0);
  const guideReopenedRef = useRef<boolean>(false);

  const finishGuide = (completed: boolean) => {
    setShowGuide(false);
    tracker.track(
      "autumn_guide_close",
      {
        is_sandbox: isSandbox,
        completed,
        last_step: guideStep,
        reopened: guideReopenedRef.current,
      },
      { phase: "autumn_recruit" }
    );
    guideReopenedRef.current = false;
    try {
      safeStorage.setItem(AUTUMN_GUIDE_STORAGE_KEY, "1");
    } catch {
      // ignore storage errors
    }
  };

  const companiesMap = useMemo(
    () => new Map(companies.map((c) => [c.id, c])),
    [companies]
  );

  const showToast = (text: string, tone: "info" | "warn" | "success" = "info") => {
    setToast({ text, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  };

  const appList = useMemo(() => Object.values(state.applications), [state.applications]);
  const pendingOffers = useMemo(() => appList.filter((a) => a.status === "offered"), [appList]);
  const acceptedOffers = useMemo(() => appList.filter((a) => a.status === "offer_accepted"), [appList]);
  const pendingInvites = useMemo(() => appList.filter((a) => a.status === "invite_pending"), [appList]);
  const scheduledApps = useMemo(() => appList.filter((a) => a.status === "scheduled"), [appList]);
  const pooledApps = useMemo(() => appList.filter((a) => a.status === "pooled"), [appList]);
  const activeCount = useMemo(
    () =>
      appList.filter((a) =>
        ["screening", "invite_pending", "scheduled", "waiting_result", "pooled"].includes(a.status)
      ).length,
    [appList]
  );
  const totalOfferCount = pendingOffers.length + acceptedOffers.length;
  const urgentTodoCount = pendingOffers.length + pendingInvites.length;
  const finalistCount = pooledApps.length + totalOfferCount;

  const schedulingApp = schedulingCompanyId ? state.applications[schedulingCompanyId] : null;
  const proposedSlotSet = useMemo(() => {
    if (!schedulingApp || schedulingApp.status !== "invite_pending") return new Set<string>();
    return new Set(schedulingApp.proposedSlots.map((p) => slotKey(p.day, p.slot)));
  }, [schedulingApp]);

  const filteredCompanies = useMemo(() => {
    return companies
      .filter((c) => categoryFilter === "全部" || c.category === categoryFilter)
      .map((c) => ({
        company: c,
        profile: getCompanyRecruitProfile(c),
        app: state.applications[c.id],
      }))
      .sort((a, b) => {
        const aApplied = a.app ? 1 : 0;
        const bApplied = b.app ? 1 : 0;
        return aApplied - bApplied;
      });
  }, [companies, categoryFilter, state.applications]);

  /* ───────────── 操作处理器 ───────────── */
  const handleApply = (company: AutumnCompanyInfo, useReferral: boolean) => {
    const res = applyToCompany(state, company, useReferral);
    if (res.error) {
      showToast(res.error, "warn");
      return;
    }
    onUpdate(res.nextState, stats);
    showToast(`已${useReferral ? "内推精投" : "网申"} ${company.name}，等待 HR 筛选`, "success");
  };

  const handleStartScheduling = (companyId: string) => {
    const app = state.applications[companyId];
    if (!app || app.status !== "invite_pending") return;
    setSchedulingCompanyId(companyId);
    setPickingSlot(null);
    if (app.proposedSlots.length > 0) {
      setViewWeek(Math.min(3, Math.floor(app.proposedSlots[0].day / 5)));
    }
    setMobileView("schedule");
  };

  const handleConfirmSchedule = (
    companyId: string,
    day: number,
    slot: TimeSlotIndex,
    allowReplace = false
  ) => {
    const company = companiesMap.get(companyId);
    if (!company) return;

    const existing = state.schedule[slotKey(day, slot)];
    if (existing && existing.type === "interview" && !allowReplace) {
      setConfirmDialog({
        title: "时间冲突 · 替换已约面试",
        message: `「${formatSlotShort(day, slot)}」已安排【${existing.label}】。确认取消原面试（放弃该公司流程），并将该时段让给【${company.name}】吗？`,
        confirmLabel: `确认替换为 ${company.name}`,
        tone: "warn",
        onConfirm: () => {
          setConfirmDialog(null);
          handleConfirmSchedule(companyId, day, slot, true);
        },
      });
      return;
    }

    const res = scheduleInterviewSlot(state, company, day, slot, stats, allowReplace);
    if (res.error) {
      showToast(res.error, "warn");
      return;
    }
    onUpdate(res.nextState, res.nextStats);
    setSchedulingCompanyId(null);
    if (res.warning) {
      showToast(res.warning, "warn");
    } else {
      showToast(
        allowReplace
          ? `已取消原面试，并预约 ${company.name} · ${formatSlotShort(day, slot)}`
          : `已预约 ${company.name} · ${formatSlotShort(day, slot)}`,
        "success"
      );
    }
  };

  const handleAssignActivity = (
    type: Exclude<ScheduleItemType, "interview" | "mentor_meeting">,
    targetCompany?: AutumnCompanyInfo
  ) => {
    if (!pickingSlot) return;
    const res = assignDailyActivity(state, pickingSlot.day, pickingSlot.slot, type, targetCompany);
    if (res.error) {
      showToast(res.error, "warn");
      return;
    }
    onUpdate(res.nextState, stats);
    setPickingSlot(null);
  };

  const handleClearSlot = (day: number, slot: TimeSlotIndex) => {
    const item = state.schedule[slotKey(day, slot)];
    if (!item || item.locked) return;
    if (item.type === "interview") {
      setConfirmDialog({
        title: "取消已预约面试",
        message: `确定取消【${item.label}】吗？取消后将腾出该时间段，但会退出该公司本轮秋招流程。`,
        confirmLabel: "确认取消面试",
        tone: "warn",
        onConfirm: () => {
          setConfirmDialog(null);
          onUpdate(clearScheduleSlot(state, day, slot), stats);
          showToast(`已取消 ${item.label}，时段已释放`, "info");
        },
      });
      return;
    }
    onUpdate(clearScheduleSlot(state, day, slot), stats);
  };

  const emitFinishAutumn = (ids: string[], finalStats: AutumnStatsSnapshot, earlyFinish: boolean) => {
    const apps = Object.values(state.applications);
    const appliedByCategory: Record<string, number> = {};
    for (const app of apps) {
      const cat = companiesMap.get(app.companyId)?.category ?? "其他";
      appliedByCategory[cat] = (appliedByCategory[cat] ?? 0) + 1;
    }
    const slots = Object.values(state.schedule).filter((s) => s.resolved);
    tracker.track(
      "autumn_complete",
      {
        is_sandbox: isSandbox,
        early_finish: earlyFinish,
        finished_day: state.currentDay,
        total_applied: apps.length,
        applied_by_category: appliedByCategory,
        pooled_count: ids.length,
        withdrawn_count: apps.filter((a) => a.status === "withdrawn").length,
        prep_slots: slots.filter((s) => s.type === "prep").length,
        rest_slots: slots.filter((s) => s.type === "rest").length,
        thesis_slots: slots.filter((s) => s.type === "thesis").length,
        referral_slots: slots.filter((s) => s.type === "referral").length,
        end_stress: finalStats.stress,
        end_thesis: finalStats.thesisScore,
      },
      { phase: "autumn_recruit", statsSnapshot: finalStats as unknown as Record<string, unknown> }
    );
    onFinishAutumn(ids, finalStats);
  };

  const trackDayResolution = (res: AdvanceDayResult) => {
    if (res.interviewOutcomes.length > 0) {
      for (const item of res.interviewOutcomes) {
        tracker.track(
          "autumn_interview_result",
          {
            is_sandbox: isSandbox,
            day_index: item.day,
            week: Math.floor(item.day / 5) + 1,
            company_id: item.companyId,
            company_name: item.companyName,
            category: item.category,
            round: item.round,
            total_rounds: item.totalRounds,
            is_final: item.isFinal,
            passed: item.passed,
            expected_rate: item.expectedRate,
            prep_bonus: item.prepBonus,
            fatigue_triggered: item.fatigueTriggered,
          },
          { phase: "autumn_recruit" }
        );
      }
    }
    if (!res.pausedForFinal && res.nextState.currentDay > 0 && res.nextState.currentDay % 5 === 0) {
      const apps = Object.values(res.nextState.applications);
      tracker.track(
        "autumn_week_complete",
        {
          is_sandbox: isSandbox,
          week: Math.floor(res.nextState.currentDay / 5),
          applied_so_far: apps.length,
          pooled_count: apps.filter((a) => a.status === "pooled").length,
          rejected_count: apps.filter(
            (a) => a.status === "resume_rejected" || a.status === "interview_rejected"
          ).length,
          stress: res.nextStats.stress,
          thesis_score: res.nextStats.thesisScore,
        },
        { phase: "autumn_recruit" }
      );
    }
  };

  const handleAdvanceDay = () => {
    if (state.completed) {
      emitFinishAutumn(getFinalEarnedOfferIds(state), stats, false);
      return;
    }
    setSchedulingCompanyId(null);
    setPickingSlot(null);
    const res = advanceAutumnDay(state, companies, stats, offerBuffs, internshipCount);
    trackDayResolution(res);
    onUpdate(res.nextState, res.nextStats);
    if (!res.pausedForFinal && !res.nextState.completed) {
      setViewWeek(Math.min(3, Math.floor(res.nextState.currentDay / 5)));
    }
  };

  const handleFinalAnswer = (optionId: string) => {
    const answeredCompanyId = state.pendingFinalInterview?.companyId;
    const answeredCompanyName = state.pendingFinalInterview?.companyName ?? "";
    const res = resolveFinalInterviewAndAdvance(
      state,
      optionId,
      companies,
      stats,
      offerBuffs,
      internshipCount
    );
    trackDayResolution(res);
    onUpdate(res.nextState, res.nextStats);

    if (res.pausedForFinal && res.nextState.pendingFinalInterview) {
      showToast(
        `已完成 ${answeredCompanyName} 终面应答，进入今日下一场：${res.nextState.pendingFinalInterview.companyName} · 终面`,
        "info"
      );
      return;
    }

    if (!res.nextState.completed) {
      setViewWeek(Math.min(3, Math.floor(res.nextState.currentDay / 5)));
    }

    if (answeredCompanyId) {
      const finalApp = res.nextState.applications[answeredCompanyId];
      if (finalApp?.status === "pooled") {
        showToast(
          `${answeredCompanyName} 终面通过！已进入横向排序池，最终是否 OC 将在毕业前揭晓`,
          "success"
        );
        setRightTab("workspace");
      } else if (finalApp?.status === "interview_rejected") {
        showToast(`${answeredCompanyName} 终面遗憾止步，已记录至战报`, "warn");
        setRightTab("workspace");
      }
    }
  };

  const handleRespondOffer = (companyId: string, accept: boolean) => {
    const company = companiesMap.get(companyId);
    if (!company) return;
    onUpdate(respondToOffer(state, company, accept), stats);
    showToast(
      accept ? `已锁定 ${company.name} Offer！` : `已婉拒 ${company.name} Offer`,
      accept ? "success" : "info"
    );
  };

  const handleEarlyFinish = () => {
    const ids = getFinalEarnedOfferIds(state);
    const msg =
      ids.length > 0
        ? `你目前已有 ${ids.length} 家公司通过终面（正在横向排序池中），确定提前结束秋招日程、等待毕业前最终开奖吗？`
        : "你目前还没有任何公司通过终面，确定提前结束秋招吗？";
    setConfirmDialog({
      title: "提前结束秋招日程",
      message: msg,
      confirmLabel: "确认提前收官",
      tone: "primary",
      onConfirm: () => {
        setConfirmDialog(null);
        emitFinishAutumn(ids, stats, true);
      },
    });
  };

  const weekInterviewCounts = useMemo(() => {
    return [0, 1, 2, 3].map((w) => {
      let c = 0;
      for (let d = w * 5; d < w * 5 + 5; d++) {
        c += countInterviewsOnDay(state, d);
      }
      return c;
    });
  }, [state]);

  /* ═════════════ 日程格子 ═════════════ */
  const renderSlotCell = (day: number, slot: TimeSlotIndex) => {
    const key = slotKey(day, slot);
    const item = state.schedule[key];
    const isPast = day < state.currentDay;
    const isProposed = proposedSlotSet.has(key);
    const isPicking = pickingSlot?.day === day && pickingSlot?.slot === slot;

    if (schedulingCompanyId && isProposed) {
      const isConflictMentor = item?.type === "mentor_meeting";
      const isConflictInterview = item?.type === "interview";
      return (
        <button
          key={key}
          type="button"
          onClick={() => handleConfirmSchedule(schedulingCompanyId, day, slot)}
          className={`flex min-h-[84px] w-full flex-col justify-between rounded-lg border-2 border-dashed p-2.5 text-left transition ${
            isConflictMentor
              ? "border-rose-400 bg-rose-500/15 hover:bg-rose-500/25"
              : isConflictInterview
              ? "border-amber-400 bg-amber-500/15 hover:bg-amber-500/25"
              : "border-[#c9a84c] bg-[#c9a84c]/14 shadow-[0_0_18px_rgba(201,168,76,0.22)] hover:bg-[#c9a84c]/24"
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                isConflictInterview ? "bg-amber-400 text-[#0a1124]" : "bg-[#c9a84c] text-[#0a1124]"
              }`}
            >
              {isConflictInterview ? "替换原面试" : "HR 可选"}
            </span>
            {isConflictMentor && <span className="text-[10px] font-semibold text-rose-200">撞组会</span>}
            {isConflictInterview && <span className="text-[10px] font-semibold text-amber-200">冲突</span>}
          </div>
          <p className="mt-1 line-clamp-1 text-[12px] font-semibold text-white">
            {isConflictMentor
              ? "请假 / 翘会排入"
              : isConflictInterview
              ? `替换 ${item?.label}`
              : "点击确认预约"}
          </p>
        </button>
      );
    }

    if (item) {
      const isFinalIv =
        item.type === "interview" &&
        item.companyId &&
        state.applications[item.companyId] &&
        (item.round ?? 1) >= state.applications[item.companyId].totalRounds;

      let palette = "border-l-[#6f82aa] bg-[#1b2d52]";
      let badgeText = "";
      let badgeTone: Tone = "gray";

      if (item.type === "interview") {
        palette = isFinalIv
          ? "border-l-violet-400 bg-[#33286b]/70"
          : "border-l-[#4f8cff] bg-[#1d3a78]/70";
        badgeText = isFinalIv ? "终面" : "面试";
        badgeTone = isFinalIv ? "purple" : "blue";
      } else if (item.type === "mentor_meeting") {
        palette = "border-l-rose-400 bg-[#5a2240]/60";
        badgeText = "导师组会";
        badgeTone = "red";
      } else if (item.type === "prep") {
        palette = "border-l-amber-300 bg-[#4d3d16]/60";
        badgeText = "备面";
        badgeTone = "orange";
      } else if (item.type === "rest") {
        palette = "border-l-emerald-400 bg-[#124a43]/60";
        badgeText = "回血";
        badgeTone = "green";
      } else if (item.type === "thesis") {
        palette = "border-l-sky-400 bg-[#0f4666]/60";
        badgeText = "论文";
        badgeTone = "blue";
      } else if (item.type === "referral") {
        palette = "border-l-orange-400 bg-[#5c3517]/60";
        badgeText = "人脉";
        badgeTone = "orange";
      }

      const outcomeColor =
        item.outcomeTone === "success"
          ? "text-emerald-300"
          : item.outcomeTone === "fail"
          ? "text-rose-300"
          : item.outcomeTone === "warn"
          ? "text-amber-300"
          : "text-[#b6c4e4]";

      return (
        <div
          key={key}
          className={`relative flex min-h-[84px] flex-col justify-between rounded-lg border border-[#2a3f6b] border-l-4 p-2.5 ${palette} ${
            isPast ? "opacity-60" : ""
          }`}
        >
          <div className="flex items-start justify-between gap-1">
            <Chip tone={badgeTone}>{badgeText}</Chip>
            {!isPast && !item.locked && (
              <button
                type="button"
                title="移除该安排"
                onClick={() => handleClearSlot(day, slot)}
                className="rounded p-0.5 text-[#9fb0d3] hover:bg-white/10 hover:text-white"
              >
                <X size={12} />
              </button>
            )}
            {item.locked && <Lock size={11} className="text-rose-300/80" />}
          </div>

          <div className="mt-1">
            <p className="line-clamp-1 text-[12px] font-semibold leading-snug text-[#e8eefc]">{item.label}</p>
            {item.resolved && item.outcomeText ? (
              <p className={`mt-0.5 line-clamp-1 text-[11px] ${outcomeColor}`}>{item.outcomeText}</p>
            ) : (
              item.sublabel && (
                <p className="mt-0.5 line-clamp-1 text-[11px] text-[#9fb0d3]/80">{item.sublabel}</p>
              )
            )}
          </div>
        </div>
      );
    }

    if (isPast) {
      return (
        <div
          key={key}
          className="flex min-h-[84px] items-center justify-center rounded-lg border border-[#1f3059] bg-[#0f1a36] text-[11px] text-[#3f527e]"
        >
          已过
        </div>
      );
    }

    return (
      <button
        key={key}
        type="button"
        disabled={state.completed}
        onClick={() => {
          setSchedulingCompanyId(null);
          setPickingSlot(isPicking ? null : { day, slot });
        }}
        className={`group flex min-h-[84px] w-full flex-col items-center justify-center rounded-lg border border-dashed transition ${
          isPicking
            ? "border-[#c9a84c] bg-[#c9a84c]/14 text-[#f0d588]"
            : "border-[#34497c] bg-[#172646] text-[#6f82aa] hover:border-[#4f8cff] hover:bg-[#1d3260] hover:text-[#bcd1ff]"
        }`}
      >
        <Plus size={14} className="mb-0.5" />
        <span className="text-[11px]">安排日程</span>
      </button>
    );
  };

  /* ═════════════ 日程表面板 ═════════════ */
  const renderSchedulePanel = () => {
    const weekDays = [0, 1, 2, 3, 4].map((offset) => viewWeek * 5 + offset);

    const activityOptions: Array<{
      type: Exclude<ScheduleItemType, "interview" | "mentor_meeting">;
      title: string;
      desc: string;
      icon: React.ReactNode;
      tint: string;
    }> = [
      {
        type: "prep",
        title: "通用刷面经 & 改作品集",
        desc: "下场表现分 +5 · 逻辑 +1",
        icon: <BookOpen size={16} />,
        tint: "bg-amber-400/15 text-amber-200",
      },
      {
        type: "rest",
        title: "喘息回血 / 同门倾诉",
        desc: "抗压 +11 · 自我怀疑 -6",
        icon: <Coffee size={16} />,
        tint: "bg-emerald-400/15 text-emerald-300",
      },
      {
        type: "thesis",
        title: "赶论文 / 补交图纸",
        desc: "论文估分 +4 · 导师认可 +2",
        icon: <FileText size={16} />,
        tint: "bg-sky-400/15 text-sky-300",
      },
      {
        type: "referral",
        title: "找同门内推 & 催进度",
        desc: "内推券 +2 · 加快泡池开奖",
        icon: <Users size={16} />,
        tint: "bg-orange-400/15 text-orange-300",
      },
    ];

    return (
      <section className="rounded-2xl border border-[#2a3f6b] bg-[#14223f] p-4 shadow-[0_8px_28px_rgba(4,9,24,0.35)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {WEEK_LABELS.map((w) => {
              const active = viewWeek === w.week;
              const isCurrent = currentWeek === w.week && !state.completed;
              const ivCount = weekInterviewCounts[w.week];
              return (
                <button
                  key={w.week}
                  type="button"
                  onClick={() => setViewWeek(w.week)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] transition ${
                    active
                      ? "border-[#c9a84c] bg-[#c9a84c]/16 font-semibold text-[#f5df9c]"
                      : "border-transparent text-[#9fb0d3] hover:bg-[#1b2d52] hover:text-white"
                  }`}
                >
                  <span>{w.title}</span>
                  <span className="hidden text-[11px] opacity-70 sm:inline">{w.subtitle}</span>
                  {isCurrent && <span className="h-1.5 w-1.5 rounded-full bg-[#c9a84c]" title="当前周" />}
                  {ivCount > 0 && (
                    <span className="rounded-full bg-[#4f8cff] px-1.5 text-[10px] font-medium text-white">
                      {ivCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#9fb0d3]">
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-[#4f8cff]" />面试</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-violet-400" />终面</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-amber-300" />备面</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-rose-400" />组会</span>
            <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm bg-emerald-400" />回血</span>
          </div>
        </div>

        {schedulingCompanyId && schedulingApp && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[#c9a84c]/55 bg-[#c9a84c]/12 px-3.5 py-2.5 text-[12px]">
            <div className="flex items-center gap-2 text-[#f6e3a8]">
              <Calendar size={15} className="shrink-0 text-[#c9a84c]" />
              <span>
                正在为 <b>{companiesMap.get(schedulingCompanyId)?.name}</b>（
                {getRoundLabel(schedulingApp.currentRound, schedulingApp.totalRounds)}）选时段：
                点击金色虚线的 <b>HR 可选</b> 格子即可预约
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSchedulingCompanyId(null)}
              className="shrink-0 rounded-md border border-[#2a3f6b] bg-[#1b2d52] px-2.5 py-1 text-[12px] text-[#c8d4ef] hover:bg-[#243a66]"
            >
              取消
            </button>
          </div>
        )}

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[620px]">
            <div className="mb-2 grid grid-cols-[64px_repeat(5,minmax(0,1fr))] gap-2">
              <div />
              {weekDays.map((day, idx) => {
                const isToday = day === state.currentDay && !state.completed;
                const ivToday = countInterviewsOnDay(state, day);
                return (
                  <div
                    key={day}
                    className={`rounded-lg px-2 py-1.5 text-center ${
                      isToday
                        ? "bg-[#c9a84c] text-[#0a1124]"
                        : day < state.currentDay
                        ? "bg-[#0f1a36] text-[#4d6190]"
                        : "bg-[#1b2d52] text-[#e8eefc]"
                    }`}
                  >
                    <p className="text-[13px] font-semibold">
                      {WEEKDAY_LABELS[idx]}
                      {isToday && <span className="ml-1 text-[10px] font-bold opacity-80">今天</span>}
                    </p>
                    {ivToday >= 3 ? (
                      <p className={`mt-0.5 flex items-center justify-center gap-0.5 text-[10px] font-semibold ${isToday ? "text-[#8a1c1c]" : "text-rose-300"}`}>
                        <AlertTriangle size={10} /> 三面脑雾
                      </p>
                    ) : (
                      <p className={`mt-0.5 text-[10px] ${isToday ? "text-[#0a1124]/70" : "text-[#6f82aa]"}`}>
                        Day {day + 1}
                        {ivToday > 0 ? ` · ${ivToday}面` : ""}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {([0, 1, 2] as TimeSlotIndex[]).map((slot) => (
              <div key={slot} className="mb-2 grid grid-cols-[64px_repeat(5,minmax(0,1fr))] gap-2 last:mb-0">
                <div className="flex flex-col items-center justify-center rounded-lg bg-[#1b2d52] px-1 py-2 text-center">
                  <span className="text-[13px] font-semibold text-[#e8eefc]">{SLOT_LABELS[slot].short}</span>
                  <span className="mt-0.5 text-[10px] text-[#6f82aa]">
                    {SLOT_LABELS[slot].range.split(" - ")[0]}
                  </span>
                </div>
                {weekDays.map((day) => renderSlotCell(day, slot))}
              </div>
            ))}
          </div>
        </div>

        {pickingSlot && (
          <div className="mt-3 rounded-xl border border-[#c9a84c]/45 bg-[#0f1a36] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-[13px] font-semibold text-[#f5df9c]">
                安排 {formatSlotShort(pickingSlot.day, pickingSlot.slot)}
              </p>
              <button
                type="button"
                onClick={() => setPickingSlot(null)}
                className="rounded p-1 text-[#9fb0d3] hover:bg-white/10 hover:text-white"
              >
                <X size={14} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {activityOptions.map((opt) => (
                <button
                  key={opt.type}
                  type="button"
                  onClick={() => handleAssignActivity(opt.type)}
                  className="flex items-start gap-2.5 rounded-lg border border-[#2a3f6b] bg-[#1b2d52] p-2.5 text-left transition hover:border-[#4f8cff] hover:bg-[#243a66]"
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${opt.tint}`}>
                    {opt.icon}
                  </span>
                  <div>
                    <p className="text-[12px] font-semibold text-[#e8eefc]">{opt.title}</p>
                    <p className="mt-0.5 text-[11px] text-[#9fb0d3]">{opt.desc}</p>
                  </div>
                </button>
              ))}
            </div>

            {scheduledApps.filter((a) => (a.scheduledDay ?? -1) >= pickingSlot.day).length > 0 && (
              <div className="mt-2.5 border-t border-[#2a3f6b] pt-2.5">
                <p className="mb-1.5 text-[11px] font-medium text-amber-200/90">
                  针对性备面（绑定具体面试，表现分直接 +11）：
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {scheduledApps
                    .filter((a) => (a.scheduledDay ?? -1) >= pickingSlot.day)
                    .map((a) => {
                      const comp = companiesMap.get(a.companyId);
                      if (!comp) return null;
                      return (
                        <button
                          key={a.companyId}
                          type="button"
                          onClick={() => handleAssignActivity("prep", comp)}
                          className="rounded-md border border-amber-300/40 bg-amber-300/15 px-2.5 py-1 text-[12px] font-medium text-amber-100 hover:bg-amber-300/25"
                        >
                          备面 · {comp.name}（{getRoundLabel(a.currentRound, a.totalRounds)}）
                        </button>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  };

  /* ═════════════ 右：待办动态 ═════════════ */
  const renderInboxTab = () => (
    <div className="flex flex-col gap-4">
      {pendingOffers.length > 0 && (
        <div>
          <SectionTitle icon={<Award size={14} />}>待决断 Offer（{pendingOffers.length}）</SectionTitle>
          <div className="space-y-2">
            {pendingOffers.map((app) => {
              const comp = companiesMap.get(app.companyId);
              if (!comp) return null;
              const daysLeft =
                app.offerDeadlineDay !== null ? Math.max(0, app.offerDeadlineDay - state.currentDay) : null;
              return (
                <div
                  key={app.companyId}
                  className="rounded-xl border border-[#c9a84c]/60 bg-gradient-to-br from-[#c9a84c]/20 to-[#1b2d52] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[14px] font-bold text-white">{comp.name}</p>
                      <p className="mt-0.5 text-[12px] text-[#f0d588]">{comp.salary} · {comp.category}</p>
                    </div>
                    {daysLeft !== null && (
                      <Chip tone="red">{daysLeft === 0 ? "今日截止" : `剩 ${daysLeft} 天逼签`}</Chip>
                    )}
                  </div>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleRespondOffer(comp.id, true)}
                      className="flex-1 rounded-lg bg-[#c9a84c] py-1.5 text-[12px] font-bold text-[#0a1124] transition hover:bg-[#dec678]"
                    >
                      锁定接下 Offer
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRespondOffer(comp.id, false)}
                      className="rounded-lg border border-[#34497c] px-3 py-1.5 text-[12px] text-[#c8d4ef] hover:bg-[#243a66]"
                    >
                      婉拒
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <SectionTitle icon={<Calendar size={14} />}>
          待约面邀请（{pendingInvites.length}）
        </SectionTitle>

        {pendingInvites.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#34497c] bg-[#14223f]/60 px-3.5 py-2.5 text-center text-[11px] text-[#9fb0d3]">
            {appList.length === 0
              ? "暂无约面邀请，直接在下方海投几家公司吧 ↓"
              : "暂无待约面邀请，推进日期后新约面会自动置顶在此"}
          </div>
        ) : (
          <div className="space-y-2">
            {pendingInvites.map((app) => {
              const comp = companiesMap.get(app.companyId);
              if (!comp) return null;
              const roundLabel = getRoundLabel(app.currentRound, app.totalRounds);
              const isSelected = schedulingCompanyId === comp.id;
              return (
                <div
                  key={comp.id}
                  className={`rounded-xl border p-3 transition ${
                    isSelected
                      ? "border-[#c9a84c] bg-[#c9a84c]/12"
                      : "border-[#2f4a85] bg-[#1b2d52]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13px] font-bold text-white">{comp.name}</span>
                        <Chip tone="blue">{roundLabel}</Chip>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#9fb0d3]">
                        {comp.category} · 截止{" "}
                        {app.inviteExpireDay !== null ? formatDayLabel(app.inviteExpireDay) : "尽快"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStartScheduling(comp.id)}
                      className="shrink-0 rounded-lg border border-[#c9a84c]/50 bg-[#c9a84c]/15 px-2 py-1 text-[12px] font-semibold text-[#f5df9c] hover:bg-[#c9a84c]/25"
                    >
                      在日历高亮
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {app.proposedSlots.map((p) => {
                      const occupied = state.schedule[slotKey(p.day, p.slot)];
                      const conflictIv = occupied?.type === "interview";
                      const conflictCompanyName =
                        conflictIv && occupied?.companyId
                          ? companiesMap.get(occupied.companyId)?.name ?? "原面试"
                          : "";
                      const hitMentor = occupied?.type === "mentor_meeting";
                      return (
                        <button
                          key={`${p.day}-${p.slot}`}
                          type="button"
                          onClick={() => handleConfirmSchedule(comp.id, p.day, p.slot)}
                          className={`rounded-lg border px-2 py-1 text-[12px] transition ${
                            conflictIv
                              ? "border-amber-400/55 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                              : hitMentor
                              ? "border-rose-400/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                              : "border-[#34497c] bg-[#243a66]/60 text-[#e8eefc] hover:border-[#c9a84c] hover:bg-[#c9a84c]/20"
                          }`}
                        >
                          {formatSlotShort(p.day, p.slot)}
                          {conflictIv ? `（替换${conflictCompanyName}）` : hitMentor ? "（撞组会）" : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );

  /* ═════════════ 动态战报（通用片段） ═════════════ */
  const renderLogsList = (limit: number, maxHeightClass = "max-h-[260px]") => (
    <div className={`${maxHeightClass} space-y-1.5 overflow-y-auto pr-1`}>
      {state.logs.slice(0, limit).map((log) => {
        const dot =
          log.tone === "offer"
            ? "bg-[#c9a84c]"
            : log.tone === "invite"
            ? "bg-sky-400"
            : log.tone === "pass"
            ? "bg-emerald-400"
            : log.tone === "reject"
            ? "bg-slate-500"
            : log.tone === "warn"
            ? "bg-rose-400"
            : "bg-violet-400";
        return (
          <div key={log.id} className="rounded-xl border border-[#2a3f6b] bg-[#1b2d52]/70 px-3 py-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />
                <span className="truncate text-[12px] font-semibold text-[#e8eefc]">{log.title}</span>
              </div>
              <span className="shrink-0 text-[10px] text-[#6f82aa]">
                {formatDayLabel(Math.min(TOTAL_AUTUMN_DAYS - 1, log.day))}
              </span>
            </div>
            <p className="mt-1 pl-4 text-[11px] leading-relaxed text-[#9fb0d3]">{log.detail}</p>
          </div>
        );
      })}
    </div>
  );

  /* ═════════════ 右：网申大厅 ═════════════ */
  const renderApplyTab = () => (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-[#2a3f6b] bg-[#1b2d52] p-3">
        <div className="flex items-center justify-between text-[12px] text-[#c8d4ef]">
          <span>
            今日投递额度{" "}
            <b className={state.dailyAppliedCount >= DAILY_APPLY_LIMIT ? "text-rose-300" : "text-[#f0d588]"}>
              {state.dailyAppliedCount} / {DAILY_APPLY_LIMIT}
            </b>
          </span>
          <span>
            内推精投券 <b className="text-violet-300">{state.referralTokens} 张</b>
          </span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full px-2.5 py-1 text-[12px] transition ${
                categoryFilter === cat
                  ? "bg-[#c9a84c] font-bold text-[#0a1124]"
                  : "bg-[#243a66] text-[#c8d4ef] hover:bg-[#2d4780]"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
        {filteredCompanies.map(({ company, profile, app }) => {
          const isDarkLogo = company.id === "daxuan_tech";
          return (
            <div
              key={company.id}
              className={`rounded-xl border p-3 transition ${
                app
                  ? "border-[#22345f] bg-[#14223f]/60 opacity-70"
                  : "border-[#2a3f6b] bg-[#1b2d52] hover:border-[#4f8cff]/60"
              }`}
            >
              <div className="flex items-start gap-3">
                {/* 公司 Logo */}
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 p-1 ${
                    isDarkLogo ? "bg-[#0a1124]" : "bg-white"
                  }`}
                >
                  {company.logo ? (
                    <img
                      src={company.logo}
                      alt={company.name}
                      className="h-full w-full object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <span className="text-[15px] font-bold text-[#14223f]">
                      {company.name.slice(0, 1)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-white">{company.name}</span>
                      <Chip>{company.category}</Chip>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#8aa0cc]">
                      约 {profile.totalRounds} 轮面试
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-[11px] text-[#9fb0d3]">
                    {company.description}
                  </p>
                </div>
              </div>

              {app ? (
                <p className="mt-2.5 text-[11px] text-[#9fb0d3]">状态：{app.lastFeedback}</p>
              ) : (
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={state.completed || state.dailyAppliedCount >= DAILY_APPLY_LIMIT}
                    onClick={() => handleApply(company, false)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-[#34497c] bg-[#243a66]/70 py-1.5 text-[12px] font-semibold text-[#e8eefc] transition hover:border-[#c9a84c]/70 hover:bg-[#c9a84c]/15 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send size={12} /> 普通海投
                  </button>
                  <button
                    type="button"
                    disabled={
                      state.completed ||
                      state.dailyAppliedCount >= DAILY_APPLY_LIMIT ||
                      state.referralTokens <= 0
                    }
                    onClick={() => handleApply(company, true)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-violet-400/50 bg-violet-500/20 py-1.5 text-[12px] font-semibold text-violet-100 transition hover:bg-violet-500/32 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Sparkles size={12} /> 内推精投
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  /* ═════════════ 右：求职漏斗 ═════════════ */
  const renderPipelineTab = () => {
    const endedStatuses = ["resume_rejected", "interview_rejected", "withdrawn", "offer_expired", "offer_declined"];
    const rejectedCount = appList.filter((a) => endedStatuses.includes(a.status)).length;

    const groups = [
      {
        title: "已获 Offer",
        items: appList.filter((a) => a.status === "offer_accepted" || a.status === "offered"),
        dot: "bg-[#c9a84c]",
      },
      { title: "终面横向排序中", items: pooledApps, dot: "bg-violet-400" },
      {
        title: "面试流程中",
        items: appList.filter((a) => ["invite_pending", "scheduled", "waiting_result"].includes(a.status)),
        dot: "bg-sky-400",
      },
      {
        title: "简历筛选中",
        items: appList.filter((a) => a.status === "screening"),
        dot: "bg-indigo-300",
      },
      {
        title: "已结束 / 感谢信",
        items: appList.filter((a) => endedStatuses.includes(a.status)),
        dot: "bg-slate-500",
      },
    ];

    const tiles = [
      { label: "总投递", value: appList.length, color: "text-white" },
      { label: "进行中", value: activeCount, color: "text-sky-300" },
      { label: "终面横向", value: finalistCount, color: "text-[#f5df9c]" },
      { label: "已淘汰", value: rejectedCount, color: "text-[#6f82aa]" },
    ];

    return (
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-4 gap-2">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-xl border border-[#2a3f6b] bg-[#1b2d52] p-2.5 text-center">
              <p className="text-[11px] text-[#9fb0d3]">{t.label}</p>
              <p className={`mt-0.5 text-[18px] font-bold ${t.color}`}>{t.value}</p>
            </div>
          ))}
        </div>

        <div className="max-h-[480px] space-y-3 overflow-y-auto pr-1">
          {appList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#34497c] bg-[#14223f]/60 py-8 text-center text-[12px] text-[#9fb0d3]">
              尚未开始投递，去「网申大厅」投出你的第一份简历吧
            </div>
          ) : (
            groups.map(
              (g) =>
                g.items.length > 0 && (
                  <div key={g.title}>
                    <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-[#e8eefc]">
                      <span className={`h-2 w-2 rounded-full ${g.dot}`} />
                      {g.title}
                      <span className="font-normal text-[#6f82aa]">{g.items.length}</span>
                    </p>
                    <div className="space-y-1.5">
                      {g.items.map((app) => {
                        const comp = companiesMap.get(app.companyId);
                        if (!comp) return null;
                        return (
                          <div key={app.companyId} className="rounded-xl border border-[#2a3f6b] bg-[#1b2d52]/70 px-3 py-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[12px] font-semibold text-[#e8eefc]">{comp.name}</span>
                              <span className="text-[11px] text-[#9fb0d3]">
                                {comp.category} · {getRoundLabel(app.currentRound, app.totalRounds)}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#9fb0d3]">{app.lastFeedback}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )
            )
          )}
        </div>
      </div>
    );
  };

  /* ═════════════ 侧栏 ═════════════ */
  const navItems: Array<{
    id: RightTab;
    label: string;
    icon: React.ReactNode;
    badge: number;
  }> = [
    { id: "workspace", label: "约面与网申", icon: <Inbox size={16} />, badge: urgentTodoCount },
    { id: "pipeline", label: "战报与漏斗", icon: <Layers size={16} />, badge: 0 },
  ];

  const progressPct = Math.min(100, Math.round((state.currentDay / TOTAL_AUTUMN_DAYS) * 100));

  const lifelines = [
    {
      label: "心理抗压",
      value: Math.round(stats.stress ?? 50),
      color: (stats.stress ?? 50) < 30 ? "#fb7185" : "#34d399",
    },
    {
      label: "论文估分",
      value: Math.round(stats.thesisScore ?? 60),
      color: (stats.thesisScore ?? 60) < 60 ? "#fbbf24" : "#4f8cff",
    },
    {
      label: "导师认可",
      value: Math.round(stats.mentorFavorability ?? 50),
      color: "#c9a84c",
    },
  ];

  const renderSidebar = () => (
    <aside
      className={`hidden w-[232px] shrink-0 flex-col border-r border-[#22345f] bg-[#0f1a36] lg:flex ${
        showGuide && guideStep === 2 ? "relative z-[220] ring-2 ring-[#c9a84c]" : ""
      }`}
    >
      <div className="sticky top-0 flex h-screen flex-col">
        <div className="flex items-center gap-2.5 px-4 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#c9a84c]/45 bg-[#c9a84c]/14 text-[#c9a84c]">
            <BriefcaseBusiness size={18} />
          </div>
          <div>
            <p className="text-[14px] font-semibold leading-tight text-white">秋招工作台</p>
            <p className="text-[11px] text-[#6f82aa]">研三 · 4 周冲刺</p>
          </div>
        </div>

        <nav className="px-2.5">
          <p className="px-2 pb-1.5 text-[11px] font-medium text-[#6f82aa]">工作区</p>
          {navItems.map((n) => {
            const active = rightTab === n.id;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => setRightTab(n.id)}
                className={`mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition ${
                  active
                    ? "bg-[#243a66] font-semibold text-white"
                    : "text-[#b6c4e4] hover:bg-[#172646]"
                }`}
              >
                <span className={active ? "text-[#c9a84c]" : "text-[#6f82aa]"}>{n.icon}</span>
                <span className="flex-1 text-left">{n.label}</span>
                {n.badge > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-medium leading-none text-white">
                    {n.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-5 px-4">
          <p className="pb-2 text-[11px] font-medium text-[#6f82aa]">状态面板</p>
          <div className="space-y-3">
            {lifelines.map((l) => (
              <div key={l.label}>
                <div className="mb-1 flex items-center justify-between text-[12px]">
                  <span className="text-[#9fb0d3]">{l.label}</span>
                  <span className="font-semibold text-[#e8eefc]">{l.value}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[#22345f]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, l.value))}%`, background: l.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[#22345f] bg-[#14223f] p-2.5">
              <p className="text-[11px] text-[#6f82aa]">终面横向中</p>
              <p className="mt-0.5 text-[18px] font-bold text-[#f5df9c]">{finalistCount}</p>
            </div>
            <div className="rounded-lg border border-[#22345f] bg-[#14223f] p-2.5">
              <p className="text-[11px] text-[#6f82aa]">总投递</p>
              <p className="mt-0.5 text-[18px] font-bold text-white">{appList.length}</p>
            </div>
          </div>
        </div>

        <div className="mt-auto border-t border-[#22345f] p-3">
          {onReturnHome && (
            <button
              type="button"
              onClick={onReturnHome}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-[#9fb0d3] transition hover:bg-[#172646] hover:text-white"
            >
              <ArrowLeft size={15} /> 返回主页
            </button>
          )}
        </div>
      </div>
    </aside>
  );

  const panelTitle = rightTab === "workspace" ? "约面与网申" : "战报与漏斗";
  const panelHint =
    rightTab === "workspace"
      ? urgentTodoCount > 0
        ? `${urgentTodoCount} 项待约面 · 共 ${companies.length} 家`
        : `共 ${companies.length} 家公司`
      : `${appList.length} 份投递`;

  return (
    <div className="min-h-screen bg-[#0a1124] text-[#e8eefc] lg:flex">
      {renderSidebar()}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* 顶栏 */}
        <header className="sticky top-0 z-30 border-b border-[#22345f] bg-[#0f1a36]/95 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-[#6f82aa]">
                <span className="font-semibold uppercase tracking-[0.2em] text-[#c9a84c]">研三秋招日程</span>
                <ChevronRight size={12} />
                <span>{state.completed ? "已收官" : `Day ${state.currentDay + 1} / ${TOTAL_AUTUMN_DAYS}`}</span>
              </div>
              <h1 className="mt-0.5 truncate text-[18px] font-bold text-white">
                {state.completed
                  ? "金九银十 · 秋招结束"
                  : `${formatDayLabel(state.currentDay)} · ${WEEK_LABELS[currentWeek]?.subtitle ?? ""}`}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  guideReopenedRef.current = true;
                  setGuideStep(0);
                  setShowGuide(true);
                }}
                title="查看秋招玩法指引"
                className="flex items-center gap-1 rounded-xl border border-[#34497c] px-2.5 py-2 text-[12px] text-[#9fb0d3] transition hover:bg-[#243a66] hover:text-white"
              >
                <CircleHelp size={14} />
                <span className="hidden sm:inline">玩法指引</span>
              </button>
              {onReturnHome && (
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="rounded-xl border border-[#34497c] px-3 py-2 text-[12px] text-[#9fb0d3] transition hover:bg-[#243a66] hover:text-white lg:hidden"
                >
                  返回主页
                </button>
              )}
              {!state.completed && finalistCount > 0 && (
                <button
                  type="button"
                  onClick={handleEarlyFinish}
                  className="rounded-xl border border-[#34497c] px-3 py-2 text-[12px] text-[#c8d4ef] transition hover:bg-[#243a66]"
                >
                  提前收官
                </button>
              )}
              <button
                type="button"
                onClick={handleAdvanceDay}
                className={`flex items-center gap-1.5 rounded-xl bg-[#c9a84c] px-4 py-2 text-[13px] font-bold text-[#0a1124] shadow-[0_6px_20px_rgba(201,168,76,0.28)] transition hover:bg-[#dec678] ${
                  showGuide && guideStep === 3 ? "relative z-[220] ring-2 ring-white" : ""
                }`}
              >
                {state.completed ? "结束秋招 · 等待最终 OC 揭晓" : "推进今天（结算 3 时段）"}
                <ChevronRight size={15} />
              </button>
            </div>
          </div>
          <div className="h-1 w-full bg-[#1b2d52]">
            <div
              className="h-full bg-gradient-to-r from-[#9b7b2f] via-[#c9a84c] to-[#f0d588] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </header>

        {/* Toast */}
        {toast && (
          <div className="px-4 pt-3 sm:px-6">
            <div
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2 text-[13px] ${
                toast.tone === "warn"
                  ? "border-rose-400/50 bg-[#4a1f35] text-rose-100"
                  : toast.tone === "success"
                  ? "border-emerald-400/45 bg-[#0f4a43] text-emerald-100"
                  : "border-[#c9a84c]/45 bg-[#3a3418] text-[#f5df9c]"
              }`}
            >
              <span>{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* 移动端 */}
        <div className="space-y-2 px-4 pt-3 lg:hidden">
          <div className="grid grid-cols-4 gap-2">
            {[
              { l: "抗压", v: Math.round(stats.stress ?? 50) },
              { l: "论文", v: Math.round(stats.thesisScore ?? 60) },
              { l: "导师", v: Math.round(stats.mentorFavorability ?? 50) },
              { l: "终面中", v: finalistCount },
            ].map((x) => (
              <div key={x.l} className="rounded-xl border border-[#2a3f6b] bg-[#14223f] px-2 py-1.5 text-center">
                <p className="text-[10px] text-[#6f82aa]">{x.l}</p>
                <p className="text-[14px] font-bold text-white">{x.v}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#2a3f6b] bg-[#0f1a36] p-1">
            {(
              [
                { id: "schedule", label: "日程", badge: 0 },
                { id: "workspace", label: "约面与网申", badge: urgentTodoCount },
                { id: "pipeline", label: "战报漏斗", badge: 0 },
              ] as const
            ).map((t) => {
              const active = mobileView === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMobileView(t.id);
                    if (t.id !== "schedule") setRightTab(t.id);
                  }}
                  className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[13px] transition ${
                    active ? "bg-[#c9a84c] font-bold text-[#0a1124]" : "text-[#b6c4e4]"
                  }`}
                >
                  {t.label}
                  {t.badge > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{t.badge}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 主体：左 日程区(L0→L2) / 右 合并业务面板(L1) */}
        <main className="mt-3 grid flex-1 grid-cols-1 xl:mt-0 xl:grid-cols-[minmax(0,1fr)_420px]">
          <div
            className={`${mobileView === "schedule" ? "block" : "hidden"} min-w-0 bg-[#0c152c] p-4 sm:p-5 lg:block ${
              showGuide && guideStep === 1 ? "relative z-[220] ring-2 ring-[#c9a84c]" : ""
            }`}
          >
            {renderSchedulePanel()}

            {/* 日程表下方常驻最新战报，推进一天后无需切页即可看到结果 */}
            <section className="mt-4 rounded-2xl border border-[#22345f] bg-[#14223f]/85 p-4">
              <SectionTitle
                icon={<Clock size={14} />}
                right={
                  <button
                    type="button"
                    onClick={() => {
                      setRightTab("pipeline");
                      setMobileView("pipeline");
                    }}
                    className="text-[11px] text-[#9fb0d3] hover:text-[#c9a84c]"
                  >
                    查看全部战报与漏斗 →
                  </button>
                }
              >
                最新动态战报
              </SectionTitle>
              {renderLogsList(4, "max-h-[210px]")}
            </section>

            {state.completed && (
              <div className="mt-4 flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#c9a84c]/55 bg-gradient-to-r from-[#c9a84c]/16 to-[#14223f] p-5 sm:flex-row">
                <div className="flex items-center gap-3">
                  <CheckCircle2 size={28} className="shrink-0 text-[#c9a84c]" />
                  <div>
                    <h3 className="text-[15px] font-bold text-white">
                      四周秋招冲刺结束 · 共 {finalistCount} 家通过终面（横向排序中）
                    </h3>
                    <p className="mt-0.5 text-[12px] text-[#b6c4e4]">
                      总计投递 {appList.length} 家公司。大厂横向漫长，哪些会发来 OC、哪些会无 HC 或终面后一直没消息，将在毕业前正式揭晓。
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => emitFinishAutumn(getFinalEarnedOfferIds(state), stats, false)}
                  className="shrink-0 rounded-xl bg-[#c9a84c] px-5 py-2.5 text-[13px] font-bold text-[#0a1124] hover:bg-[#dec678]"
                >
                  继续流程 · 等待最终开奖 →
                </button>
              </div>
            )}
          </div>

          <div
            className={`${mobileView !== "schedule" ? "block" : "hidden"} border-l border-[#22345f] bg-[#101c3a] p-4 sm:p-5 lg:block ${
              showGuide && guideStep === 0 ? "relative z-[220] ring-2 ring-[#c9a84c]" : ""
            }`}
          >
            {/* 右侧顶部就近 2-Tab 切换，免去跨屏到左栏切换 */}
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-[#2a3f6b] bg-[#0f1a36] p-1">
                <button
                  type="button"
                  onClick={() => setRightTab("workspace")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-semibold transition ${
                    rightTab === "workspace"
                      ? "bg-[#243a66] text-white"
                      : "text-[#9fb0d3] hover:text-white"
                  }`}
                >
                  <span>约面与网申</span>
                  {urgentTodoCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
                      {urgentTodoCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("pipeline")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-semibold transition ${
                    rightTab === "pipeline"
                      ? "bg-[#243a66] text-white"
                      : "text-[#9fb0d3] hover:text-white"
                  }`}
                >
                  <span>战报与漏斗 ({appList.length})</span>
                </button>
              </div>
            </div>

            {rightTab === "workspace" ? (
              <div className="flex flex-col gap-5">
                {renderInboxTab()}
                <div className="border-t border-[#22345f] pt-4">
                  <SectionTitle
                    icon={<Send size={14} />}
                    right={<span className="text-[11px] text-[#6f82aa]">{panelHint}</span>}
                  >
                    网申大厅
                  </SectionTitle>
                  {renderApplyTab()}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {renderPipelineTab()}
                <div className="border-t border-[#22345f] pt-4">
                  <SectionTitle icon={<Clock size={14} />}>全部动态战报</SectionTitle>
                  {renderLogsList(30, "max-h-[340px]")}
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* 首次进入秋招工作台 · 分步新手指引（与主游戏指引风格统一） */}
      {showGuide && (() => {
        const currentGuide = AUTUMN_GUIDE_STEPS[guideStep] ?? AUTUMN_GUIDE_STEPS[0];
        const positionClass =
          guideStep === 0
            ? "lg:bottom-auto lg:left-auto lg:right-[442px] lg:top-1/2 lg:-translate-y-1/2"
            : guideStep === 1
            ? "lg:bottom-8 lg:left-1/2 lg:right-auto lg:top-auto lg:-translate-x-1/2"
            : guideStep === 2
            ? "lg:bottom-auto lg:left-[252px] lg:right-auto lg:top-1/2 lg:-translate-y-1/2"
            : "lg:bottom-auto lg:left-auto lg:right-6 lg:top-[82px]";
        const arrowClass =
          guideStep === 0
            ? "-right-1.5 top-1/2 -translate-y-1/2 border-r border-t"
            : guideStep === 1
            ? "-top-1.5 left-1/2 -translate-x-1/2 border-l border-t"
            : guideStep === 2
            ? "-left-1.5 top-1/2 -translate-y-1/2 border-b border-l"
            : "-top-1.5 right-10 border-l border-t";
        return (
          <>
            <div className="fixed inset-0 z-[210] bg-black/55" aria-hidden="true" />
            <section
              aria-label={`秋招新手指引，第 ${guideStep + 1} 步，共 ${AUTUMN_GUIDE_STEPS.length} 步`}
              aria-live="polite"
              className={`fixed bottom-4 left-4 right-4 z-[230] rounded-2xl border border-[#c9a84c]/40 bg-[#080e1b]/98 p-5 shadow-[0_22px_70px_rgba(0,0,0,0.65)] backdrop-blur-xl sm:left-auto sm:right-4 sm:w-[380px] ${positionClass}`}
            >
              <span
                className={`absolute hidden h-3 w-3 rotate-45 border-[#c9a84c]/40 bg-[#080e1b] lg:block ${arrowClass}`}
                aria-hidden="true"
              />
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#c9a84c]/15 text-[12px] font-bold text-[#dec678]">
                  {guideStep + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-medium uppercase tracking-[0.22em] text-[#c9a84c]">
                    {currentGuide.eyebrow}
                  </p>
                  <h3 className="mt-1 text-[16px] font-semibold text-slate-100">
                    {currentGuide.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => finishGuide(false)}
                  aria-label="跳过秋招指引"
                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-white"
                >
                  <X size={15} />
                </button>
              </div>

              <p className="mt-3.5 text-[12px] leading-6 text-slate-300">
                {currentGuide.description}
              </p>

              {currentGuide.items && (
                <div className="mt-3 space-y-1.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
                  {currentGuide.items.map((item) => (
                    <div key={item.label} className="flex items-start gap-2.5 rounded-lg px-2 py-1">
                      <span className="w-[72px] shrink-0 text-[11px] font-semibold text-[#f0d588]">
                        {item.label}
                      </span>
                      <span className="min-w-0 flex-1 text-[11px] leading-4 text-slate-400">
                        {item.copy}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-5 flex items-center gap-3">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  {AUTUMN_GUIDE_STEPS.map((_, index) => (
                    <span
                      key={index}
                      className={`h-1.5 rounded-full transition-all ${
                        index === guideStep ? "w-5 bg-[#c9a84c]" : "w-1.5 bg-white/15"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[10px] tabular-nums text-slate-500">
                  {guideStep + 1} / {AUTUMN_GUIDE_STEPS.length}
                </span>
                <div className="ml-auto flex gap-2">
                  {guideStep > 0 && (
                    <button
                      type="button"
                      onClick={() => setGuideStep(guideStep - 1)}
                      className="rounded-lg px-3 py-2 text-[11px] text-slate-400 transition hover:bg-white/5 hover:text-white"
                    >
                      上一步
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      guideStep < AUTUMN_GUIDE_STEPS.length - 1
                        ? setGuideStep(guideStep + 1)
                        : finishGuide(true)
                    }
                    className="flex items-center gap-1 rounded-lg bg-[#c9a84c] px-4 py-2 text-[11px] font-bold text-[#07101d] transition hover:bg-[#ddc46c]"
                  >
                    {guideStep < AUTUMN_GUIDE_STEPS.length - 1 ? "下一步" : "开始秋招"}
                    <ChevronRight size={13} />
                  </button>
                </div>
              </div>
            </section>
          </>
        );
      })()}

      {/* 内置确认弹窗（替代 window.confirm，兼容所有预览容器） */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a1a]/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-[#34497c] bg-[#14223f] p-5 shadow-2xl">
            <h3 className="text-[16px] font-bold text-white">{confirmDialog.title}</h3>
            <p className="mt-2.5 text-[13px] leading-relaxed text-[#b6c4e4]">{confirmDialog.message}</p>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="rounded-xl border border-[#34497c] px-4 py-2 text-[13px] text-[#c8d4ef] transition hover:bg-[#243a66]"
              >
                先不取消
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className={`rounded-xl px-4 py-2 text-[13px] font-bold transition ${
                  confirmDialog.tone === "warn"
                    ? "bg-rose-500 text-white hover:bg-rose-400"
                    : "bg-[#c9a84c] text-[#0a1124] hover:bg-[#dec678]"
                }`}
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 终面弹窗 */}
      {state.pendingFinalInterview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050a1a]/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-[#c9a84c]/60 bg-[#14223f] p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-[#c9a84c]">
              <Flame size={18} />
              <span className="text-[11px] font-bold uppercase tracking-[0.2em]">
                终面关键抉择 · FINAL INTERVIEW
              </span>
            </div>
            <h2 className="mt-2 text-[20px] font-bold text-white">
              {state.pendingFinalInterview.companyName} · 终面
            </h2>
            <p className="mt-3 rounded-xl border border-[#2a3f6b] bg-[#1b2d52] p-4 text-[14px] leading-relaxed text-[#e8eefc]">
              {state.pendingFinalInterview.question}
            </p>

            <div className="mt-4 space-y-2.5">
              {state.pendingFinalInterview.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleFinalAnswer(opt.id)}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                    opt.perkId
                      ? "border-[#c9a84c]/70 bg-[#c9a84c]/14 hover:bg-[#c9a84c]/24"
                      : "border-[#34497c] bg-[#1b2d52] hover:border-[#4f8cff] hover:bg-[#243a66]"
                  }`}
                >
                  <div className="text-[13px] leading-relaxed text-[#e8eefc]">{opt.text}</div>
                  {opt.perkName && (
                    <span className="shrink-0 rounded-full bg-[#c9a84c] px-2 py-0.5 text-[10px] font-bold text-[#0a1124]">
                      ★ {opt.perkName}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
