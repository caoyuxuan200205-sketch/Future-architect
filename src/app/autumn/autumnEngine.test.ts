import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceAutumnDay,
  applyToCompany,
  assignDailyActivity,
  createInitialAutumnState,
  DAILY_APPLY_LIMIT,
  evaluateCompanyMatch,
  getFinalPassedCompanyIds,
  resolveFinalInterviewAndAdvance,
  resolveFinalPoolOutcomes,
  scheduleInterviewSlot,
  triangularPassProbability,
} from "./autumnEngine.ts";
import { computeDynamicOfferPackages, parseBaseSalary } from "./salaryEngine.ts";
import { slotKey, TOTAL_AUTUMN_DAYS, type AutumnCompanyInfo, type AutumnStatsSnapshot } from "./autumnTypes.ts";

const mockStats: AutumnStatsSnapshot = {
  arch: 70, logic: 78, expression: 74, english: 75, structured: 76,
  stress: 70, network: 60, money: 50, selfDoubt: 20, ageAnxiety: 20,
  mentorFavorability: 60, dataSense: 60, visualTaste: 65, writingDepth: 55,
  codeBasic: 45, commercial: 55, industryResearch: 50, negotiation: 50,
  leadership: 50, empathy: 60, execution: 65, fastLearning: 60,
  alignment: 55, reputation: 50, health: 80, riskTolerance: 50,
  aestheticTheory: 60, infoChannels: 55, thesisScore: 68,
};

const mockCompanies: AutumnCompanyInfo[] = [
  { id: "bytedance", name: "字节跳动", category: "互联网大厂", thresholds: { logic: 77, expression: 73, structured: 70 }, description: "test", salary: "28k·15", perks: "", level: "大厂" },
  { id: "keep", name: "Keep", category: "小厂", thresholds: { logic: 47, expression: 45, structured: 43 }, description: "test", salary: "16k·14", perks: "", level: "小厂" },
  { id: "cadg", name: "中国建筑设计研究院", category: "传统路径", thresholds: { arch: 70 }, description: "test", salary: "18k·14", perks: "", level: "传统" },
];

test("createInitialAutumnState seeds 4 weekly mentor meetings", () => {
  const state = createInitialAutumnState(mockStats);
  assert.equal(state.currentDay, 0);
  assert.equal(state.schedule[slotKey(2, 1)]?.type, "mentor_meeting");
  assert.equal(state.schedule[slotKey(7, 1)]?.type, "mentor_meeting");
  assert.equal(state.schedule[slotKey(12, 1)]?.type, "mentor_meeting");
  assert.equal(state.schedule[slotKey(17, 1)]?.type, "mentor_meeting");
  assert.ok(state.referralTokens >= 2);
});

test("async apply -> invite -> schedule -> final interview -> offer flow", () => {
  const fixedRng = () => 0.05; // 稳定高通过
  let state = createInitialAutumnState(mockStats);
  let stats = { ...mockStats };

  // 投递 Keep（2轮面试，1天延迟）
  const applied = applyToCompany(state, mockCompanies[1], true, fixedRng);
  assert.equal(applied.error, undefined);
  state = applied.nextState;
  assert.equal(state.applications.keep.status, "screening");

  // 推进 1 天 → 收到一面邀请
  const day1 = advanceAutumnDay(state, mockCompanies, stats, {}, 2, fixedRng);
  state = day1.nextState;
  stats = day1.nextStats;
  assert.equal(state.applications.keep.status, "invite_pending");
  assert.ok(state.applications.keep.proposedSlots.length >= 2);

  // 预约一面
  const firstSlot = state.applications.keep.proposedSlots[0];
  const scheduled = scheduleInterviewSlot(state, mockCompanies[1], firstSlot.day, firstSlot.slot, stats);
  assert.equal(scheduled.error, undefined);
  state = scheduled.nextState;
  stats = scheduled.nextStats;
  assert.equal(state.applications.keep.status, "scheduled");

  // 安排一个备面活动到空闲格
  const prepRes = assignDailyActivity(state, state.currentDay, 2, "prep", mockCompanies[1]);
  if (!prepRes.error) state = prepRes.nextState;

  // 推进直到通关或拿到 Offer（处理可能触发的终面弹窗）
  let guard = 0;
  while (!state.completed && guard < 30) {
    guard += 1;
    // 若有新约面，自动排第一个时段
    const app = state.applications.keep;
    if (app.status === "invite_pending" && app.proposedSlots.length > 0) {
      const s = app.proposedSlots[0];
      const res = scheduleInterviewSlot(state, mockCompanies[1], s.day, s.slot, stats);
      state = res.nextState;
      stats = res.nextStats;
    }
    if (app.status === "pooled") {
      break;
    }
    const step = advanceAutumnDay(state, mockCompanies, stats, {}, 2, fixedRng);
    state = step.nextState;
    stats = step.nextStats;
    if (step.pausedForFinal && state.pendingFinalInterview) {
      const fin = resolveFinalInterviewAndAdvance(
        state,
        state.pendingFinalInterview.options[0].id,
        mockCompanies,
        stats,
        {},
        2,
        fixedRng
      );
      state = fin.nextState;
      stats = fin.nextStats;
    }
  }

  const passedIds = getFinalPassedCompanyIds(state);
  assert.ok(passedIds.includes("keep"), "should enter final pooled state after passing 2 rounds");

  // 毕业前最终开奖：测试 OC / 无 HC / 没消息 结算
  const revealOk = resolveFinalPoolOutcomes(["keep"], mockCompanies, stats, {}, 2, () => 0.1);
  assert.deepEqual(revealOk.offeredIds, ["keep"]);
  assert.equal(revealOk.reveals[0].outcome, "offered");

  const revealNoHc = resolveFinalPoolOutcomes(["bytedance"], mockCompanies, stats, {}, 2, () => 0.99);
  assert.deepEqual(revealNoHc.offeredIds, []);
  assert.ok(["no_hc", "ghosted"].includes(revealNoHc.reveals[0].outcome));
});

test("enforces daily application cap", () => {
  let state = createInitialAutumnState(mockStats);
  for (let i = 0; i < DAILY_APPLY_LIMIT; i++) {
    const comp: AutumnCompanyInfo = { ...mockCompanies[1], id: `c_${i}`, name: `公司${i}` };
    const r = applyToCompany(state, comp, false, () => 0.5);
    assert.equal(r.error, undefined);
    state = r.nextState;
  }
  const extra = applyToCompany(state, { ...mockCompanies[1], id: "c_extra", name: "超限公司" }, false, () => 0.5);
  assert.ok(extra.error);
  assert.equal(TOTAL_AUTUMN_DAYS, 20);
});

test("handles two final interviews on the same day without infinite loop", () => {
  const fixedRng = () => 0.05;
  let state = createInitialAutumnState(mockStats);
  let stats = { ...mockStats };

  // 构造同一天（Day 0）有两场终面：keep（上午）和 cadg（下午）
  state = {
    ...state,
    applications: {
      keep: {
        companyId: "keep", appliedDay: 0, usedReferral: false, status: "scheduled",
        currentRound: 2, totalRounds: 2, nextEventDay: 0, proposedSlots: [],
        inviteExpireDay: null, scheduledDay: 0, scheduledSlot: 0, prepBonus: 0,
        offerDeadlineDay: null, lastFeedback: "",
      },
      cadg: {
        companyId: "cadg", appliedDay: 0, usedReferral: false, status: "scheduled",
        currentRound: 2, totalRounds: 2, nextEventDay: 0, proposedSlots: [],
        inviteExpireDay: null, scheduledDay: 0, scheduledSlot: 1, prepBonus: 0,
        offerDeadlineDay: null, lastFeedback: "",
      },
    },
    schedule: {
      ...state.schedule,
      [slotKey(0, 0)]: { id: "iv-keep", day: 0, slot: 0, type: "interview", companyId: "keep", round: 2, label: "Keep · 终面" },
      [slotKey(0, 1)]: { id: "iv-cadg", day: 0, slot: 1, type: "interview", companyId: "cadg", round: 2, label: "中国建筑设计研究院 · 终面" },
    },
  };

  // 第1次推进：弹出 Keep 终面
  const r1 = advanceAutumnDay(state, mockCompanies, stats, {}, 2, fixedRng);
  assert.equal(r1.pausedForFinal, true);
  assert.equal(r1.nextState.pendingFinalInterview?.companyId, "keep");

  // 回答 Keep 终面：应自动进入第2场 cadg 终面，且保留 Keep 回答
  const r2 = resolveFinalInterviewAndAdvance(
    r1.nextState,
    r1.nextState.pendingFinalInterview!.options[0].id,
    mockCompanies,
    r1.nextStats,
    {},
    2,
    fixedRng
  );
  assert.equal(r2.pausedForFinal, true);
  assert.equal(r2.nextState.pendingFinalInterview?.companyId, "cadg");
  assert.ok(r2.nextState.finalInterviewAnswers?.keep);

  // 回答 cadg 终面：当天完整结算并推进到 Day 1
  const r3 = resolveFinalInterviewAndAdvance(
    r2.nextState,
    r2.nextState.pendingFinalInterview!.options[0].id,
    mockCompanies,
    r2.nextStats,
    {},
    2,
    fixedRng
  );
  assert.equal(r3.pausedForFinal, false);
  assert.equal(r3.nextState.pendingFinalInterview, null);
  assert.equal(r3.nextState.currentDay, 1);
  assert.deepEqual(r3.nextState.finalInterviewAnswers, {});
});

test("company JD weights differentiate data build vs aesthetic build vs architecture build", () => {
  const xhs: AutumnCompanyInfo = {
    id: "xiaohongshu", name: "小红书", category: "中厂",
    thresholds: { logic: 65, expression: 63, structured: 60 },
    description: "test", salary: "22k·15", perks: "", level: "中厂",
  };
  const dataBuild: AutumnStatsSnapshot = {
    ...mockStats,
    logic: 80, dataSense: 82, execution: 78, fastLearning: 78, stress: 76,
    visualTaste: 42, empathy: 44, writingDepth: 42, arch: 48, aestheticTheory: 45,
  };
  const aestheticBuild: AutumnStatsSnapshot = {
    ...mockStats,
    logic: 64, dataSense: 40, execution: 58, fastLearning: 60, stress: 60,
    visualTaste: 84, empathy: 82, writingDepth: 80, expression: 78, arch: 55,
  };
  const archBuild: AutumnStatsSnapshot = {
    ...mockStats,
    arch: 86, aestheticTheory: 82, visualTaste: 78, execution: 74,
    logic: 58, dataSense: 35, commercial: 40,
  };

  const dataByte = evaluateCompanyMatch(mockCompanies[0], dataBuild, {}, 2);
  const aesByte = evaluateCompanyMatch(mockCompanies[0], aestheticBuild, {}, 2);
  assert.ok(dataByte.baseInterviewRate > aesByte.baseInterviewRate + 20, "data build should strongly outperform aesthetic build at ByteDance");

  const aesXhs = evaluateCompanyMatch(xhs, aestheticBuild, {}, 2);
  const dataXhs = evaluateCompanyMatch(xhs, dataBuild, {}, 2);
  assert.ok(aesXhs.baseInterviewRate > dataXhs.baseInterviewRate + 15, "aesthetic build should outperform data build at Xiaohongshu");

  const archCadg = evaluateCompanyMatch(mockCompanies[2], archBuild, {}, 1);
  const dataCadg = evaluateCompanyMatch(mockCompanies[2], dataBuild, {}, 1);
  assert.ok(archCadg.baseInterviewRate > dataCadg.baseInterviewRate + 30, "arch build should dominate at CADG");

  // 钟形概率单调性校验
  assert.equal(triangularPassProbability(0, 14), 50);
  assert.ok(triangularPassProbability(14, 14) === 95);
  assert.ok(triangularPassProbability(-14, 14) === 6);
});

test("dynamic salary differentiates education, internships, and competing offer argue", () => {
  const neutralRng = () => 0.5;
  const bytedance = mockCompanies[0]; // 28k·15
  const keep = mockCompanies[1];      // 16k·14
  const cadg = mockCompanies[2];      // 18k·14 (传统路径, lockstep)

  // 1) 双非 + 零实习 + 单 Offer → 白菜价
  const weakPkg = computeDynamicOfferPackages(
    [{ company: bytedance, finalScoreDelta: 1, perkBonus: 0 }],
    { ...mockStats, negotiation: 40 },
    { undergradTier: 1, masterTier: 1, isOverseas: false },
    [],
    neutralRng
  );
  assert.equal(weakPkg.bytedance.tier, "normal");

  // 2) TOP2 + 同厂核心实习 + 终面全A → SP/SSP，薪资明显高于双非无实习
  const strongPkg = computeDynamicOfferPackages(
    [{ company: bytedance, finalScoreDelta: 12, perkBonus: 8 }],
    { ...mockStats, negotiation: 80 },
    { undergradTier: 4, masterTier: 4, isOverseas: false },
    [{ id: "i1", companyId: "bytedance", companyName: "字节跳动" }],
    neutralRng
  );
  assert.ok(strongPkg.bytedance.tier === "sp" || strongPkg.bytedance.tier === "ssp");
  assert.ok(
    strongPkg.bytedance.annualTotalWan > weakPkg.bytedance.annualTotalWan + 10,
    "TOP2 + same-company internship should earn significantly higher package"
  );

  // 3) 多 Offer 竞品拉扯：Keep 有字节竞品时应触发 Argue 抬价，但传统设计院（CADG）保持统一定薪无 Argue
  const singleKeep = computeDynamicOfferPackages(
    [{ company: keep, finalScoreDelta: 3, perkBonus: 0 }],
    { ...mockStats, negotiation: 85 },
    { undergradTier: 3, masterTier: 3, isOverseas: false },
    [],
    neutralRng
  );
  const multiOffers = computeDynamicOfferPackages(
    [
      { company: keep, finalScoreDelta: 3, perkBonus: 0 },
      { company: bytedance, finalScoreDelta: 10, perkBonus: 5 },
      { company: cadg, finalScoreDelta: 3, perkBonus: 0 },
    ],
    { ...mockStats, negotiation: 85 },
    { undergradTier: 3, masterTier: 3, isOverseas: false },
    [],
    neutralRng
  );
  assert.ok(
    parseBaseSalary(multiOffers.keep.salary).monthlyK > parseBaseSalary(singleKeep.keep.salary).monthlyK,
    "competing high offer + high negotiation should boost Keep salary via Argue"
  );
  assert.ok(multiOffers.cadg.tags.some((t) => t.includes("统一定薪")));
});
