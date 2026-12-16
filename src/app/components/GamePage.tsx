import { safeStorage } from "../../lib/safeStorage";
import { useState, useCallback, useEffect, useRef, useMemo, useSyncExternalStore, type CSSProperties } from "react";
import { RefreshCw, ChevronRight, ChevronDown, Zap, TrendingUp, TrendingDown, BookOpen, TriangleAlert, BriefcaseBusiness, CheckCircle2, Pencil, Check, X, Share2, Save, FolderOpen, Trash2, Settings, CircleHelp } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { evaluateCustomEventAction } from "../../lib/llm";
import { AIAssistant } from "./AIAssistant";
import { tracker } from "../services/tracker";
import { assetPreloader } from "../services/assetPreloader";
import { ResourcePreloadPanel, ResourcePreloadStatus } from "./ResourcePreloadPanel";
import { StatusAnalysisPanel } from "./StatusAnalysisPanel";
import { DetailedStatsPanel } from "./DetailedStatsPanel";
import { ActionBadgeIcon } from "./ActionIcon";
import { MentorOfficeModal } from "./MentorOfficeModal";
import { PeerVisitModal } from "./PeerVisitModal";
import { MonthlyBillModal } from "./MonthlyBillModal";
import { AchievementSidebarTab } from "./AchievementSidebarTab";
import { BadgeWallShowcase } from "./BadgeWallShowcase";
import { AchievementToast } from "./AchievementToast";
import { AudioMuteButton } from "./AudioMuteButton";
import { AutumnRecruitStage } from "./AutumnRecruitStage";
import { AutumnRevealSequence } from "./AutumnRevealSequence";
import { createInitialAutumnState, getFinalPassedScoreMap, resolveFinalPoolOutcomes } from "../autumn/autumnEngine";
import type { AutumnCompanyInfo, AutumnPoolRevealItem, AutumnRecruitState, AutumnStatsSnapshot } from "../autumn/autumnTypes";
import { audioSettings } from "../services/audioSettings";
import { getTapTapRewardedReroll, HAS_TAPTAP_AD_UNIT_ID, IS_TAPTAP_BUILD, TAPTAP_AD_READY_AT } from "../services/rewardedReroll";
import { fictionalizeTapTapData } from "../services/taptapDisplay";
import {
  ACHIEVEMENTS,
  evaluateNewAchievements,
  type Achievement,
  type AchievementCheckContext,
} from "../achievements/achievementRegistry";
import {
  clearAllAchievements,
  persistUnlockedAchievements,
} from "../achievements/achievementStore";
import { getActivePerks } from "../perks/perkRegistry";
import {
  createInitialFinance,
  settleMonth,
  scholarshipByArch,
  inferCompanyCity,
  applyCityToFinance,
  formatYuan,
  MONEY_SCALE,
  type FinanceState,
  type MonthlySettlement,
  type SettlementLine,
} from "../economy/finance";
import { getInitialThesisScore } from "../thesis/thesisScore";
import { calculateThesisGrade as calcThesisGrade } from "../thesis/thesisScore";
import {
  calculateCompanyDifficulty,
  calculateFinalScore,
  FINAL_SCORE_SEASON_ID,
  FINAL_SCORE_VERSION,
  type FinalScoreResult,
  type ScoreOffer,
} from "../scoring/finalScore";
import {
  CASH_GIFT_REJECTION_RATES,
  GIFT_REJECTION_RATES,
  MENTOR_PRESENCE_RATE,
} from "../npc/mentorEncounterData";
import { MobileGameShell, MobileMapView } from "./mobile/MobileGameShell";
import { ENABLE_DESKTOP_GAME_SIDEBAR } from "../gameUiFlags";
import { LOADING_QUIPS } from "../loadingQuips";
import { EVENT_BRANCHES, type EventBranchOption } from "../eventBranches";
import {
  createActionMemory,
  recordAction,
  recordEventOutcome,
  markGuaranteedTriggered,
  resetSemesterActions,
  recordMentorBetrayal,
  getCausalEvent,
  isGuaranteedHit,
  EVENT_META,
  type ActionMemory,
  type ActionId,
  type CausalStats,
} from "../eventMeta";
import {
  DesktopGameSidebar,
  DesktopMapPreview,
  DesktopComputerPreview,
  type DesktopGameSection,
  type ComputerInterviewItem,
  type ComputerInterviewQuestion,
  type ComputerInterviewPreparation,
  type ComputerInterviewAnswer,
} from "./DesktopGameSidebar";
import type { SocialState, NPCReplyOption } from "../npc/types";
import {
  createEmptySocialState,
  getBond,
  pushNpcOpening,
  applyPlayerReply,
  markAllRead,
  getMessagesFor,
  unreadCountFor,
  checkAllUnlocks,
  greetNpc,
  sendGreeting,
  stageLabelFor,
  // —— P0 对话树引擎 ——
  getActiveReplyOptions,
  advanceDialogue,
  checkTreeTriggers,
  resetChatsThisRound,
} from "../npc/socialStore";
import {
  setProfessorDisplayName,
  toneFromFavorability,
} from "../npc/npcRegistry";
import { PARTNER_BUFF_DEFINITIONS } from "../npc/peerData";

// ================================================================
// SECTION 1: 数据层（所有数组，方便后续扩展）
// ================================================================

const SCHOOLS_BY_TIER: Record<number, string[]> = {
  4: ["清华大学", "北京大学"],
  3: ["同济大学", "东南大学", "湖南大学", "华中科技大学", "天津大学", "华南理工大学", "哈尔滨工业大学", "大连理工大学", "重庆大学", "西安建筑科技大学", "浙江大学"],
  2: ["北京建筑大学", "北京工业大学", "中央美术学院", "郑州大学", "苏州大学", "合肥工业大学", "西南交通大学", "河北工业大学"],
  1: ["安徽建筑大学", "深圳大学", "青岛理工大学", "沈阳建筑大学", "昆明理工大学", "南京工业大学", "烟台大学", "华侨大学"],
};

const OVERSEAS_SCHOOLS = [
  "哈佛大学", "麻省理工大学", "AA 建筑联盟学院",
  "代尔夫特理工大学", "苏黎世联邦理工", "哥伦比亚大学",
  "UCL Bartlett", "墨尔本大学", "新加坡国立大学",
  // 新增
  "剑桥大学", "牛津大学", "东京大学",
  "新加坡国立大学", "香港大学", "香港中文大学",
  "米兰理工大学", "瑞典皇家理工学院", "加泰罗尼亚理工大学"
];

const TIER_LABELS: Record<number, string> = {
  4: "TOP2",
  3: "985/老八校",
  2: "211 院校",
  1: "双非院校",
};

const TIER_COLORS: Record<number, string> = {
  4: "#f0c040",
  3: "#64b5f6",
  2: "#81c784",
  1: "#9e9e9e",
};

const SEMESTER_LABELS: Record<number, string> = {
  1: "研一·上学期", 2: "研一·下学期",
  3: "研二·上学期", 4: "研二·下学期",
  5: "研三·上学期", 6: "研三·下学期",
};

// ================================================================
// SECTION 2: 类型定义
// ================================================================

interface Stats {
  arch: number;        // 建筑专业力
  logic: number;       // 逻辑力
  expression: number;  // 表达力
  english: number;     // 英语能力
  structured: number;  // 结构化思维
  stress: number;      // 抗压值（越高越好）
  network: number;     // 人脉值
  money: number;       // 金钱
  selfDoubt: number;   // 自我怀疑（越低越好）
  ageAnxiety: number;  // 年龄焦虑（越低越好）
  mentorFavorability: number; // 导师好感度
  peerFavorability?: number;  // 同门好感度
  favorability?: number;      // 通用好感度
  // 扩展属性
  dataSense?: number;
  visualTaste?: number;
  writingDepth?: number;
  codeBasic?: number;
  commercial?: number;
  negotiation?: number;
  leadership?: number;
  empathy?: number;
  execution?: number;
  reputation?: number;
  health?: number;
  riskTolerance?: number;
  aestheticTheory?: number;
  industryResearch?: number;
  fastLearning?: number;
  alignment?: number;
  infoChannels?: number;
  thesisScore?: number; // 毕业论文估分（0-100，初始值由导师类型决定）
}

type StatKey = keyof Stats;

const STAT_META: Record<string, { label: string; positive: boolean; color: string; yuanScale?: number }> = {
  // 核心
  arch:               { label: "建筑专业力", positive: true,  color: "#64b5f6" },
  logic:              { label: "逻辑推理",   positive: true,  color: "#4a9eff" },
  expression:         { label: "口头表达",   positive: true,  color: "#81c784" },
  english:            { label: "外语能力",   positive: true,  color: "#4dd0e1" },
  structured:         { label: "结构化思维", positive: true,  color: "#7986cb" },
  stress:             { label: "心理抗压",   positive: true,  color: "#4caf50" },
  network:            { label: "人脉资源",   positive: true,  color: "#ffb74d" },
  money:              { label: "储蓄资金",   positive: true,  color: "#ffd54f", yuanScale: 500 },
  selfDoubt:          { label: "自我怀疑",   positive: false, color: "#ef5350" },
  ageAnxiety:         { label: "同辈焦虑",   positive: false, color: "#e53935" },
  mentorFavorability: { label: "导师认可度", positive: true,  color: "#f0c040" },
  peerFavorability:   { label: "同门好感",   positive: true,  color: "#f472b6" },
  favorability:       { label: "同门好感",   positive: true,  color: "#f472b6" },
  // 扩展硬技能
  dataSense:          { label: "数据分析",   positive: true,  color: "#26c6da" },
  codeBasic:          { label: "代码基础",   positive: true,  color: "#388e3c" },
  visualTaste:        { label: "审美直觉",   positive: true,  color: "#ec407a" },
  writingDepth:       { label: "文档能力",   positive: true,  color: "#5c6bc0" },
  aestheticTheory:    { label: "美学理论",   positive: true,  color: "#d81b60" },
  commercial:         { label: "商业嗅觉",   positive: true,  color: "#f9a825" },
  industryResearch:   { label: "行业研判",   positive: true,  color: "#00acc1" },
  // 扩展软实力
  negotiation:        { label: "谈判博弈",   positive: true,  color: "#a78bfa" },
  leadership:         { label: "组织领导",   positive: true,  color: "#f06292" },
  empathy:            { label: "共情感知",   positive: true,  color: "#4db6ac" },
  execution:          { label: "交付执行",   positive: true,  color: "#8d6e63" },
  fastLearning:       { label: "跨界学习力", positive: true,  color: "#26a69a" },
  alignment:          { label: "跨职能拉通", positive: true,  color: "#ab47bc" },
  // 扩展状态与资源
  health:             { label: "身体健康",   positive: true,  color: "#9ccc65" },
  riskTolerance:      { label: "风险偏好",   positive: true,  color: "#7c8aff" },
  reputation:         { label: "行业声望",   positive: true,  color: "#ff8a65" },
  infoChannels:       { label: "信息渠道",   positive: true,  color: "#ffa726" },
  thesisScore:        { label: "毕业论文",   positive: true,  color: "#7c4dff" },
};

/** 修罗场等多对象事件结算面板使用的 NPC 显示名 */
const EVENT_NPC_NAMES: Record<string, string> = {
  zhang_yifan: "张一帆",
  peer: "张一帆",
  lu_yuchen: "陆予忱",
  bai_xu: "白栩",
  jiang_huai: "江淮",
  shen_qinghuai: "沈清淮",
  lab_senior: "沈清淮",
  professor: "导师",
  mentor: "导师",
};

/** AI 推演等待期间的风味文案（每 5 秒轮换一句） */
const AI_WAITING_QUIPS = [
  ...LOADING_QUIPS,
];

/** 只在事件页首次展示时播放一遍的专属音频。 */
const ONE_SHOT_EVENT_AUDIO: Partial<Record<string, string>> = {
  e79: "assets/audio/bgm/e79_mentor_family_twist.mp3",
  e91: "assets/audio/bgm/e91_catch_affair.mp3",
};

interface CharacterInfo {
  name: string;
  undergradTier: number;
  undergradSchool: string;
  masterTier: number;
  masterSchool: string;
  isOverseas: boolean;
}

type EffectValue = number | [number, number];

interface Action {
  id: string;
  label: string;
  emoji: string;
  description: string;
  effects: Partial<Record<StatKey, EffectValue>>;
  narratives: string[];
}

interface GameEvent {
  id: string;
  title: string;
  description: string;
  effects: Partial<Record<StatKey, EffectValue>>;
  condition?: (ctx: { stats: Stats; isOverseas: boolean; semester: number; partners: string[] }) => boolean;
  repeatable?: boolean;
  type?: "positive" | "negative";
}

interface CampusEvent {
  id: string;
  companyName: string;
  title: string;
  description: string;
  condition?: (stats: Stats) => boolean;
  successCondition: (stats: Stats) => boolean;
  successBuff: Record<string, number>;
  successNarrative: string;
  failNarrative: string;
}

interface Company {
  id: string;
  name: string;
  category: string;
  thresholds: Partial<Stats>;
  description: string;
}

interface Ending {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  color: string;
  condition: (stats: Stats) => boolean;
}

interface GameResultDistribution {
  total: number;
  endings: Array<{ title: string; count: number }>;
  offers: Array<{ name: string; count: number }>;
}

interface GameResultDistributionRow {
  ending_title: string | null;
  offer_name: string | null;
}

interface PlayerRankingSummary {
  rank: number;
  totalPlayers: number;
  percentile: number;
  routeRank: number | null;
  routePlayers: number | null;
}

interface LeaderboardRow {
  rank: number;
  displayName: string;
  score: number;
  boardScore: number;
  endingTitle: string | null;
  offerName: string | null;
  routeId: string | null;
  isEstimated?: boolean;
}

// ================================================================
// SECTION 3: 行动数据
// ================================================================

const ACTIONS: Action[] = [
  // ─── 建筑学院 ───
  {
    id: "revise",
    label: "课题改图",
    emoji: "📐",
    description: "死磕方案图纸与空间工程，建筑专业力大幅提升，但极其消耗抗压与体能",
    effects: { arch: 8, execution: 4, stress: -6, selfDoubt: 3, ageAnxiety: 2, mentorFavorability: [2, 5], thesisScore: 3 },
    narratives: [
      "你又开了一夜的图。天亮前保存文件的那一刻，有一种说不清是成就感还是麻木的东西。",
      "导师说线条不够干净，你删掉重画了三遍。最后一遍完成时，窗外已经开始堵车了。",
      "你盯着屏幕上的平面图，想到这张图可能最终会变成一栋真实的建筑，又想到自己可能永远不会住在里面。",
    ],
  },
  {
    id: "thesis",
    label: "撰写学位论文",
    emoji: "📑",
    description: "潜心撰写毕业学术论文与方法论，提升文档能力、结构化思维与美学理论，防延毕基石",
    effects: { writingDepth: 7, structured: 5, aestheticTheory: 6, mentorFavorability: 4, thesisScore: 8, health: -4, stress: -3 },
    narratives: [
      "你在Word里敲下了绪论的第二万字，把建筑空间句法与现代性批判框架串联起来。导师在批注里破天荒打了个勾。",
      "知网与Avery建筑索引里下载了两百篇英文文献，你把它们分类归档进Zotero，感觉自己的框架思维越发清晰。",
      "论文盲审的压力悬在头顶，你一遍遍校对图表引用与脚注格式，这是你在研究生阶段留下的最严密的方法论资产。",
    ],
  },
  {
    id: "portfolio",
    label: "重构跨界作品集",
    emoji: "🎨",
    description: "将建筑排版升级为科技与数字座舱美学，大幅提升审美直觉、文档与行业声望",
    effects: { visualTaste: 7, writingDepth: 4, reputation: 3, execution: 3, money: -6 },
    narratives: [
      "你把过往笨重的CAD平立剖重构为极具UI/UX美感的概念信息图，上传到Behance后获得了几个大厂设计总监的赞同。",
      "花钱买了最新的三维渲染贴图与科技字体库，把建筑空间推演改造成智能座舱交互原型，视觉冲击力拉满。",
      "你反复调试作品集PDF的色彩微调与网格系统，简历初筛的通过率肉眼可见地提升了。",
    ],
  },

  // ─── 图书馆 ───
  {
    id: "product",
    label: "自研产品PRD",
    emoji: "💡",
    description: "系统拆解大厂业务，撰写产品需求文档，提升逻辑推理、共情感知与跨职能拉通",
    effects: { logic: 6, empathy: 5, alignment: 5, structured: 5, mentorFavorability: -2, thesisScore: 2 },
    narratives: [
      "你读完了《用户体验要素》，开始觉得PRD和建筑图纸其实有点像——都是在帮别人建造一个他们说不清楚想要的东西。",
      "你把产品课和建筑课放在一起比较，发现空间动线分析和用户流程图可以用同一套语言描述。这让你安心了一些。",
      "你在图书馆写出了一份30页的AI空间交互PRD，从用户旅程到异常边界case推演严丝合缝。",
    ],
  },
  {
    id: "industry_research",
    label: "行研与商业建模",
    emoji: "📊",
    description: "专攻金融与咨询：宏观研报拆解、TAM市场空间测算与财务估值建模，行业研判核心",
    effects: { industryResearch: 8, structured: 6, logic: 5, commercial: 5, mentorFavorability: -2, thesisScore: 2 },
    narratives: [
      "你下载了50份券商与MBB行研报告，在Excel里一行行搭建DCF估值模型与敏感性分析表，看懂了产业资本的流向。",
      "自上而下推演新能源产业链与AI算力基建的市场空间（TAM/SAM/SOM），在咨询面试模拟中逻辑无懈可击。",
      "你发现商业模型的底层和建筑结构荷载计算一样严谨——没有数字支撑的方案，终究只是空中楼阁。",
    ],
  },
  {
    id: "code_learning",
    label: "刷算法与代码",
    emoji: "💻",
    description: "专攻技术美术TA与AI工程：从Python、数据结构与LeetCode破壁技术认知门槛",
    effects: { codeBasic: 9, logic: 6, fastLearning: 5, health: -4, selfDoubt: 2 },
    narratives: [
      "在LeetCode上刷完了前100道热题，指针、动态规划和二叉树在脑海里逐渐具象化为空间节点。",
      "自学了Python与三维Shader图形引擎API，写出了第一个自动化批量生成空间模型的脚本，成就感爆棚。",
      "面对Terminal终端里的一行行报错，你终于学会了像程序员一样用二分法排查Bug，不再对代码心存恐惧。",
    ],
  },
  {
    id: "data_analysis",
    label: "SQL与数据分析",
    emoji: "📈",
    description: "刷题掌握SQL、AB实验与指标异动分析，大幅增强数据分析与商业敏感度",
    effects: { dataSense: 8, structured: 5, commercial: 4, stress: -2 },
    narratives: [
      "写了整整一天的SQL窗口函数与多表JOIN，把几十万条模拟用户行为日志清洗得条理分明。",
      "拆解了电商与短视频大厂的留存漏斗与转化归因模型，你对大盘指标波动的归因敏感度大幅提升。",
      "用Tableau和Python绘制出了极具说服力的数据看板，面试官夸你'量化感觉比一般纯文科或设计生好太多'。",
    ],
  },
  {
    id: "ielts",
    label: "准备雅思",
    emoji: "📚",
    description: "全英文文献与口语冲刺，外语能力大幅提升，锁定外企科技与顶级外资门槛",
    effects: { english: 9, execution: 3, money: -6, stress: -3, mentorFavorability: -3 },
    narratives: [
      "你在图书馆背完了一整本红宝书，耳机里循环着BBC与Bloomberg播客，全英口语流利度稳步上升。",
      "模拟考成绩终于拿到了7.5，看着屏幕上的分数，你知道外企科技与外资投行的网申英语门槛已经稳稳跨过。",
      "练习全英文Case面试的即兴陈述，用英语自如地拆解商业战略，不再有词不达意的尴尬。",
    ],
  },

  // ─── 就业中心 ───
  {
    id: "internship",
    label: "投实习",
    emoji: "📮",
    description: "海投各赛道实习，与HR谈薪博弈，若面试通过将在个人简历中沉淀高含金量实战经历",
    effects: { expression: 4, negotiation: 5, fastLearning: 4, stress: -3, selfDoubt: 2, mentorFavorability: [-4, -2] },
    narratives: [
      "你在求职平台刷新了上百个岗位，精准投递了八份量身定制的简历，等待HR的面试邀约。",
      "与HR在电话里巧妙沟通每周到岗天数与远程打卡政策，在导师眼皮底下争取最大的实习自由度。",
      "通过了业务终面！你不仅拿到了大厂工牌，还把第一段高含金量的转行实战经历写进了简历中。",
    ],
  },
  {
    id: "mock_interview",
    label: "模拟群面演练",
    emoji: "🗣️",
    description: "高强度宝洁八大问与无领导小组讨论，大幅提升口头表达、跨职能拉通与自信心",
    effects: { expression: 7, alignment: 6, logic: 4, selfDoubt: -4, ageAnxiety: 2 },
    narratives: [
      "参加了跨校求职社团的群面模拟，你在讨论陷入僵局时主动站出来担任Timer和框架梳理者，获得全场最高分。",
      "对着镜子把'你为什么从建筑转行做产品'的故事讲了50遍，逻辑闭环，眼神坚定，不再有一丝心虚。",
      "在压力面试演练中顶住了面试官的三连追问，从容自如地给出量化拆解方案，自信心大幅建立。",
    ],
  },
  {
    id: "campus",
    label: "参加校招",
    emoji: "🏢",
    description: "踏入秋招宣讲会与终面战场，表达与人脉显著提升（研三学年开启）",
    effects: { expression: 6, network: 3, selfDoubt: -5, ageAnxiety: 4 },
    narratives: [
      "穿着正装穿梭在各大名企的秋招宣讲会，你清晰自信地向业务总监展示你的跨界作品集与实习成果。",
      "在终面环节与大厂VP相谈甚欢，你的建筑空间素养与严密商业逻辑给评委留下了极深印象。",
      "群面结束，多位跨专业竞争对手主动加你微信，你已经成长为求职场上面面俱到的成熟候选人。",
    ],
  },

  // ─── 咖啡馆 ───
  {
    id: "sidejob",
    label: "做副业",
    emoji: "💰",
    description: "接商业设计/行研外包赚生活费，副业到手约 ¥5,000，增强商业嗅觉与交付执行",
    effects: { money: 10, commercial: 5, execution: 4, health: -4, mentorFavorability: [-5, -2] },
    narratives: [
      "接了几个商业空间概念与PPT美化外包，约五千元生活费到账，有效缓解了下个季度的房租与经济压力。",
      "帮新消费初创品牌做了线下快闪店空间策划，对方爽快结清尾款，你的商业变现嗅觉进一步敏锐。",
      "在接单平台上你的交付好评率达到100%，不仅赚到了生活资金，还锻炼了端到端的商业交付能力。",
    ],
  },
  {
    id: "networking",
    label: "校友猎头局",
    emoji: "🤝",
    description: "请转行大厂/车企的学长学姐喝咖啡约 ¥2,500，撬动人脉资源、信息渠道与内部HC直推码",
    effects: { network: 8, infoChannels: 7, commercial: 4, money: -5 },
    narratives: [
      "约了在字节做商业化总监的同系师兄喝手冲，师兄不仅帮你内推了部门核心岗位，还透露了即将开放的HC。",
      "参加了科技行业青年校友聚会，加上了三位一线猎头的微信，掌握了市场上多个高薪岗位的真实薪酬底牌。",
      "在咖啡馆与车企智能座舱的资深专家畅聊三小时，对方对你的空间跨界背景非常认可，答应随时帮你内推。",
    ],
  },
  {
    id: "insider_intel",
    label: "潜水挖内推",
    emoji: "🔍",
    description: "深挖牛客、小红书与脉脉一手招聘情报，大幅提升信息渠道、风险偏好与跨界学习",
    effects: { infoChannels: 8, riskTolerance: 4, fastLearning: 4, ageAnxiety: 3 },
    narratives: [
      "潜水搜集了今年各大厂各部门的HC盘点与面试真题库，精准避开了几个正在裁员锁HC的边缘业务线。",
      "在脉脉和牛客上挖掘到了几个刚成立的AI应用早期团队招聘贴，第一时间内推投递，抢占信息差红利。",
      "掌握了各家公司的暗线薪资范围与面试偏好风格，在求职信息对称性上彻底占据了主动权。",
    ],
  },

  // ─── 宿舍 ───
  {
    id: "fitness",
    label: "健身长跑",
    emoji: "🏃",
    description: "规律作息、长跑与力量训练，大幅恢复身体健康与心理抗压，有效驱散焦虑",
    effects: { health: 12, stress: 5, ageAnxiety: -6, selfDoubt: -2 },
    narratives: [
      "在操场刷了五公里夜跑，大汗淋漓地冲了个热水澡，久坐改图带来的腰背酸痛得到了明显舒缓。",
      "坚持早睡早起与力量训练，体脂率下降，精力和气色焕然一新，抗疲劳与高压承重能力大幅提升。",
      "运动多巴胺有效冲刷掉了连日来的内耗与同辈焦虑，你发现自己的头脑变得格外清醒从容。",
    ],
  },
  {
    id: "slack",
    label: "彻底摆烂",
    emoji: "🛋️",
    description: "彻底躺平一学期休整回血，心理抗压大幅回复，自我怀疑与同辈焦虑瞬间清空",
    effects: { stress: 10, selfDoubt: -5, ageAnxiety: -10, arch: -2, logic: -2, structured: -2, mentorFavorability: [-5, -2] },
    narratives: [
      "关掉所有微信群消息，睡到自然醒，追完了两部高分美剧，让紧绷了几个月的神经彻底松弛下来。",
      "告诉自己这叫'战略性休整'。在宿舍放空发呆一整周，精神承重墙得到了深度的修养与回血。",
      "吃了一顿热气腾腾的火锅，不再去想任何求职与图纸的烦心事，虽然技能有些许生锈，但内心重归平静。",
    ],
  },
  {
    id: "gifts",
    label: "送礼献殷勤",
    emoji: "🎁",
    description: "花约 ¥5,000 给导师送特产或小礼物，大幅拉升导师认可度，为后续请假实习铺路",
    effects: { money: -10, ageAnxiety: [-8, -5], selfDoubt: [-5, -2], mentorFavorability: 6 },
    narratives: [
      "给导师带了一盒家乡的特产新茶，导师笑着收下了，后续在课题组里对你的态度明显宽容温和了许多。",
      "趁着教师节给导师送了定制学术纪念品，导师在组会上对你的期中进展给予了公开表扬。",
      "请导师在校外安静的茶室坐了坐，虚心请教并汇报近况，导师好感度稳步提升，不再阻挠你外出探索。",
    ],
  },
];

// ================================================================
// SECTION 4: 随机事件（44条）
// ================================================================

const EVENTS: GameEvent[] = [
  {
    id: "e01", title: "导师深夜发错暧昧微信",
    description: "凌晨一点十七分，手机连续震动。你迷迷糊糊点开，导师发来一条 60 秒语音：“宝贝我真知道错了，今晚真没跟李院长去洗脚，求求你开门让我进屋睡沙发吧……”五秒后消息被火速撤回，紧接着弹出冷冰冰的八个字：“明天早上九点交初稿。”",
    effects: { stress: 4, selfDoubt: -4, mentorFavorability: 4 },
    type: "positive",
  },
  {
    id: "e02", title: "同门拿到字节实习",
    description: "同门在群里发了一张字节跳动产品实习的offer截图，配文‘终于上岸了’，后面跟着二十个‘牛啊’。你盯着那张图看了很久，放大、缩小、再放大，试图从那些像素里找到一点自己未来的形状。你点了一个赞，然后关掉微信，继续改那张改了八遍的平面图。CAD里那个房间的尺寸是3.6米×4.2米，你不知道谁会在里面生活，就像你不知道三个月后的自己在哪个工位里生活。",
    effects: { selfDoubt: 8, ageAnxiety: 5 },
    type: "negative",
  },
  {
    id: "e03", title: "面试官让你用公厕拆解漏斗",
    description: "面试官推了推眼镜冷笑：“你学建筑的懂什么互联网漏斗转化？你说你懂空间，那你现场给我用‘高铁站男公厕与女公厕动线设计’，解释一下电商如何提高付费转化率！”",
    effects: { logic: 6, expression: 6, selfDoubt: -6 },
    type: "positive",
  },
  {
    id: "e04", title: "论文查重98%像甄嬛传华妃台词",
    description: "知网最新 AIGC 查重报告弹出来：重复率 98%！你点开标红详情，系统不仅判定你是 AI 生成，还提示你的文献综述大面积抄袭了《甄嬛传》华妃赐一丈红和安陵容制香的台词。导师当场把你叫到办公室拍桌咆哮：“你给我解释一下，为什么‘贱人就是矫情’会出现在中国近代木构建筑剪力墙受力分析的第三章里？！”",
    effects: { expression: 6, thesisScore: -5, stress: -4 },
    type: "negative",
  },
  {
    id: "e05", title: "研九地缚灵学长现身",
    description: "凌晨三点你在教研室通宵改图，头顶的矿棉板天花板突然掉下一包卫龙辣条。紧接着一个披头散发、戴着厚底眼镜的男子倒挂下来：“师弟，借个打火机。”他是传说中延毕到研九的“实验室地缚灵老仙尊”，平时睡在通风管道，靠给全系代跑能耗仿真维持生计。他递给你一本手抄的《建筑系防猝死修仙逃生秘笈》。",
    effects: { ageAnxiety: -5, stress: 5, arch: 4 },
    type: "positive",
  },
  {
    id: "e06", title: "HR拒信误发内部备注",
    description: "收到第十八封拒信，点开邮件发现HR误把面试官内部打分表当附件发过来了。只见初评栏赫然写着：“专业能力S级，但五官神似我劈腿前男友，看着来气，建议挂掉。”",
    effects: { expression: 6, selfDoubt: -6, stress: 5 },
    type: "positive",
  },
  {
    id: "e07", title: "凌晨两点半导师在群里突然发癫",
    description: "凌晨 02:30，你刚关掉 CAD 准备入土安详，群里突然弹出导师的催命弹窗：“小曹，轴线比例不对，明早九点前给我新版。”你连轴转了三天、大脑彻底烧糊涂，怒从心头起，手滑切错小号在全组大群直接甩出一张【华妃赐一丈红.jpg】，并配文：“老登，你真当本宫是永动机啊？！”群里三十多号同门瞬间集体装死，死寂得能听见心跳声。你吓得魂飞魄散正要狂点撤回，导师突然缓缓回了一张【甄嬛给皇上下毒.jpg】：“朕看你精神头挺足，明早顺便把三套沿街立面展开图也一并出了。”",
    effects: { stress: -6, mentorFavorability: 6, expression: 6 },
    type: "positive",
  },
  {
    id: "e08", title: "导师接玄学私活让你画符",
    description: "导师神秘兮兮把你叫进办公室，反锁了门。甲方是个极度迷信的煤老板，要求把售楼处设计成“九龙夺嫡聚财阵”。导师把任务交给你：“柱网必须按九宫八卦排，大门要避开老板的本命太岁，主梁底下要埋朱砂。另外……你顺便用 CAD 画个正楷五雷镇宅符，图层名字叫‘辟邪’。”",
    effects: { money: 8, arch: 4, stress: -4 },
    type: "negative",
  },
  {
    id: "e09", title: "JD写着'优先985'",
    description: "秋招季的第一天，你满怀希望地打开招聘网站，却发现所有心仪的岗位JD上都刺眼地标注着'985优先'。你的手指在鼠标上停顿了足足十秒，仿佛那四个字符是某种无法逾越的审判。你想起七年前高考放榜的那个下午，父母眼中一闪而过的失望，如今化作屏幕上一行冰冷的文字。你关掉页面，房间里只剩下显示器微弱的光映在你脸上，像一场无声的葬礼。",
    effects: { selfDoubt: 6, ageAnxiety: 4 },
    type: "negative",
  },
  {
    id: "e10", title: "同台竞争的硅谷海归深夜破防求救",
    description: "硅谷回来的海归精英突然在 LinkedIn 上通过了你的好友申请。你严阵以待以为他是来刺探敌情的，结果电话一接通，对面在急诊室走廊哭得撕心裂肺：“兄弟！国内大厂到底在说什么鸟语？什么‘引爆点对齐颗粒度打穿心智赋能抓手’？！昨晚二面总监拉我去喝了两斤酱香型白酒让我当众表忠心，我胃穿孔刚缝完针出来！我听说你们建筑系只要通宵画图不用陪酒？求求你教我画 CAD 吧，我把大厂题库全给你，我要去你们设计院画图！”",
    effects: { selfDoubt: -8, network: 6, infoChannels: 6 },
    condition: ({ isOverseas }) => !isOverseas,
    type: "positive",
  },
  {
    id: "e11", title: "HR痛哭电话通知部门被端",
    description: "苦等三周，你终于接到了大厂HR的电话。对面声音颤抖、带着哭腔在厕所压低声音：“同学……千万别来！我们整个业务线今晚被老板一锅端了，我现在正蹲在马桶上一边哭一边给你打电话，你也快跑吧！”",
    effects: { stress: 8, selfDoubt: -5, logic: 4 },
    type: "positive",
  },
  {
    id: "e12", title: "住烂尾楼当上废土城寨大统领",
    description: "实习月薪不够交房租，你凭借过硬的建筑力学和管综知识，搬进了一栋封顶停工的烂尾楼，自制了太阳能供电与雨水收集系统。结果引来十几个同样交不起房租的年轻实习生投奔，一致推选你为“赛博废土城寨大统领”！",
    effects: { arch: 8, network: 8, money: 10 },
    type: "positive",
  },
  {
    id: "e13", title: "大厂电梯偶遇兼职顾问的导师",
    description: "导师严禁外出实习，你谎称“重度神经衰弱需回老家静养一个月”，转头溜进大厂当产品实习生。入职第一天早高峰挤进 VIP 电梯，门一开——导师端着星巴克超大杯、胸前挂着“特聘高级战略顾问”的工牌站在你正前方。两人在狭窄的电梯里四目相对，空气瞬间凝固成混凝土。",
    effects: { network: 8, stress: 5, mentorFavorability: -3 },
    type: "positive",
  },
  {
    id: "e14", title: "妈妈相亲角举牌引爆教研室",
    description: "你妈在人民公园相亲角挂出你的硬核招牌：“985建筑硕士/脾气极好/天天通宵抗压强/无不良嗜好”。结果被逛公园的导师夫人一眼相中，硬要介绍给自己年薪百万的大厂高管女儿。第二天你进教研室，导师看你的眼神充满了惊恐、防备与欲言又止的敬畏。",
    effects: { mentorFavorability: 6, ageAnxiety: -6, selfDoubt: -4 },
    type: "positive",
  },
  {
    id: "e15", title: "设计院朋友圈",
    description: "深夜刷朋友圈，看到前辈晒了一张凌晨三点在设计院工位的照片——屏幕上是密密麻麻的施工图，旁边摆着一杯冷掉的咖啡。配文：'用青春换作品。'点赞列表里全是设计院的同事，一个个熟悉的头像像是一场无声的集体献祭。你盯着那张照片看了很久，突然想起本科时老师说的'建筑是凝固的音乐'，现在你只觉得，那音乐听起来像是熬夜后心脏不规律的跳动声。你点了赞，然后关掉手机，继续改你的产品原型图。",
    effects: { selfDoubt: 5, arch: 3 },
    type: "negative",
  },
  {
    id: "e16", title: "雅思口语考官竟是昨晚主播",
    description: "进考场一抬头，外国考官摘下墨镜，端详了你的准考证两秒，嘴角勾起一抹玩味的笑：“‘夜雨寒蝉2002’？昨晚在我直播间刷了五个嘉年华点我跳科目三，今天怎么在考场装正经了？Now, please describe your favorite TikTok live streamer in English.”",
    effects: { english: 4, stress: -4, selfDoubt: -3 },
    condition: ({ stats }) => stats.english < 65,
    type: "positive",
  },
  {
    id: "e17", title: "认识转行学长",
    description: "在转行交流群里，你鼓起勇气加了一个已经成功转产品的学长。他毕业于同济，现在在网易做PM。通过好友验证后，他第一句话是：'建筑转产品？我懂。'然后发来一份整理好的备考资料，足足有3个G。你点开文件夹，看到里面分门别类地写着'产品方法论''面试真题''建筑思维迁移案例'。你盯着屏幕，突然鼻子一酸——这是你转行以来第一次，感觉有人真正理解你走过的每一步荆棘。",
    effects: { network: 8, logic: 3, selfDoubt: -6 },
    type: "positive",
  },
  {
    id: "e18", title: "线下产品沙龙",
    description: "你参加了一个线下产品沙龙，场地不大，但挤满了人。你鼓起勇气和三个互联网从业者聊天，其中一个居然是你上次面试官的前同事。你们交换了五张名片，你的手指有些颤抖——那些小小的卡片握在手里，沉甸甸的，像是握住了某种可能性。散场时，你站在地铁口，看着城市的霓虹灯，第一次感觉自己像一个可以有选择的人，而不是被选择的对象。",
    effects: { network: 10, expression: 4, selfDoubt: -4 },
    type: "positive",
  },
  {
    id: "e19", title: "知乎热帖",
    description: "深夜，知乎推送了一条热帖：'建筑生转行失败，现在35岁失业在家'。你鬼使神差地点进去，把楼主三千字的自述看了三遍，又把所有高赞评论都读了一遍。评论区像一面照妖镜，映出无数个可能的你——有人转行产品三年被裁，有人考公失败，有人创业负债。最扎心的一条评论是：'这不是个例，这是我们这代建筑生的集体命运。'你关掉页面，房间里一片漆黑，只有手机屏幕的光映在你脸上，像在审判一个还未发生的未来。",
    effects: { ageAnxiety: 12, selfDoubt: 8 },
    type: "negative",
  },
  {
    id: "e20", title: "竞品分析全组分享",
    description: "你做的竞品分析PPT被实习导师拿去在全组分享。三十多人的会议室里，他指着你的逻辑框架说：'这个结构很清晰，大家可以学习一下。'你坐在后排，手指紧紧攥着衣角，感受到一种陌生的、安静的骄傲——这是你转行以来第一次，不是因为'建筑背景'被特殊看待，而是单纯因为'做得好'被认可。散会后，有同事过来问你：'你是学建筑的？这思维太产品了。'你笑了笑，心里某个紧绷了很久的弦，突然松了一点点。",
    effects: { logic: 5, expression: 6, selfDoubt: -8, network: 3 },
    type: "positive",
  },
  {
    id: "e21", title: "导师上恋综当男嘉宾被抓包",
    description: "导师已经两周不回微信，论文停滞。你以为他在国外闭关学术，周五晚上在宿舍吃螺蛳粉看热播恋综《心动的信号》，镜头一转——导师西装革履、油头粉面，作为“4号成熟男嘉宾”深情告白：“我平时生活极具仪式感，对学生像春天般温暖，从不让他们加班……”",
    effects: { selfDoubt: -5, stress: 5, expression: 4 },
    type: "positive",
  },
  {
    id: "e22", title: "开题现场导师与死敌当场互撕",
    description: "你的开题答辩刚讲到第三页，外请的评审老教授突然摔了茶杯：“放屁！这种学术垃圾是谁指导出来的？！”导师当场拍桌站起：“张建国！你三十年前抢我初恋，二十年前抄我国家社科，今天还想卡我学生？！”两人在讲台上扭打撕扯，其他老师在旁边吃瓜拉偏架，甚至塞给你半个西瓜。",
    effects: { thesisScore: 8, stress: 4, selfDoubt: -6 },
    type: "positive",
  },
  {
    id: "e23", title: "老中医把脉直呼午夜僵尸脉",
    description: "连熬两个月后你去校医院体检。白胡子老中医搭上你手腕，足足闭眼把脉了五分钟，随后倒吸一口凉气，把门外七个实习生全叫进来看：“快来看典型病例！这小伙子脉象浮而不沉，肝硬得能防弹，胃里全是速溶咖啡与冷面条的沉淀物！这是典型的‘午夜改图尸化脉’！小伙子，你再熬三天，头七就得改在答辩那天了！”",
    effects: { stress: 8, selfDoubt: -4, ageAnxiety: -5 },
    type: "positive",
  },
  {
    id: "e24", title: "大厂PM学长的深夜“一对一辅导”",
    description: "大厂资深 PM 学长主动加了你微信，约了深夜腾讯会议给你做“一对一简历深度精修与模拟面试”。原本以为是严肃的行业业务交流，结果视频聊着聊着，学长的眼神越来越拉丝，声音也低沉温柔了起来：“你的线条轮廓就像柯布西耶的萨伏伊别墅一样赏心悦目……这种建筑生特有的性感结构感，真让人移不开眼。”辅导结束时，学长发来私人定位：“下周来大厂园区找我，我亲自带你体验‘高并发心跳加速’，我的专属工牌可以借你挂一整天 😉。”你关掉会议，看着镜子脸红心跳的同时突然顿悟——原来这六年建筑学真没白学，不仅能当简历优势，关键时刻还能当“高级钓系武器”！",
    effects: { expression: 8, logic: 6, network: 8, selfDoubt: -10 },
    type: "positive",
  },
  {
    id: "e25", title: "毕业晚会",
    description: "建筑学院毕业晚会，你看着同学们情绪各不相同，有人说'终于出去了，老娘等这一天等得好苦啊！！！'，有人说'还会再见吗?燕子，再见的时候你要幸福，好不好，燕子，你要开心，你要幸福，好不好，开心啊，幸福。你的世界没有我了，没关系，你要自己幸福。燕子、燕子、燕子，没有你我怎么活呀……'。你站在人群边缘，不确定自己属于哪一种人。",
    effects: { selfDoubt: 5, arch: 3 },
    condition: ({ semester }) => semester >= 5,
    type: "negative",
  },
  {
    id: "e26", title: "拿到事务所实习",
    description: "你同时拿到了OMA和Zaha Hadid建筑事务所的暑期实习，虽然不是目标方向，但能够走进那个你未来无数次向往的办公室，你还是有点激动。阳光从高窗洒下来，照在那些模型和图纸上，你觉得这才是你想象中的建筑。带你的建筑师说：‘你的空间感很好。’你笑了，心想：终于有人说我好了。",
    effects: { arch: 8, money: 6, network: 4 },
    type: "positive",
  },
  {
    id: "e27", title: "改版方案全场最高分",
    description: "你做的APP改版方案在实习汇报上拿了全场最高分。大家鼓掌的时候，你突然想到，这大概是你第一次因为一个屏幕里的东西被肯定。散会后有人问你：‘你之前学建筑的？怎么想到做这个？’你说：‘可能因为建筑太慢了，我想做点快的东西。’",
    effects: { logic: 6, expression: 8, selfDoubt: -12 },
    type: "positive",
  },
  {
    id: "e28", title: "战友回归建筑",
    description: "转行群里一个认识半年的战友突然宣布：‘想清楚了，还是回建筑吧。’他说自己不适合互联网的节奏，还是喜欢画图的感觉。你盯着他的消息，感觉一种不明来源的恐惧悄悄放大。你想起他之前和你一样，每天在群里打卡学产品。现在他退出了，你还在群里。",
    effects: { selfDoubt: 10, ageAnxiety: 6 },
    type: "negative",
  },
  {
    id: "e29", title: "互联网裁员新闻",
    description: "看到新闻：某大厂宣布校招缩减40%，优化部分业务线。评论区里有应届生问：'那我们怎么办？'置顶的回复说：'先活着再说。'",
    effects: { ageAnxiety: 10, selfDoubt: 6 },
    type: "negative",
  },
  {
    id: "e30", title: "家里表示支持",
    description: "爸妈说：'不管你去哪，我们支持你，别给自己太大压力。'你挂掉电话，在门口站了一会儿，感觉有什么东西松动了，但不知道是好是坏。",
    effects: { selfDoubt: -10, ageAnxiety: -5, stress: 8 },
    type: "positive",
  },
  {
    id: "e31", title: "失眠连续一周",
    description: "连续一周，你每天睡眠不足五小时。闭上眼睛，不是梦见在改图，就是在一个没有尽头的走廊里找一扇永远打不开的门。早上醒来，镜子里的人眼眶深陷，眼睛里布满了红血丝，像一张被过度渲染的效果图。你想起本科时老师说'建筑是时间的艺术'，现在你觉得，时间正在用最残酷的方式雕刻你——不是用灵感，而是用失眠、焦虑和一个个熬不到头的深夜。",
    effects: { stress: -10, selfDoubt: 5, ageAnxiety: 3 },
    type: "negative",
  },
  {
    id: "e32", title: "GPA不达标",
    description: "你偶然发现自己的均绩只有3.2，而心仪的大厂要求3.5以上。你重新看了一遍成绩单，把每一门课的分数都记在纸上，像是在进行某种考古挖掘——试图从这些数字里找到自己为何沦落至此的证据。你发现，那些得了A的建筑设计课，现在对你转行毫无帮助；而那些勉强及格的编程课，却是你此刻最需要的。你盯着那张纸，感觉它像一份判决书，宣告你过去六年的努力方向全是错的。",
    effects: { selfDoubt: 8, ageAnxiety: 4 },
    type: "negative",
  },
  {
    id: "e33", title: "Hackathon二等奖",
    description: "连续48小时的Hackathon结束后，你和两个CS同学一起站在领奖台上，聚光灯刺得你睁不开眼。当主持人宣布你们获得二等奖时，你身边的同学兴奋地撞了撞你的肩膀，低声说：'你那用户旅程图画得比我们所有人都好太多了，简直像在解构一座建筑。'你看着屏幕上自己画的那些线条，突然意识到这可能是你六年来第一次，不是因为'建筑'被质疑，而是因为'建筑'被赞美。掌声中，你感觉眼眶有点发热，不知道是因为熬夜，还是因为某种迟来的肯定。",
    effects: { logic: 8, network: 7, expression: 5, selfDoubt: -7 },
    type: "positive",
  },
  {
    id: "e34", title: "HR嫌缺乏互联网经验",
    description: "面试间里，HR翻看着你的简历，手指在'建筑学硕士'那一行停留了足足五秒。她抬起头，露出职业化的微笑：'你的背景挺有意思，但我们这个岗位更需要有互联网实操经验的。'你鼓起勇气追问：'您觉得什么样算互联网经验？'她愣了一下，眼神飘向窗外，仿佛在寻找一个不存在的定义，最后轻声说：'就是比较实际的那种。'那一刻你明白了，'实际'两个字像一道无形的墙，把你和那个世界隔开。你点点头，说了声谢谢，走出会议室时，感觉自己的六年青春像一张被揉皱的草图纸，上面写满了'不实际'。",
    effects: { selfDoubt: 8, expression: -2 },
    type: "negative",
  },
  {
    id: "e35", title: "转行分析文章爆了",
    description: "深夜，你将自己对建筑行业转型困境的思考写成文章，点击了发布。三天后，你打开平台，发现那篇文章被转发了上千次，评论区挤满了建筑生的留言：'终于有人把这件事说清楚了'、'每一个字都在写我'、'这是我们这代人的集体困境'。私信框里闪烁着二十几条未读消息，有人向你倾诉自己的迷茫，有人问你该怎么办。你看着那些陌生的头像，突然感到一种沉重的责任——你不仅写出了他们的痛苦，也点燃了他们微弱的希望。你关掉页面，坐在黑暗里，第一次意识到，你的文字可以成为别人的光，但你自己，却还在黑暗中摸索出路。",
    effects: { expression: 8, network: 8, selfDoubt: -8 },
    type: "positive",
  },
  {
    id: "e36", title: "误入全系博导私密吐槽吃瓜群",
    description: "组会跟导师吵架后，导师本想在微信把你踢出大群，结果老花眼手滑，误把你拉进了全院博导的私密小群《清华同济不如咱们会画大饼》。群里十几个平时道貌岸然的大牛教授正在发沙雕表情包疯狂吐槽学院领导、互撕国家基金内幕，甚至在打赌院长什么时候换第三任夫人！",
    effects: { network: 12, selfDoubt: -8, stress: 6 },
    type: "positive",
  },
  {
    id: "e37", title: "HR环节被卡学历背景",
    description: "你熬过了五轮笔试和业务面，最后一轮面试官甚至和你聊了半小时建筑与产品的哲学。当你以为终于要上岸时，HR的邮件像一盆冰水浇下来：'综合评估后，认为您的学术背景与该岗位目前的需求存在差距。'你盯着那行字，反复咀嚼每一个词——'学术背景'、'需求'、'差距'。你突然笑了，笑得有些凄凉，原来'建筑'两个字，在这句话里连出现的资格都没有，它被优雅地包裹在'学术背景'这个温柔的棺木里，埋葬了你所有的努力。你关掉邮箱，窗外的城市灯火辉煌，却没有一盏灯为你而亮。",
    effects: { selfDoubt: 12, ageAnxiety: 6 },
    type: "negative",
  },
  {
    id: "e38", title: "外企学姐复盘",
    description: "咖啡厅里，学姐轻轻搅动着拿铁，目光锐利地看着你：'我知道你在想什么——你觉得那六年建筑学是浪费，是包袱。但你知道吗？在我眼里，那是你最锋利的武器。'她顿了顿，'问题是你还没学会怎么讲这个故事。'她的话像一把钥匙，突然打开了你心里某个锈死的锁。你看着窗外行色匆匆的人群，第一次意识到，也许你需要的不是抛弃过去，而是重新定义它。咖啡凉了，但你的手心却开始发热。",
    effects: { expression: 6, logic: 5, english: 4, network: 7, selfDoubt: -12 },
    condition: ({ stats }) => stats.english >= 45,
    type: "positive",
  },
  {
    id: "e39", title: "错过暑期实习却被老总当成扫地僧",
    description: "你在教研室熬了一整个暑假改完图纸，一查日历发现所有大厂暑期实习全截止了。你万念俱灰下楼倒垃圾，在园区花坛边顺手帮一位迷路的白发老头修好了他掉链子的老八四自行车，还用建筑空间流线给他画了张抄近道地图。老头拍了拍你的肩膀：“小伙子手艺不错，明天来科技大厦总部顶层直接找我。”",
    effects: { network: 10, selfDoubt: -8, money: 8 },
    type: "positive",
  },
  {
    id: "e40", title: "全组转型Web3赛博阴宅冥界规划",
    description: "组会上导师满眼狂热：“传统砖瓦建筑已经彻底过时了！从今天起，我们组全面进军‘Web3 赛博墓地与数字冥界规划’，申报国家万亿级数字阴间新基建项目！你们每个人这学期给我用虚幻引擎设计三套带 NFT 产权的赛博祖坟，要能扫码上香、支持区块链功德扣费！”",
    effects: { money: 10, logic: 6, stress: 4 },
    type: "positive",
  },
  {
    id: "e41", title: "收到第一个面试通知",
    description: "邮箱里终于弹出了一封面试通知，虽然只是一家名不见经传的小公司，但你的心跳还是漏了一拍。那天晚上，你久违地睡了一个好觉，没有梦见改图，没有梦见面试官质疑的脸。你梦见自己走进了一个明亮的办公室，里面的人都微笑着朝你点头，仿佛你本就属于那里。醒来时，天还没亮，你盯着天花板，第一次允许自己相信，也许这条漫长的隧道，终于能看到一点点光了，哪怕那光还很微弱，还很遥远。",
    effects: { selfDoubt: -8, expression: 4 },
    type: "positive",
  },
  {
    id: "e42", title: "非CS转行大厂破局分享会",
    description: "教室里气氛热烈到了顶点，台上主讲人正在黑板上狂画“转行大厂思维导图”，激情高呼：“今晚加入我的内推VIP特训营，保底年薪四十万！”台下百来号画图画到精神恍惚的建筑生激动得两眼放光，正纷纷掏出手机准备扫码转账。突然教室后门被一脚踹开，你们系主任带着两个保卫处大爷气喘吁吁冲了进来：“抓的就是你！研七还没开题，天天在各个学院串堂卖课！你上周在土木学院卖‘转行跨境电商’，今天又来建筑学院忽悠同门！”全场瞬间从狂热求职变前排吃瓜，大家一边看学长被架走，一边手脚麻利地把讲台上的免费赞助奶茶和茶歇一扫而空。",
    effects: { network: 6, expression: 5, selfDoubt: -4 },
    type: "positive",
  },
  {
    id: "e43", title: "室友搞赛博风水月入十万劝入伙",
    description: "室友一脚踢开宿舍门，把两打百元大钞摔在桌上。原来他把你画废的二十张建筑平面图喂给了 DeepSeek，包装成“AI 赛博八宅风水大模型”，在某宝单次算命收费 648，这周爆单了。他搂住你脖子：“兄弟，画什么逼施工图！你负责出图，我负责念咒，咱们是‘科技道教’独角兽公司！”",
    effects: { money: 10, logic: 4, selfDoubt: -5 },
    type: "positive",
  },
  {
    id: "e44", title: "海归竞争加剧",
    description: "秋招季，你发现竞争者的名单里突然多了许多陌生的名字——他们毕业于常春藤，在硅谷实习过，LinkedIn主页上是流利的英文和光鲜的项目。更扎心的是，你收藏的岗位JD上，'海外背景优先'像一条无形的分界线，把你和他们隔开。你刷新着招聘网站，看着那些你连发音都读不准的学校名字，突然感到一种全球化的残酷：当你在熬夜改图的时候，他们正在加州阳光下讨论算法；当你终于鼓起勇气投简历的时候，他们已经成为HR眼中的'国际人才'。你关掉页面，窗外的城市依旧喧嚣，但你感觉自己的战场，正在被看不见的对手无限扩大。",
    effects: { selfDoubt: 6, ageAnxiety: 5 },
    condition: ({ isOverseas }) => isOverseas,
    type: "negative",
  },
  {
    id: "e53", title: "改图改到第 18 版被打回",
    description: "你抱着咖啡罐在 CAD 前熬了七个通宵，从轴线到材质改了 18 版，连快捷键都快磨秃了键盘。把文件发给导师后，等了三个小时收到回复：“还是第一版有感觉，你这几天有点画歪了。” 你点开第一版文件，发现和最终版的区别不过是窗洞偏移了 50mm—— 那是你为了 “优化” 熬夜改掉的第一个细节。窗外天又亮了，你突然觉得，这几天的睡眠和咖啡，都像 CAD 里被删掉的辅助线，毫无意义。",
    effects: { stress: -10, selfDoubt: 8, arch: 2 },
    type: "negative",
  },
  {
    id: "e54", title: "设计院实习月薪 800并要求通宵",
    description: "入职前 HR 说 “建筑行业看重积累”，你没多想就签了实习协议，直到发薪日看到银行卡里 800 块才懵了 —— 连合租的房租都不够。更离谱的是，总工下班前甩来一套施工图：“今晚必须画完，明早甲方要审图。” 你在空无一人的办公室泡了三桶泡面，凌晨五点提交文件时，发现打卡记录显示你已经连续工作 16 小时。同事路过你的工位，扔给你一瓶功能饮料：“习惯就好，我们都是这么过来的。” 你握着那瓶饮料，突然明白 “积累” 原来是用廉价劳动力换经验。",
    effects: { money: -5, stress: -10, ageAnxiety: 5 },
    type: "negative",
  },
  {
    id: "e55", title: "半夜怒砸墙壁爆红成建筑顶流",
    description: "隔壁租了个跳舞发癫网红，每天凌晨两点狂暴摇花手。在 CAD 崩溃第十次后，你忍无可忍用直角尺疯狂砸墙怒吼：“别摇了！老子梁截面算错三回了！！”声音通过薄板墙完整传进他十万人的直播间。直播间瞬间刷屏“心疼隔壁土木哥”，全网网友当场给你怒刷 50 个火箭求你连麦在线改图。",
    effects: { network: 10, money: 10, expression: 5 },
    type: "positive",
  },
  {
    id: "e56", title: "吃到了学妹保研的瓜",
    description: "深夜，本科的建筑系群里炸开了锅，有人匿名爆料：某同学为了保研，私下跟老师发生了不正当关系，还让院长修改了当年的保研加分细则，将另一位高分同学的竞赛获奖全部剔除在列。聊天记录里的截图、录音，把 “学术公平” 撕得稀碎。你看着屏幕，突然想起自己当年保研时，花尽心思算别人的成绩和加分，为了一篇论文熬了无数个夜，而有人却用捷径轻松拿到了入场券。群里的讨论越来越激烈，有人愤怒，有人沉默，你关掉手机，躺在床上翻来覆去 —— 原来从升学开始，建筑行业的 “卷” 就带着不为人知的勾心斗角，而你，也是这场博弈里幸存的普通人。",
    effects: { selfDoubt: 5, ageAnxiety: 3, stress: -3 },
    type: "negative",
  },
  {
    id: "e57", title: "论文被《建筑学报》录用",
    description: "你随手投给《建筑学报》的课程论文，在你已经背完半本产品经理面试题库时，收到了录用通知。邮件里编辑的评语写着 “研究视角新颖，兼具理论与实践价值”，导师也特意找你：“这篇论文能帮你申请博士，或者进设计院核心研发岗。” 你翻开那篇论文，里面的每一个公式、每一张分析图，都是你当年在图书馆泡了两个月的成果。转行的焦虑还在，但手里的录用通知像一块磁石 —— 你突然犹豫了，那些改图的深夜、查资料的清晨，难道真的要因为 “行业下行” 就放弃？建筑生的执念，在这一刻突然翻涌上来。",
    effects: { arch: 10, selfDoubt: -5, stress: 5, ageAnxiety: -3, thesisScore: 12 },
    type: "positive",
  },
  {
    id: "e58", title: "设计院Mentor 让转回工资",
    description: "你的月薪只有1000，但发薪日你收到银行到账提醒，3000 块的金额让你以为财务发错了。刚想询问，mentor 私下找你：“这是给你的补贴，你转 1000 回我微信。” 见你愣住，他补充道：“公司账上只能按 1000 发，多的 2000 走私下，你我都划算 —— 不然扣完税，你到手也没多少。” 你看着聊天记录里的 “划算”，突然明白这是行业里默认的 “避税操作”。转完钱后，你看着银行卡里的 2000 块，心里五味杂陈：既庆幸多了一笔收入，又觉得这种 “暗箱操作”，像一根细小的刺，扎在 “职场正规” 的认知里。",
    effects: { money: 10, stress: -3, selfDoubt: 3 },
    type: "negative",
  },
  {
    id: "e59", title: "设计课老师离谱安排",
    description: "选课的时候你以为研究生“建筑设计” 是门轻松的课，没想到老师的时间安排离谱到让人崩溃：整个学期 16 周，老师除了第一节课讲了下课题，其余时间便不见了踪影，你和同学天天摸鱼，以为这门课就这么混过去了。寒假回家的前一天，老师突然发通知：“课题需要深化，所有人留在学校加班，正月十五前提交最终方案。” 你看着车票退改界面的手续费，想起父母已经备好的年夜饭，委屈又无奈。更气的是，留校期间老师全程不在校，只偶尔在群里发一句 “进度加快”—— 原来所谓的 “课程任务”，不过是他用来完成自己项目的免费劳动力。",
    effects: { stress: -12, arch: -2, money: -3 },
    type: "negative",
  },
  {
    id: "e60", title: "OR 系统抄往届图",
    description: "设计课 deadline 只剩两天，你实在没灵感，抱着侥幸心理登上学校的 OR 系统，下载了一套五年前的往届优秀图纸，改了改方案名称和局部细节就提交了。答辩时你紧张得手心冒汗，生怕被老师发现。没想到评委老师频频点头，主评老师说：“这个方案的空间逻辑和节点设计很成熟，比同期同学的作品更有落地性。” 最终你拿到了课程最高分，同学还来问你 “灵感来源”。你握着成绩单，又惊又喜 —— 原来往届前辈的智慧，居然成了你的 “救命稻草”，而这场 “意外的成功”，也让你对 “设计创新” 有了更复杂的理解。",
    effects: { arch: 5, logic: 3, stress: 5, selfDoubt: -3 },
    type: "positive",
  },
  {
    id: "e61", title: "研究建筑师转行的论文被《建筑师》录用，风向变了",
    description: "你花了半年时间调研 200 位建筑师转行案例，熬夜整理数据、分析转行路径，写下的《行业转型背景下建筑师跨领域就业现状与发展研究》，本是课程论文的延伸，没想到真的收到了《建筑学报》的录用通知。邮件里编辑特意备注：“你的研究填补了行业空白，现在转行不再是‘异类选择’，而是值得关注的行业趋势。” 导师看到通知后，一改之前 “转行就是浪费专业” 的态度，主动说：“这个方向有价值，我帮你联系行业论坛分享。” 你翻着论文里那些转行前辈的故事，突然觉得自己的坚持有了意义 —— 曾经被质疑 “不务正业” 的研究，如今成了被核心期刊认可的议题，建筑生转行的风，终于吹向了被理解、被正视的方向，所有的熬夜和调研，都成了最值得的铺垫。",
    effects: { arch: 8, selfDoubt: -10, network: 5, thesisScore: 14 },
    type: "positive",
  },
  {
    id: "e62", title: "那艺娜演唱会，我是个坚强的笨女人",
    description: "抢了半个月的票，终于站在那艺娜演唱会的现场。当熟悉的旋律响起，她唱到 “我是个坚强的笨女人，我是个勇敢的笨女人” 时，舞台灯光照亮全场，你突然红了眼眶。这阵子改图改到崩溃、投简历石沉大海、转行被质疑 “不切实际” 的委屈，在歌词里找到了共鸣。你跟着全场一起合唱，声音哽咽却越来越响亮，那些自我怀疑、年龄焦虑，仿佛都被歌声吹散。散场时，你握着荧光棒走在人群里，晚风拂过脸颊，突然觉得 “笨一点也没关系”—— 就像歌词里唱的，只要够坚强，哪怕走得慢，也能走到想去的地方。回到宿舍，你打开电脑重新修改简历，这一次，指尖没有犹豫，眼里全是笃定。",
    effects: { stress: -10, selfDoubt: -8, ageAnxiety: -5 },
    type: "positive",
  },
  // 以下为新增宣讲会/校招专属事件
  {
    id: "e45", title: "大厂提前批宣讲会",
    description: "宣讲会现场座无虚席，你挤在最后一排，听着HR讲述着数字化转型的宏大叙事。当提问环节开始时，你深吸一口气，举起了手：'请问，空间体验的数字化与建筑中的场所精神如何结合？'全场安静了一秒，HR的目光锁定在你身上，然后她笑了，从台上走下来，递给你一张内推卡：'你的角度很有意思，我们正需要这种跨界思维。'你接过那张薄薄的卡片，感觉它重如千斤——这是你第一次，在公开场合用建筑的语言，赢得了互联网世界的入场券。",
    effects: { expression: 6, selfDoubt: -5, network: 5 },
    condition: ({ semester }) => semester >= 3,
    type: "positive",
  },
  {
    id: "e46", title: "学长破防怒喷大厂草台班子",
    description: "直系学长作为大厂总监上台演讲，讲到第十页时 PPT 突然死机。学长看着台下几百个满眼崇拜的学弟学妹，突然扯掉领带当场破防：“老子不装了！什么顶层设计赋能，大厂全他妈是草台班子！我们一个季活几千万的 App，全靠两个外包和一套开源代码撑着！你们建筑生连地下三层管线防撞都能排明白，来大厂做产品简直是神仙下凡修水管！”",
    effects: { logic: 6, network: 10, selfDoubt: -10 },
    condition: ({ semester }) => semester >= 2,
    type: "positive",
  },
  {
    id: "e47", title: "顶级外企Campus Day",
    description: "Campus Day的圆桌讨论上，周围是流利的英文和自信的发言。轮到你时，你深吸一口气，用英语讲述了建筑中的'形式追随功能'如何映射到系统设计中的'架构决定性能'。你看到面试官的眼神从审视变为专注，最后露出了赞赏的微笑。那一刻，你突然意识到，语言不是障碍，思维才是桥梁——你用了六年时间搭建的建筑思维，现在正帮你跨越文化的鸿沟。散会后，面试官主动递来名片：'你的视角很独特，希望以后能合作。'你握着那张名片，感觉它像一张通往新世界的船票。",
    effects: { english: 5, expression: 7, network: 6 },
    condition: ({ stats }) => stats.english >= 65,
    type: "positive",
  },
  {
    id: "e48", title: "宣讲会群面踩坑",
    description: "宣讲会后的群面环节，你被随机分进了一个小组。讨论一开始，同组的人就像按下加速键一样疯狂抢话，抛出各种专业术语和模型名称。你张了张嘴，想分享建筑项目中的协作经验，但话到嘴边又咽了回去。四十分钟的群面，你只说了句'我同意'。回去的地铁上，你靠在冰冷的车厢壁上，感觉疲惫从骨头里渗出来。那不是身体的累，而是一种更深的无力——你花了六年学习如何设计空间，却在这一刻发现，你连设计自己的发言时机都不会。",
    effects: { selfDoubt: 8, stress: -5, ageAnxiety: 4 },
    condition: ({ semester }) => semester >= 4,
    type: "negative",
  },
  {
    id: "e50", title: "校友内推",
    description: "微信突然弹出一条好友验证，是那位你在校友录上见过名字的师兄——他现在是某大厂的高管。通过验证后，他的第一句话是：'看到你在转行，需要内推吗？我可以直接帮你跳过筛选。'你盯着那行字，手指在键盘上悬停了很久。这原本是你梦寐以求的机会，但此刻涌上心头的，却是一种复杂的情绪——感激、压力、还有一丝不甘。你最终回复了'谢谢师兄'，然后看着聊天界面，突然意识到，人脉可以帮你打开一扇门，但走进那扇门后，你依然要靠自己站立。",
    effects: { network: 5, selfDoubt: -8, stress: 5 },
    condition: ({ stats }) => stats.network >= 60,
    type: "positive",
  },
  {
    id: "e51", title: "行业交流会遇贵人",
    description: "沙龙休息间隙，你无意中与一位产品总监聊起了建筑中的'用户体验'——从动线设计到空间情绪。他越听越专注，最后干脆拉着你到角落，拿出手机：'你介意我现在就给你做一场模拟面试吗？你的思维太特别了，我想看看它在压力下如何发挥。'那一刻，你感觉整个会场的嘈杂都褪去了，只剩下你们两个人，和一个关于可能的对话。你点头说好，心里却想，这大概是你转行以来，第一次不是因为'建筑背景'被特殊对待，而是因为'建筑思维'被真正看见。",
    effects: { expression: 6, network: 8, selfDoubt: -5 },
    condition: ({ stats }) => stats.network >= 50 && stats.expression >= 55,
    type: "positive",
  },
  {
    id: "e52", title: "人脉带来的兼职",
    description: "朋友把你推荐给一家初创公司做产品顾问，报酬微薄，但承诺'可以写在简历上'。第一次会议，你看着那些年轻的面孔，听着他们充满激情的产品构想，突然想起本科时和同学一起通宵做方案的日子。你提出的几个建议——关于用户动线、关于信息层次——让他们眼睛发亮。结束后，创始人握着你的手说：'你这种结构化的思维，是我们最需要的。'你走在回家的路上，晚风很凉，但心里却有一种久违的暖意。这份工作可能不会让你致富，但它让你相信，那些你以为已经死去的建筑技能，正在以另一种方式重生。",
    effects: { money: 8, network: 3, structured: 2 },
    condition: ({ stats }) => stats.network >= 4,
    type: "positive",
  },
  {
    id: "e63", title: "导师组会公开表扬",
    description: "组会上，导师破天荒地停下 PPT，指着你的方案说：'这位同学的场地分析做得非常扎实，大家看一下这个等高线的处理方式。'会议室里安静了两秒，然后是翻页的声音。你低头记笔记，笔尖在纸上颤抖了一下。这是你进组三年第一次被公开肯定，那种感觉像在一片长期阴天的天空里，突然裂开一道缝，阳光直直地照在你身上。你知道它不会持续，但此刻，你愿意站在光里多待一会儿。",
    effects: { mentorFavorability: 8, selfDoubt: -6, expression: 3, arch: 3 },
    condition: ({ stats }) => stats.mentorFavorability >= 60,
    type: "positive",
  },
  {
    id: "e64", title: "招聘软件的推送变了",
    description: "你打开 Boss 直聘，发现首页推荐不再是'985 优先'的算法岗。一行小字写着：'根据你的画像，为你推荐适合建筑学背景的互联网岗位。'产品策划、设计协同、BIM 平台运营……岗位不多，但每一个都让你觉得'这个我可以试'。你盯着屏幕，突然有种被算法原谅的感觉——原来系统也在学习，原来连它都开始承认，跨学科不该被一刀切。你投了三个岗位，关掉 App，心里有一丝奇怪的轻松。",
    effects: { network: 4, selfDoubt: -5, logic: 2, expression: 2 },
    condition: ({ stats, semester }) => semester >= 3,
    type: "positive",
  },
  {
    id: "e65", title: "副业作品被初创团队看中",
    description: "你那套'建筑转产品'的可视化笔记被一个做设计协同工具的初创团队发现了。创始人约你喝咖啡，说：'我们的产品正缺一个懂空间逻辑又懂用户的人，要不要一起搞？'你看着他的眼睛，那里面有那种年轻人特有的、未经市场毒打的光。你犹豫了三秒，想起自己在出租屋改图到凌晨的那些夜晚，突然意识到——也许从来不是'建筑'抛弃了你，而是你一直在等一个能把建筑用起来的人。",
    effects: { network: 8, money: 6, logic: 4, structured: 4, mentorFavorability: -3 },
    condition: ({ stats }) => stats.network >= 45 && stats.structured >= 50,
    type: "positive",
  },
  {
    id: "e66", title: "深夜翻到三个月前的日记",
    description: "你在搬家整理时翻出一个本子，是三个月前写的。那一页写着：'今天又被拒了，觉得自己什么都不是。'笔迹很重，纸都被压出了痕。你盯着那行字看了很久，想起写它的那个夜晚——窗外下着雨，你没开灯，把所有焦虑都倒进了这张纸。现在你站在新房间里，阳光从窗户斜照进来，你突然明白了一件事：那个写下这句话的你，没有放弃，才有了现在的你。你把本子合上，放进抽屉最深处，像收藏一件出土文物。",
    effects: { selfDoubt: -10, stress: 6, expression: 3 },
    type: "positive",
  },
  {
    id: "e67", title: "课程作业入选学院年展",
    description: "系办走廊的布告栏贴出年展入选名单，你的名字在第三排。那一刻你正在路过，差点没敢抬头确认。入选的是你改到第八版的城市更新方案——那个曾被导师批'太理想主义'的方案。你站在布告栏前，身边走过一群大一新生，他们指着名单讨论'这位学长是谁'。你没有说话，只是把照片拍下来发给了妈，配文：'入选了。'她回了一个拥抱的表情，然后是一句：'什么时候回家吃饭？'",
    effects: { arch: 8, expression: 5, selfDoubt: -7, network: 4 },
    condition: ({ stats }) => stats.arch >= 70,
    type: "positive",
  },
  {
    id: "e68", title: "你组织的分享会来了 100 人",
    description: "你在朋友圈发了一条'建筑转产品经验线下分享'，本以为最多来十几个人。结果报名链接第二天就破了 100。那天晚上，阶梯教室坐满了人，后排还有站着的。你站在台上，PPT 第一页是那张你改了十八版的城市设计图。你说：'我今天不是来教大家转行的，我是来告诉你们——那些你以为没用的过去，会在某一天突然变成你的武器。'台下响起掌声，你看到第三排有个女生在低头擦眼泪。你突然意识到，你已经走出了那个在出租屋崩溃的自己，而此刻，你正在成为别人的灯塔。",
    effects: { network: 12, expression: 8, selfDoubt: -10, logic: 3 },
    condition: ({ stats, semester }) => stats.network >= 70 && semester >= 5,
    type: "positive",
  },
  {
    id: "e69", title: "盲审反馈意外高分",
    description: "盲审结果出来那天，你不敢点开邮件。前两个月你还在为论文结构反复推倒重来，导师那句「这个章节的逻辑链还差一口气」卡在心里挥之不去。结果打开附件，三位匿名评审的分数都在 85 分以上，主审评语写道：「方法论清晰，案例分析与理论框架结合自然，是一篇具备学术辨识度的硕士论文。」你把这条邮件截图发给导师，他罕见地秒回了一个👍的表情。你盯着那个表情看了很久，突然觉得过去几个月图书馆闭馆铃声响起的每一个深夜，都得到了某种迟来的回执。",
    effects: { thesisScore: 18, selfDoubt: -8, stress: 4, mentorFavorability: 5, aestheticTheory: 3 },
    condition: ({ stats, semester }) => semester >= 4 && (stats.thesisScore ?? 0) >= 45,
    type: "positive",
  },
  {
    id: "e70", title: "导师逐字批注论文初稿",
    description: "凌晨两点，导师把你提交的论文初稿发回来。打开文档的瞬间你愣住了——几乎每一段都插满了红色批注，从「这里引用的文献年份不对」到「这个论证逻辑跳了一步」，甚至连标点符号的误用都被圈了出来。文档末尾他写了一行：「你的方向是对的，但学术写作的颗粒度还差很多。再来一版。」你合上电脑，感到一种奇怪的安心——至少他在认真读你写的东西。在建筑学院，被导师逐字批注是一件奢侈的事，它意味着你的论文还没被放弃。",
    effects: { thesisScore: 10, writingDepth: 5, aestheticTheory: 2, stress: -5, mentorFavorability: 3, structured: 3 },
    condition: ({ stats, semester }) => semester >= 3 && stats.mentorFavorability >= 40,
    type: "positive",
  },
  {
    id: "e79", title: "导师竟是爸爸前妻",
    description: "入学第一天，你在导师见面会上看到了她的名字——{{mentorName}}。你的大脑短路了整整五秒。你妈当年的那场婚外情，你爸那段你以为烂在家里的历史，原来在建筑学院等着你。她也认出你了——你长得太像你爸了。{{mentorGenderTwist}}",
    effects: { stress: -8, selfDoubt: 6, mentorFavorability: -5 },
    condition: ({ semester }) => semester === 1,
    type: "negative",
  },
  {
    id: "e80", title: "同门师兄举报抄袭",
    description: "你花了两周做的方案，被师兄举报抄袭他去年的一个设计。事实是：你根本没看过他的东西，只是撞了一个相似的体量逻辑。但他截图在导师大群里发了，还@了你。",
    effects: { stress: -8, selfDoubt: 6, mentorFavorability: -4 },
    type: "negative",
  },
  {
    id: "e81", title: "导师发圈公开内涵",
    description: "今天是组会的次日。你昨天当着全组人的面，为自己的方案辩解了三分钟——导师当场沉默，你以为算是过了。今早起床刷朋友圈，发现导师发了一条：‘有些学生，图还没画明白，嘴倒是利索。建筑系不是辩论队，方案说话，不是人说话。’配图是一张虚焦的图板，那是你昨天的初稿。建筑系师生都能看到。",
    effects: { stress: -6, mentorFavorability: -10, selfDoubt: 8 },
    condition: ({ stats }) => stats.mentorFavorability <= 45,
    type: "negative",
  },
  {
    id: "e82", title: "甲方老板是前任父亲",
    description: "实习第一周，你跟着导师去见甲方。对方西装革履、标准的成功人士面孔——直到他开口叫了你的名字。他见过你，在他女儿家的饭桌上。当年你们分手的原因之一，就是他当面说你‘学建筑没有前途’。",
    effects: { stress: -8, selfDoubt: 5, expression: -2 },
    condition: ({ semester }) => semester >= 2,
    type: "negative",
  },
  {
    id: "e83", title: "同门晒字节工牌被扒出是网购",
    description: "同门在班群里发九宫格晒工牌和海景下午茶，配文“上岸字节，感谢努力的自己”。你放大图片仔细一查，工牌上的英文工号竟然是拼音 ZHUAN_BI_001，背景的落地窗海景还是绿幕抠图！",
    effects: { network: 6, selfDoubt: -6, expression: 4 },
    type: "positive",
  },
  {
    id: "e84", title: "交友软件神秘暗号：“你找什么？”",
    description: "深夜赶图累瘫在宿舍，你打开交友软件想看看帅哥美女醒醒脑。一个挂着大厂工牌、腹肌照打码的同城优质男神发来经典的四字灵魂拷问：“在吗？你找什么？”此时你刚刷完三套产品真题、脑子被架构塞满，出于职业肌肉记忆秒回：“我找一个QPS超过5万、能抗住十级高并发但容灾下沉的多级缓存中台。你呢？”对面陷入了十分钟的死寂，随后发来一条激动颤抖的语音：“……大半夜的玩这么硬核？哥们，我们组高可用架构正愁没人拉通，加个微信详聊，明天我直接给你推终面！”",
    effects: { network: 8, logic: 6, selfDoubt: -6 },
    type: "positive",
  },
  {
    id: "e85", title: "深夜私信传来一句：“看看那里”",
    description: "社交软件上刚匹配的大厂高级设计师聊得火热，突然发来一句试探性极强的性感私信：“哥哥，想看看你那里……”后面还跟了一个暧昧的眨眼表情。你心头一热，以为懂行的设计师终于要欣赏你最引以为傲的“大跨度异形悬挑核心筒空间”，当场毫不犹豫把 500MB 的《超高层地下连续墙配筋详图与力学剖面分析.dwg》原图砸了过去。半小时后，对方发来一张满头大汗的自拍，红着脸回复：“哥……你这个剪力墙配筋太硬了……我硬是看了半个小时，这个受力节点居然能这么插进去？！能不能发我一份高清带标注的，下周我汇报借用一下！”",
    effects: { visualTaste: 8, arch: 6, network: 6 },
    type: "positive",
  },
  {
    id: "e86", title: "大厂总监深夜拷问：“你是1还是0？”",
    description: "你在交友软件上偶然匹配到了心仪大厂的业务线一号位总监。寒暄两句后，总监发来一条隐晦的数字暗号：“平时你是偏1，还是偏0？”你以为这是大厂最新的底层系统思维与算法哲学考核，当场自信打字：“回总监，我做业务需求时是1（顶在前面主动推进、全栈覆盖），系统高并发锁死时立刻变0（非阻塞异步、甘当底层管道），遇到死锁还能充当二分查找的中间指针！”屏幕对面的总监看完当场倒吸一口凉气，发来一个大大的震惊表情包：“可攻可受、动静皆宜……这是我今年见过最具哲学深度的人才画像！明天九点，带上简历来我办公室！”",
    effects: { logic: 8, expression: 8, selfDoubt: -8 },
    type: "positive",
  },
  {
    id: "e87", title: "工位与甜品的撞车",
    description: "中大院 302 工位，张一帆刚端着现磨手冲咖啡坐到你身边，白栩学弟忽然提着亲手烘焙的爱心玛德琳蛋糕推门而入，甜甜地喊了声“学长”。两人目光在空气中交汇，咖啡杯与蛋糕盒同时摆上你的桌面，火药味瞬间四溢！",
    effects: {},
    condition: ({ partners }) => partners.includes("zhang_yifan") && partners.includes("bai_xu"),
    type: "negative",
  },
  {
    id: "e88", title: "图书馆三楼的战略对决",
    description: "陆予忱在图书馆落地窗前帮你逐行修改大厂秋招简历，眼神严谨；此时沈清淮抱着一套厚重的《营造学社》特藏手稿走过来，温和地拉开你身边的椅子。一个要带你冲进商业闭环，一个要陪你守住古建纯粹——你被夹在中间，连呼吸都变得小心翼翼。",
    effects: {},
    condition: ({ partners }) => partners.includes("lu_yuchen") && partners.includes("shen_qinghuai"),
    type: "negative",
  },
  {
    id: "e89", title: "502 宿舍的荷尔蒙领地危机",
    description: "江淮打完球穿着无袖背心满身大汗回寝室，一把从身后打横抱起你，正好撞见推门来宿舍给你送打印图纸的另一位对象……三个人在门口僵住，走廊尽头甚至传来了室友吃瓜的脚步声。",
    effects: {},
    condition: ({ partners }) => partners.includes("jiang_huai") && partners.some((p) => p !== "jiang_huai"),
    type: "negative",
  },
  {
    id: "e90", title: "终极天谴 · 导师组会公审",
    description: "周四全组组会，导师批改图纸时突然摘下老花镜，冷冷地盯着你和坐在一起眉来眼去的对象……全场鸦雀无声，所有人都在心里默默为你背诵毕业要求。",
    effects: {},
    condition: ({ partners }) => partners.some((p) => p !== "professor" && p !== "mentor"),
    type: "negative",
  },
  {
    id: "e91", title: "抓小三抓到教研室",
    description: "周一组会刚开到第三页，教研室的门突然被人一把推开。一位烫着卷发、拎着手提包的阿姨站在门口，中气十足地喊：‘我找你们这建筑学院陈俊生的姘头！’整个课题组瞬间安静。问题是——你们学院根本没有一个叫陈俊生的人。你刚抬起头想说她可能走错了，阿姨突然指向你：‘你不知道？好呀，那就是你！’",
    effects: {},
    type: "negative",
  },
];

// ================================================================
// SECTION 4.5: 校园宣讲/特招弹窗事件 (独立于主回合事件外)
// ================================================================

const CAMPUS_EVENTS: CampusEvent[] = [
  {
    id: "ce01",
    companyId: "bytedance",
    companyName: "字节跳动",
    title: "10X 增长产品专场特招",
    description: "校园里贴满了字节跳动的海报。他们正在寻找对数据敏感、成长极快的年轻人，直通终面。你要去投递那张简历吗？",
    condition: (stats) => stats.logic >= 50,
    successCondition: (stats) => stats.logic >= 75 && stats.expression >= 65,
    successBuff: { bytedance: 50 },
    successNarrative: "你在宣讲会上指出了一项短视频日活数据的潜在增长点，HR 记下了你的名字。你拿到了内推直通卡！",
    failNarrative: "你坐在后排，听不懂他们说的 AB test 显著性差异。简历投出去便石沉大海。",
  },
  {
    id: "ce02",
    companyId: "tencent",
    companyName: "腾讯",
    title: "微信事业群秋招提前批",
    description: "微信事业群的高管来学校做闭门分享。听说如果被看中，基本就稳了。去试试吗？",
    condition: (stats) => stats.expression >= 50,
    successCondition: (stats) => stats.expression >= 75 && stats.structured >= 65,
    successBuff: { tencent: 50 },
    successNarrative: "你用建筑里的'空间流动'比喻'社交关系链'的构建，主讲人非常感兴趣，当场加了你的微信。",
    failNarrative: "你试图在提问环节发言，但被前面四个清华CS的同学抢了风头。你什么都没说就回去了。",
  },
  {
    id: "ce03",
    companyId: "google",
    companyName: "Google",
    title: "Google APAC 宣讲会",
    description: "一场全程使用英文交流的科技沙龙，现场提供免费的美式咖啡。你在人群外围徘徊。",
    condition: (stats) => stats.english >= 60,
    successCondition: (stats) => stats.english >= 80 && stats.logic >= 70,
    successBuff: { google: 50 },
    successNarrative: "你与工程师用流利的英文畅谈了 15 分钟技术伦理与产品设计界限。他给了你一张名片。",
    failNarrative: "你想开口，但发现周围人的口音都像是在加州长大的。你拿了一杯咖啡默默离开了。",
  },
  {
    id: "ce04",
    companyId: "xiaohongshu",
    companyName: "小红书",
    title: "社区生态建设专场研讨",
    description: "小红书在学校咖啡馆办了一场小型的线下研讨，讨论年轻人的生活方式。",
    successCondition: (stats) => stats.expression >= 65 && stats.network >= 40,
    successBuff: { xiaohongshu: 35 },
    successNarrative: "作为“跨界”的建筑生，你对空间审美的理解让他们眼前一亮，现场收到了面试直通意向金卡。",
    failNarrative: "你去了，但只觉得吵闹。你发现自己和那里的 KOL 气场格格不入。",
  },
];

// ================================================================
// SECTION 5: 公司数据
// ================================================================

const COMPANIES: Company[] = [
  // 互联网大厂
  { id: "tencent", name: "腾讯", category: "互联网大厂", thresholds: { logic: 75, expression: 70, structured: 70 }, description: "有鹅选鹅，校招群永恒不变的第一定律" },
  { id: "bytedance", name: "字节跳动", category: "互联网大厂", thresholds: { logic: 77, expression: 73, structured: 70 }, description: "字节和心脏，总得有一个先跳动" },
  { id: "alibaba", name: "阿里巴巴", category: "互联网大厂", thresholds: { logic: 75, expression: 70, structured: 73 }, description: "先取个花名，再聊聊抓手、赋能与底层闭环" },
  { id: "jd", name: "京东", category: "互联网大厂", thresholds: { logic: 73, expression: 67, structured: 67 }, description: "大家都是兄弟，干就完了，物流比你回消息还快" },
  { id: "baidu", name: "百度", category: "互联网大厂", thresholds: { logic: 73, expression: 67, structured: 65 }, description: "西二旗老牌黄埔军校，All in AI 十年如一日" },
  { id: "kuaishou", name: "快手", category: "互联网大厂", thresholds: { logic: 70, expression: 65, structured: 65 }, description: "老铁双击 666，西二旗隐形发钱小能手" },
  { id: "meituan", name: "美团", category: "互联网大厂", thresholds: { logic: 75, expression: 68, structured: 72 }, description: "面经里全是“如何估算北京一天卖多少份外卖”" },
  { id: "pdd", name: "拼多多", category: "互联网大厂", thresholds: { logic: 76, expression: 68, structured: 73 }, description: "给得实在太多了，但头发和作息请自行保重" },
  { id: "antgroup", name: "蚂蚁集团", category: "互联网大厂", thresholds: { logic: 78, expression: 72, structured: 75 }, description: "西湖边发高薪，唯一悬念是什么时候敲钟" },
  // 外企科技
  { id: "google", name: "Google", category: "外企科技", thresholds: { english: 83, logic: 80, structured: 75, expression: 73 }, description: "神仙 WLB 与无限零食，前提是能杀出八轮英文面" },
  { id: "microsoft", name: "Microsoft", category: "外企科技", thresholds: { english: 80, logic: 77, structured: 75, expression: 70 }, description: "养老圣地天花板，4 点半下班还能赶上晚高峰前" },
  { id: "amazon", name: "Amazon", category: "外企科技", thresholds: { english: 80, logic: 75, structured: 73, expression: 70 }, description: "先背熟 16 条军规，入职后写 6 页文档替代 PPT" },
  { id: "meta", name: "Meta", category: "外企科技", thresholds: { english: 81, logic: 77, structured: 73, expression: 73 }, description: "硅谷高薪卷王，开奖数字能让你瞬间原谅一切" },
  { id: "apple", name: "Apple", category: "外企科技", thresholds: { english: 83, logic: 77, structured: 75, expression: 75 }, description: "建筑生终极白月光，连保密协议都透着极简美学" },
  // 咨询公司
  { id: "mckinsey", name: "McKinsey", category: "咨询公司", thresholds: { logic: 83, structured: 83, expression: 77, english: 73 }, description: "开口就是 MECE，PPT 配色比你画的分析图还讲究" },
  { id: "bcg", name: "BCG", category: "咨询公司", thresholds: { logic: 81, structured: 81, expression: 77, english: 70 }, description: "万事皆可画四象限，出差五星级酒店积分拿到手软" },
  { id: "bain", name: "Bain", category: "咨询公司", thresholds: { logic: 80, structured: 80, expression: 75, english: 67 }, description: "MBB 里最重团队氛围的，面完 Case 顺便聊人生" },
  { id: "deloitte", name: "Deloitte", category: "咨询公司", thresholds: { logic: 78, structured: 77, expression: 72, english: 68 }, description: "四大里的咨询急先锋，西装革履穿梭陆家嘴" },
  // 车企
  { id: "tesla", name: "Tesla", category: "车企", thresholds: { logic: 78, english: 75, structured: 70 }, description: "第一性原理拉满，节奏快到像踩了电门不松脚" },
  { id: "nio", name: "蔚来", category: "车企", thresholds: { logic: 75, expression: 70, structured: 70 }, description: "卖的不是车是生活方式，牛屋氛围建筑生秒懂" },
  { id: "li", name: "理想", category: "车企", thresholds: { logic: 78, structured: 75, expression: 65 }, description: "冰箱彩电大沙发，把住宅户型搬进四个轮子里" },
  { id: "xpeng", name: "小鹏", category: "车企", thresholds: { logic: 75, structured: 75 }, description: "理工男浪漫智驾派，聊完产品顺便聊激光雷达" },
  { id: "byd", name: "比亚迪", category: "车企", thresholds: { logic: 70, structured: 75 }, description: "迪王秋招海纳百川，新能源时代的巨无霸航母" },
  // 投行
  { id: "cicc", name: "中金公司", category: "投行", thresholds: { logic: 85, structured: 80, english: 75 }, description: "国贸三期西装战神，招股书比毕业论文还厚十倍" },
  { id: "citic", name: "中信证券", category: "投行", thresholds: { logic: 82, structured: 78, english: 70 }, description: "券商一哥，亮马桥的深夜灯光从不缺席" },
  { id: "goldman", name: "Goldman Sachs", category: "投行", thresholds: { logic: 88, structured: 85, english: 85 }, description: "华尔街高盛光环，Offer 发出来朋友圈能赞爆" },
  { id: "morgan", name: "Morgan Stanley", category: "投行", thresholds: { logic: 86, structured: 83, english: 82 }, description: "大摩精英圈入场券，熬的夜全都折算成年终奖" },
  // 中厂
  { id: "netease", name: "网易", category: "中厂", thresholds: { logic: 63, expression: 57, structured: 57 }, description: "传说中的猪厂食堂，吃得比建筑学院好太多" },
  { id: "beike", name: "贝壳找房", category: "中厂", thresholds: { logic: 62, expression: 58, structured: 60 }, description: "建筑生转行天然对口，从画户型图到卖户型图" },
  { id: "iflytek", name: "科大讯飞", category: "中厂", thresholds: { logic: 66, expression: 60, structured: 63 }, description: "合肥科技扛把子，语音和大模型两手抓" },
  { id: "xiaohongshu", name: "小红书", category: "中厂", thresholds: { logic: 65, expression: 63, structured: 60 }, description: "家人们谁懂啊，新天地工位审美直接拉满" },
  { id: "bilibili", name: "哔哩哔哩", category: "中厂", thresholds: { logic: 63, expression: 60, structured: 57 }, description: "上班合理摸鱼刷二创，杨浦二次元快乐老家" },
  { id: "dewu", name: "得物", category: "中厂", thresholds: { logic: 60, expression: 57, structured: 55 }, description: "全员潮流穿搭，进门先鉴一波球鞋和审美品味" },
  { id: "ctrip", name: "携程", category: "中厂", thresholds: { logic: 61, expression: 55, structured: 57 }, description: "混合办公先驱，周三周五在家穿睡衣开会真香" },
  { id: "didi", name: "滴滴", category: "中厂", thresholds: { logic: 63, expression: 55, structured: 60 }, description: "后厂村打车大户，下班顺手报销一路绿灯" },
  { id: "iqiyi", name: "爱奇艺", category: "中厂", thresholds: { logic: 60, expression: 60, structured: 55 }, description: "追剧党圆梦基地，开会都在聊下一部爆款剧" },
  // 小厂
  { id: "keep", name: "Keep", category: "小厂", thresholds: { logic: 47, expression: 45, structured: 43 }, description: "工位自带瑜伽垫，同事体脂率卷过 KPI" },
  { id: "soul", name: "Soul", category: "小厂", thresholds: { logic: 45, expression: 47, structured: 43 }, description: "专门研究年轻人半夜两点为什么睡不着" },
  { id: "boss", name: "Boss直聘", category: "小厂", thresholds: { logic: 47, expression: 45, structured: 43 }, description: "打不过就加入，亲自去管那些已读不回的 HR" },
  { id: "moji", name: "墨迹天气", category: "小厂", thresholds: { logic: 43, expression: 43, structured: 40 }, description: "老牌佛系小而美，唯一烦恼是明天到底下不下雨" },
  { id: "fanka", name: "翻咔", category: "小厂", thresholds: { logic: 43, expression: 47, structured: 40 }, description: "垂直社区氛围拉满，扁平团队没有大厂官僚味" },
  { id: "mixue", name: "蜜雪冰城", category: "小厂", thresholds: { logic: 45, expression: 50, structured: 43 }, description: "你爱我我爱你，下沉市场商业逻辑比大厂还硬核" },
  { id: "chayan", name: "茶颜悦色", category: "小厂", thresholds: { logic: 43, expression: 50, structured: 40 }, description: "长沙排长队顶流，入职先实现幽兰拿铁自由" },
  { id: "zuoyebang", name: "作业帮", category: "小厂", thresholds: { logic: 47, expression: 43, structured: 45 }, description: "从拍题到学习硬件，节奏紧实成长飞快" },
  { id: "yuanfudao", name: "猿辅导", category: "小厂", thresholds: { logic: 47, expression: 43, structured: 45 }, description: "教育科技老牌卷王，福利和咖啡机从不含糊" },
  // 传统路径
  { id: "cadg", name: "中国建筑设计研究院", category: "传统路径", thresholds: { arch: 70 }, description: "建筑界国家队，画的都是能上教科书的大国地标" },
  { id: "ecadi", name: "华东建筑设计研究院", category: "传统路径", thresholds: { arch: 67 }, description: "沪上老牌设计院，外滩天际线里藏着半个青春" },
  { id: "vanke", name: "万科", category: "传统路径", thresholds: { arch: 63, network: 50 }, description: "昔日地产白月光，如今活下去比什么都重要" },
  { id: "longfor", name: "龙湖", category: "传统路径", thresholds: { arch: 60, network: 47 }, description: "仕官生光环犹在，天街商业空间值得细品" },
  { id: "seu_design", name: "东南大学建筑设计研究院", category: "传统路径", thresholds: { arch: 65 }, description: "中大院自家后花园，离导师只有两百米的安全感" },
  { id: "gad", name: IS_TAPTAP_BUILD ? "稿得建筑" : "gad", category: "传统路径", thresholds: { arch: 63 }, description: "建筑生审美执念，方案图好看得像艺术画册" },
  { id: "cushman", name: "戴德梁行", category: "传统路径", thresholds: { arch: 55, english: 60, network: 45 }, description: "五大行体面退路，告别通宵画图改穿西装看写字楼" },
  { id: "cbre", name: "世邦魏理仕", category: "传统路径", thresholds: { arch: 57, english: 62, network: 47 }, description: "商业地产老牌外企，英文邮件写得比 CAD 还溜" },
  { id: "jll", name: "仲量联行", category: "传统路径", thresholds: { arch: 56, english: 63, network: 47 }, description: "外企商办体面代表，终于不用凌晨三点改立面了" },
  // 游戏公司
  { id: "mihoyo", name: IS_TAPTAP_BUILD ? "米哈游艺" : "米哈游", category: "游戏公司", thresholds: { arch: 65, visualTaste: 74, logic: 72 }, description: "技术宅拯救世界，漕河泾发年终奖时全网羡慕" },
  { id: "netease_game", name: IS_TAPTAP_BUILD ? "猪厂互娱" : "网易游戏", category: "游戏公司", thresholds: { logic: 72, structured: 68, writingDepth: 64 }, description: "互娱和雷火双雄并立，吃着猪厂食堂造大世界" },
  { id: "lilith", name: IS_TAPTAP_BUILD ? "莉莉丝互动" : "莉莉丝", category: "游戏公司", thresholds: { logic: 70, commercial: 66, empathy: 65 }, description: "上海四小龙出海王者，不卷考勤只卷好玩程度" },
  { id: "hypergryph", name: IS_TAPTAP_BUILD ? "鹰翼网络" : "鹰角网络", category: "游戏公司", thresholds: { aestheticTheory: 72, visualTaste: 74, writingDepth: 68 }, description: "买音乐送游戏的音角，连 UI 字体都让建筑生心动" },
  { id: "papergames", name: IS_TAPTAP_BUILD ? "折纸工坊" : "叠纸游戏", category: "游戏公司", thresholds: { empathy: 72, visualTaste: 72, writingDepth: 66 }, description: "把 3D 暖暖和乙游卷到极致，情绪价值拿捏死死的" },
  { id: "kuro", name: IS_TAPTAP_BUILD ? "库洛互动" : "库洛游戏", category: "游戏公司", thresholds: { arch: 62, logic: 66, execution: 66 }, description: "广州动作二游黑马，老板听劝到连夜改版本" },
  { id: "daxuan_tech", name: "大轩科技", category: "游戏公司", thresholds: { arch: 66, visualTaste: 72, logic: 70, writingDepth: 68 }, description: "恭喜触发制作组彩蛋！入职即领下版本需求池飞书文档" },
];

// ================================================================
// SECTION 6: 结局数据（按优先级从高到低排列）
// ================================================================

const ENDINGS: Ending[] = [
  {
    id: "expelled",
    title: "被退学",
    subtitle: "导师不想再带你了",
    description: "组会上，导师推了推眼镜，深吸一口气，语气冰冷地说：'你在这几学期的表现，让我看不到任何对学术的起码尊重。从今天起，我不再担任你的导师，我会向学院申请取消你的学籍。'\n\n你走出那间曾经彻夜改图的办公室，发现外面的阳光刺眼得有些陌生。由于导师的坚决态度，学院最终批准了劝退处理。在建筑行业的圈子里，这成了一个无法解释的污点。\n\n也许在这个模拟的世界里，有些底线是不能被反复试探的。",
    color: "#ff4d4f",
    condition: (s) => s.mentorFavorability <= 0,
  },
  {
    id: "self_doubt_quit",
    title: "不装了，摊牌了",
    subtitle: "既然当不了大师，那就回去继承家族企业吧",
    description: "就在你盯着屏幕上的渲染进度条，第100次怀疑人生时，家里的电话响了。'儿啊/闺女，在外面受这份罪干啥？回来吧，厂里缺个管事的。'\n\n那一刻，所有的建筑理想和转行互联网的动力瞬间土崩瓦解。你突然意识到，比起在格子间里纠结梁柱位置，回去继承那几家实业工厂似乎也没什么不好的。你收起比例尺，换上西装，在校招群里留下一句'哥/姐退圈了'的传说，深藏功与名。\n\n有的建筑师在盖楼，而有的建筑师，出生就在罗马的楼里。",
    color: "#ff85c0",
    condition: (s) => s.selfDoubt >= 100,
  },
  {
    id: "age_anxiety_pivot",
    title: "被遗忘在时光深处",
    subtitle: "当建筑的速度赶不上发际线后退的速度",
    description: "如果你在三十岁还没有拿过一个普利兹克奖，那你可能真的该考虑转行了。看着镜子里提前到来的中年危机，你突然感到一种透彻的荒诞。\n\n与其在建筑圈做一颗卑微的螺丝钉，不如在最灿烂的时候戛然而止。你卖掉了所有的专业书，去南极当了一名企鹅饲养员。你说你要去追寻最纯粹的黑白比例，而不是在甲方反复无常的修改意见里虚度光阴。在这个内卷的时代，你用最决绝的方式，和你的青春以及建筑梦，完成了一次‘华丽’的脱钩。",
    color: "#faad14",
    condition: (s) => s.ageAnxiety >= 100,
  },
  {
    id: "stress_breakdown",
    title: "灰度空间的休止符",
    subtitle: "精神世界的承重墙坍塌了",
    description: "在第101次被甲方推翻方案后的那个凌晨，你发现自己再也拿不起那支沉重的绘图笔。所有的色彩从你的视野中剥离，世界变成了一个只有灰度的巨大模型。你试图在草图纸上寻找出路，却发现每一根线条都在嘲笑你的无能。\n\n你决定提前‘闭馆’。你关掉了所有的灯，把自己锁进了一个没有梁柱、没有尺度、只有绝对静默的思维黑洞。在那里，你举办了一场属于自己的‘线条葬礼’，埋葬了所有的野心、焦虑以及对建筑的最后一丝温存。你并不打算离开，只是想在这里一直坐下去，直到时间的刻度也失去意义。",
    color: "#434343",
    condition: (s) => s.stress <= 0,
  },
  {
    id: "foreign_pm",
    title: "外企产品经理",
    subtitle: "你的建筑空间感，在这里成了稀缺品",
    description: "你拿到了外企的offer，并不是因为你的专业背景被忽视，而是因为它终于被看见了。入职第一天，你走进那个开放的办公室，里面有人来自十二个不同国家，说着你花了很多年准备的那种语言。\n\n你打开电脑，看着桌面上空白的文档，想到那些改图的深夜、那些被HR已读不回的下午，感觉它们都有了某种理由。你不知道这就是你要的生活，但你知道，你是靠自己走到这里的。",
    color: "#4a9eff",
    condition: (s) => s.english >= 75 && s.logic >= 70 && s.structured >= 65 && s.expression >= 65,
  },
  {
    id: "consulting",
    title: "咨询跳板成功",
    subtitle: "逻辑和框架，是建筑之外更通用的语言",
    description: "你进入了一家顶级咨询公司。不是因为你懂建筑，而是因为你懂如何分解一个复杂的问题，懂如何把混乱的信息整理成一张可以被决策者理解的图。第一个项目是帮一家制造业客户做战略转型，你看着那张流程图，突然想到了建筑里的空间动线分析。\n\n你没有离开那个学建筑的自己，你只是找到了它更大的用法。",
    color: "#9c27b0",
    condition: (s) => s.logic >= 75 && s.structured >= 75 && s.expression >= 70,
  },
  {
    id: "automotive_pm",
    title: "造车新势力",
    subtitle: "从建筑空间到移动第三空间",
    description: "你最终加入了造车新势力。在这里，你不再设计静止的建筑，而是定义移动的智能空间。面试官说：'我们需要懂空间、懂用户、更懂体验的人，而你正好就是。'\n\n坐在试驾车里，看着中控屏上你参与定义的交互逻辑，你突然觉得，这不就是一个微缩的、高密度的、会跑的'建筑'吗？你并没有离开设计，你只是换了一个更快的载体。",
    color: "#00b8d4",
    condition: (s) => s.logic >= 75 && s.structured >= 70 && (s.expression >= 65 || s.english >= 70),
  },
  {
    id: "game_designer",
    title: "虚拟世界造梦师",
    subtitle: "在数字世界里，造一座永不塌房的城",
    description: "你最终走进了游戏公司。入职第一周，主策把一张开放世界主城的白盒草图甩到你桌上：'这里玩家老是迷路，而且进城那一刻缺一点震撼感。'\n\n你下意识拿出了在建筑学院用了六年的东西——轴线收束、框景、高差暗示、视线引导，还有古建筑史里读过的屋檐比例。三个月后版本上线，你在直播间里看见几万名玩家穿过你设计的城门，弹幕刷满'这段空间转折起鸡皮疙瘩了'。\n\n你突然笑了。现实里的甲方总在砍预算、改立面、催着出施工图；而在这里，你画下的每一道光影和台阶，都会被成百上千万人在深夜里真实地走过。建筑师的浪漫，原来不一定要落在钢筋混凝土里。",
    color: "#a855f7",
    condition: (s) => s.arch >= 62 && (s.visualTaste ?? 0) >= 68 && s.logic >= 62,
  },
  {
    id: "investment_banker",
    title: "金融新贵",
    subtitle: "用资本的逻辑重构世界",
    description: "你穿上定制西装，走进了陆家嘴或中环的高楼。这里没有图纸和模型，只有K线和估值模型。你发现，曾经用来推敲平面布局的逻辑思维，用来分析商业模式竟然也无比顺手。\n\n虽然偶尔深夜加班时，你会想起那个画图的自己，但看着账户里的数字和参与的百亿级项目，你知道，你已经换了一条赛道，而且跑得很快。",
    color: "#ffd700",
    condition: (s) => s.logic >= 82 && s.structured >= 78 && s.english >= 75,
  },
  {
    id: "bigtech_pm",
    title: "大厂产品经理",
    subtitle: "你证明了，建筑生也可以做好产品",
    description: "你拿到了大厂的校招offer。入职培训的自我介绍环节，你说自己是建筑背景转行，旁边有人小声问：'建筑专业怎么来做产品？'你笑了笑，说：'你以后就知道了。'\n\n第一个季度的绩效出来，你的用户路径分析被当成组内标杆分享。你没有提那是一种你在建筑里用了六年的思维方式。有些东西，不需要解释。",
    color: "#2196f3",
    condition: (s) => s.logic >= 68 && s.structured >= 63 && s.expression >= 63 && s.selfDoubt <= 58,
  },
  {
    id: "midtech_pm",
    title: "中厂产品经理",
    subtitle: "稳定的开始，不是终点",
    description: "你进入了一家中型互联网公司，不是你最初设想的那个名字，但办公室的天花板很高，下午四点有阳光斜进来。你做的是你感兴趣的方向，和你的建筑背景没有太大关系，但也没有冲突。\n\n你慢慢发现，有时候比公司名字更重要的，是你每天早上愿不愿意打开电脑。大多数时候，你愿意。",
    color: "#00bcd4",
    condition: (s) => s.logic >= 55 && s.structured >= 53 && s.expression >= 50,
  },
  {
    id: "smalltech",
    title: "小厂核心员工",
    subtitle: "在一个小地方，你真实地发生了影响",
    description: "你在一家小公司找到了一个位置。没有光鲜的logo，没有豪华的餐补，但你的意见会被认真讨论，你的方案会直接上线，你能看见它们是怎么影响到真实用户的。\n\n你的同事说你是他们见过的最有空间感的产品人。你没有纠正他，因为你已经不再觉得'建筑背景'是一个需要被解释的���签了。",
    color: "#26a69a",
    condition: (s) => s.logic >= 40 && s.expression >= 40 && s.selfDoubt <= 72,
  },
  {
    id: "design_institute",
    title: "设计院项目经理",
    subtitle: "也许最初的方向，并不是妥协",
    description: "最终你还是走进了设计院。不是因为放弃了，而是因为你在三年里慢慢明白，自己真正热爱的不是互联网，而是那些图纸变成空间的那一刻。\n\n你做了项目经理，管项目、管人、管进度，也偶尔管那些凌晨还坐在工位上的年轻建筑师，对他们说：'先回去睡觉，图纸明天还会在的。'",
    color: "#ff9800",
    condition: (s) => s.arch >= 65 && s.selfDoubt <= 78,
  },
  {
    id: "delayed_graduation",
    title: "延毕",
    subtitle: "时间可以是礼物，前提是你知道用它来做什么",
    description: "毕业的那一年，你没有毕业。导师说论文还需要修改，学校说学分还有缺口，HR说'您的情况我们再研究一下'。你办了延毕手续，看着同学们一个个离开，宿舍楼里的人越来越少。\n\n但是你多了一年时间。用它来做什么，还没有决定。也许这就是你真正的开始。",
    color: "#9e9e9e",
    condition: (s) => s.selfDoubt >= 78 || s.ageAnxiety >= 82 || (s.arch < 42 && s.logic < 42),
  },
  {
    id: "failed",
    title: "转行未果",
    subtitle: "这不是结局，只是一个需要重新理解的节点",
    description: "校招季结束了，你没有拿到一个你想要的offer。设计院你也没有去，因为你花了三年时间让自己相信那条路不适合你。现在你坐在毕业生公寓里，面前是一台贴满了便签的电脑，上面写着各种你曾经想要的公司名字。\n\n你意识到，问题也许不是建筑或者互联网，而是你还没有搞清楚自己想要什么。这件事，比找工作更难，也更值得花时间。",
    color: "#607d8b",
    condition: () => true,
  },
];

// ================================================================
// SECTION 7: 工具函数
// ================================================================

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

const DEFAULT_EXTENDED_STATS = {
  health: 75,
  dataSense: 30,
  codeBasic: 20,
  visualTaste: 60,
  writingDepth: 40,
  aestheticTheory: 55,
  commercial: 25,
  industryResearch: 20,
  negotiation: 30,
  leadership: 30,
  empathy: 50,
  execution: 50,
  riskTolerance: 40,
  fastLearning: 40,
  alignment: 30,
  reputation: 20,
  infoChannels: 20,
};

function normalizeStats(stats: Partial<Stats> | null | undefined): Stats | null {
  if (!stats) return null;
  return {
    ...DEFAULT_EXTENDED_STATS,
    ...stats,
  } as Stats;
}

function applyEffects(stats: Stats, effects: Record<string, number | [number, number]>): { newStats: Stats; delta: Partial<Stats> } {
  const delta: Partial<Stats> = {};
  const newStats = { ...DEFAULT_EXTENDED_STATS, ...stats };
  Object.keys(effects).forEach((k) => {
    const key = k as StatKey;
    const effect = effects[k];
    const old = typeof (newStats as any)[key] === "number" && !isNaN((newStats as any)[key])
      ? (newStats as any)[key]
      : (DEFAULT_EXTENDED_STATS as any)[key] ?? 30;

    let change = 0;
    if (Array.isArray(effect)) {
      const [min, max] = effect;
      const realMin = Math.min(min, max);
      const realMax = Math.max(min, max);
      change = Math.floor(Math.random() * (realMax - realMin + 1)) + realMin;
    } else {
      change = typeof effect === "number" ? effect : 0;
    }

    newStats[key] = clamp(old + change);
    const d = newStats[key] - old;
    if (d !== 0) delta[key] = d;
  });
  return { newStats, delta };
}

function generateCharacter(name: string): { character: CharacterInfo; stats: Stats } {
  // 本科院校层次
  const r1 = Math.random();
  const undergradTier = r1 < 0.05 ? 4 : r1 < 0.25 ? 3 : r1 < 0.60 ? 2 : 1;

  // 硕士院校层次（不低于本科）
  const r2 = Math.random();
  let masterTierRaw: number;
  if (r2 < 0.40) masterTierRaw = undergradTier + 1;
  else if (r2 < 0.60) masterTierRaw = undergradTier + 2;
  else masterTierRaw = undergradTier;
  const masterTier = Math.min(4, Math.max(undergradTier, masterTierRaw));

  // 是否留学（20%概率）
  const isOverseas = Math.random() < 0.20;

  const undergradSchool = pick(SCHOOLS_BY_TIER[undergradTier]);
  const masterSchool = isOverseas ? pick(OVERSEAS_SCHOOLS) : pick(SCHOOLS_BY_TIER[masterTier]);

  // 按层次生成初始属性
  const tb = (undergradTier - 1) * 10;   // 0/10/20/30
  const mb = (masterTier - 1) * 5;      // 0/5/10/15
  const rng = () => Math.random() * 8 - 4;

  const stats: Stats = {
    arch: clamp(50 + tb * 0.6 + mb * 0.4 + rng()),
    logic: clamp(28 + tb * 0.9 + mb * 0.4 + rng()),
    expression: clamp(22 + tb * 0.8 + mb * 0.3 + rng()),
    english: clamp(18 + tb * 1.0 + mb * 0.5 + (isOverseas ? 20 : 0) + rng()),
    structured: clamp(22 + tb * 0.8 + mb * 0.3 + rng()),
    stress: clamp(55 + rng() * 1.5),
    network: clamp(18 + tb * 0.4 + (isOverseas ? 8 : 0) + rng()),
    money: clamp(38 + tb * 0.3 + rng()),
    selfDoubt: clamp(32 - tb * 0.4 + (isOverseas ? 5 : 0) + rng()),
    ageAnxiety: clamp(18 - tb * 0.3 + rng()),
    mentorFavorability: Math.floor(Math.random() * (60 - 10 + 1)) + 10,
    // 扩展全部属性
    health: clamp(75 + rng()),
    dataSense: clamp(25 + tb * 0.5 + rng()),
    codeBasic: clamp(15 + tb * 0.3 + rng()),
    visualTaste: clamp(55 + tb * 0.4 + rng()),
    writingDepth: clamp(35 + tb * 0.5 + rng()),
    aestheticTheory: clamp(50 + tb * 0.4 + rng()),
    commercial: clamp(20 + tb * 0.4 + rng()),
    industryResearch: clamp(18 + tb * 0.4 + rng()),
    negotiation: clamp(25 + tb * 0.3 + rng()),
    leadership: clamp(25 + tb * 0.3 + rng()),
    empathy: clamp(45 + tb * 0.3 + rng()),
    execution: clamp(45 + tb * 0.4 + rng()),
    riskTolerance: clamp(40 + rng()),
    fastLearning: clamp(35 + tb * 0.4 + rng()),
    alignment: clamp(25 + tb * 0.3 + rng()),
    reputation: clamp(15 + tb * 0.3 + rng()),
    infoChannels: clamp(15 + tb * 0.3 + (isOverseas ? 8 : 0) + rng()),
    thesisScore: 0, // 由 selectMentor 按导师类型注入初始值
  };

  return { character: { name, undergradTier, undergradSchool, masterTier, masterSchool, isOverseas }, stats };
}

function calculateEnding(stats: Stats): Ending {
  // 1. 如果没有拿到任何 offer，先检查是否触发了“差结局”
  // 这里需要一个 fallback 逻辑：如果 calculateEndingWithOffer 传了 null 进来，说明玩家没选 offer，或者压根没 offer
  // 此时只能触发那些不需要 offer 的结局（通常是比较惨的）
  
  // 过滤掉那些明确需要 Offer 才能触发的结局（通常是大厂/外企/咨询/中厂/小厂/传统）
  // 我们可以通过 ending.id 来判断，或者加一个 explicitOfferRequired 字段。
  // 简单起见，我们假设前几个好结局都需要 offer。

  // —— 论文挂科优先判定：论文分 < 60 且无 offer → 强制延毕 ——
  if ((stats.thesisScore ?? 0) < 60) {
    const delayEnding = ENDINGS.find((e) => e.id === "delayed_graduation");
    if (delayEnding) return delayEnding;
  }

  const fallbackEndings = ENDINGS.filter(e => 
    e.id === "quit_architecture" || 
    e.id === "dropout" || 
    e.id === "gap_year" ||
    e.id === "civil_servant" || // 考公可能不需要企业 offer
    e.id === "phd" // 读博也不需要企业 offer
  );

  for (const ending of fallbackEndings) {
    if (ending.condition(stats)) return ending;
  }
  
  // 如果连考公/读博都没触发，那就是最惨的“提桶跑路”或者默认结局
  return ENDINGS.find(e => e.id === "quit_architecture") || ENDINGS[ENDINGS.length - 1];
}

function calculateEndingWithOffer(stats: Stats, selectedOfferId: string | null): Ending {
  if (!selectedOfferId) {
    // 没 offer，进入无 offer 结局判定
    return calculateEnding(stats);
  }

  const company = COMPANIES.find((c) => c.id === selectedOfferId);
  if (!company) {
    return calculateEnding(stats);
  }

  const meta = COMPANY_OFFER_META[selectedOfferId];
  const level = meta?.level;

  // 根据玩家选择的公司类型，优先匹配对应的结局。既然已经拿到 offer，就无视 condition 门槛直接给结局。
  if (level === "外企") {
    const e = ENDINGS.find((x) => x.id === "foreign_pm");
    if (e) return e;
  } else if (level === "咨询") {
    const e = ENDINGS.find((x) => x.id === "consulting");
    if (e) return e;
  } else if (level === "投行") {
    const e = ENDINGS.find((x) => x.id === "investment_banker");
    if (e) return e;
  } else if (level === "车企") {
    const e = ENDINGS.find((x) => x.id === "automotive_pm");
    if (e) return e;
  } else if (level === "游戏") {
    const e = ENDINGS.find((x) => x.id === "game_designer");
    if (e) return e;
  } else if (level === "大厂") {
    const e = ENDINGS.find((x) => x.id === "bigtech_pm");
    if (e) return e;
  } else if (level === "中厂") {
    const e = ENDINGS.find((x) => x.id === "midtech_pm");
    if (e) return e;
  } else if (level === "小厂") {
    const e = ENDINGS.find((x) => x.id === "smalltech");
    if (e) return e;
  } else if (level === "传统") {
    const e = ENDINGS.find((x) => x.id === "design_institute");
    if (e) return e;
  }

  // —— 论文风险覆盖：拿到 offer 但论文分 < 45（延毕风险档），改为延毕结局 ——
  // 给 offer 但论文未过关，无法按期入职 → 延毕
  if ((stats.thesisScore ?? 0) < 45) {
    const delay = ENDINGS.find((e) => e.id === "delayed_graduation");
    if (delay) return delay;
  }

  // 如果按意向公司无法找到对应结局，则退回到数值优先的默认计算
  return calculateEnding(stats);
}

function checkQualifiedCompanies(
  stats: Stats,
  offerBuffs: Record<string, number>,
  pastInternships: InternshipOption[]
): Company[] {
  // 实习经历带来的额外声望加成
  const internshipBonus = pastInternships.length > 0 ? Object.keys(pastInternships).length * 5 : 0;

  const qualified = COMPANIES.filter((c) => {
    // 1. 基础条件：所有门槛都不能差太多（允许稍微差一点点，靠随机性或buff弥补）
    const meetsBasicThreshold = (Object.keys(c.thresholds) as StatKey[]).every(
      (k) => stats[k] >= ((c.thresholds[k] ?? 0) - 10)
    );
    if (!meetsBasicThreshold) return false;

    // 2. 计算综合得分 (门槛达成度)
    let totalScore = 0;
    let maxPossibleScore = 0;
    (Object.keys(c.thresholds) as StatKey[]).forEach((k) => {
      const threshold = c.thresholds[k] ?? 0;
      totalScore += stats[k];
      maxPossibleScore += threshold;
    });

    const buff = offerBuffs[c.id] || 0;
    // 基础录取率 (受能力溢出/不足、buff、实习经历影响)
    let winRate = (totalScore - maxPossibleScore) * 1.5 + buff + internshipBonus + 30; // 基础30%胜率如果有竞争力

    // 大厂/外企本来竞争就激烈，录取率适当压缩
    if (c.category === "互联网大厂" || c.category === "外企科技" || c.category === "咨询公司") {
      winRate -= 15;
    }

    // 随机开奖 (0-100)
    // 如果胜率超过80%，则加入保底标记（虽然这里只返回 boolean，但在后续流程中可以感知到这是一个高胜率选手）
    const isWin = Math.random() * 100 < winRate;
    // 临时挂载一个属性用于后续保底判断（虽然 TS 会报错，但 JS 运行时可行，或者我们可以改写逻辑）
    // 为了更安全的写法，我们这里只负责筛选。保底逻辑放到下面 qualified 处理。
    return isWin || (winRate >= 80 && Math.random() < 0.5); // 80%以上胜率即使输了也有50%概率复活
  });

  // 保底机制：如果没有任何 offer，但存在胜率极高（>80%）的公司被刷掉了，这里需要捞回来。
  // 由于上面 filter 已经过滤了，我们换一种策略：
  // 重新遍历一遍，找到胜率 > 80% 的公司。如果 qualified 为空，则强制塞入一个胜率最高的。

  if (qualified.length === 0) {
    // 寻找“意难平”公司（胜率>80但没中的）
    const highPotential = COMPANIES.filter(c => {
       const meetsBasicThreshold = (Object.keys(c.thresholds) as StatKey[]).every(
        (k) => stats[k] >= ((c.thresholds[k] ?? 0) - 10)
      );
      if (!meetsBasicThreshold) return false;

      let totalScore = 0;
      let maxPossibleScore = 0;
      (Object.keys(c.thresholds) as StatKey[]).forEach((k) => {
        totalScore += stats[k];
        maxPossibleScore += (c.thresholds[k] ?? 0);
      });
      const buff = offerBuffs[c.id] || 0;
      let winRate = (totalScore - maxPossibleScore) * 1.5 + buff + internshipBonus + 30;
      if (c.category === "互联网大厂" || c.category === "外企科技" || c.category === "咨询公司") {
        winRate -= 15;
      }
      return winRate >= 80;
    });

    if (highPotential.length > 0) {
      // 随机给一个保底
      const luckyOne = pick(highPotential);
      qualified.push(luckyOne);
    }
  }

  // 数值不够的玩家，qualified 本身为空，直接返回空数组（不保底）
  if (qualified.length === 0) {
    return [];
  }

  // 随机打乱
  for (let i = qualified.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [qualified[i], qualified[j]] = [qualified[j], qualified[i]];
  }

  // 发放 offer 数量：1~4 随机（均值 2.5，比原来的 0~3 均值 1.5 多一个选择）
  // 数值低的玩家 qualified 已在上方提前返回空，这里的玩家至少有资格拿 1 个
  const offerCount = Math.floor(Math.random() * 4) + 1; // 1~4

  return qualified.slice(0, offerCount);
}

// 公司 offer 元信息（薪资与福利，仅用于展示）
const COMPANY_OFFER_META: Record<
  string,
  { salary: string; perks: string; level: "大厂" | "中厂" | "小厂" | "外企" | "咨询" | "传统" | "车企" | "投行" | "游戏" }
> = {
  tencent: { salary: "25k·14（月）", perks: "六险一金 · 年终奖金 · 导师制", level: "大厂" },
  bytedance: { salary: "28k·15（月）", perks: "三餐免费 · 股票激励 · 弹性办公", level: "大厂" },
  alibaba: { salary: "26k·15（月）", perks: "补充医疗 · 内部学习平台 · 公租房", level: "大厂" },
  jd: { salary: "23k·14（月）", perks: "住房补贴 · 专项奖金 · 年度旅游", level: "大厂" },
  baidu: { salary: "22k·14（月）", perks: "技术氛围浓 · 研究项目 · 午餐补贴", level: "大厂" },
  kuaishou: { salary: "24k·15（月）", perks: "绩效奖金 · 下午茶 · 团建活动", level: "大厂" },
  meituan: { salary: "25k·15（月）", perks: "餐补福利 · 业务复杂度高 · 晋升通道清晰", level: "大厂" },
  pdd: { salary: "30k·16（月）", perks: "高绩效奖金 · 快速晋升 · 高强度成长", level: "大厂" },
  antgroup: { salary: "28k·16（月）", perks: "技术金融场景 · 股票激励 · 专业成长", level: "大厂" },

  google: { salary: "50k+·14（月）", perks: "全球团队 · 丰厚股票 · 无限零食", level: "外企" },
  microsoft: { salary: "45k·14（月）", perks: "混合办公 · 学习预算 · 购股计划", level: "外企" },
  amazon: { salary: "42k·14（月）", perks: "签字奖金 · 股票奖励 · 国际轮岗", level: "外企" },
  meta: { salary: "48k·14（月）", perks: "远程优先 · 顶级设备 · 丰富假期", level: "外企" },
  apple: { salary: "55k·14（月）", perks: "硬件内购 · 设计文化 · 全球项目", level: "外企" },

  mckinsey: { salary: "45k·16（月）", perks: "全球项目 · 海外出差 · 高强度培养", level: "咨询" },
  bcg: { salary: "43k·16（月）", perks: "快速晋升 · 行业视野 · 项目奖金", level: "咨询" },
  bain: { salary: "42k·16（月）", perks: "导师一对一 · 体系化培训 · 团队文化", level: "咨询" },
  deloitte: { salary: "24k·14（月）", perks: "专业培训 · 多行业项目 · 国际化平台", level: "咨询" },

  netease: { salary: "21k·14（月）", perks: "下午茶 · 音乐氛围 · 相对稳定", level: "中厂" },
  beike: { salary: "20k·14（月）", perks: "居住产业数字化 · 业务培训 · 成长通道", level: "中厂" },
  iflytek: { salary: "21k·14（月）", perks: "人工智能场景 · 技术培训 · 研发氛围", level: "中厂" },
  xiaohongshu: { salary: "22k·15（月）", perks: "内容氛围好 · 产品节奏快", level: "中厂" },
  bilibili: { salary: "20k·14（月）", perks: "兴趣社区 · 弹性上下班", level: "中厂" },
  dewu: { salary: "19k·14（月）", perks: "年轻团队 · 潮流福利", level: "中厂" },

  keep: { salary: "16k·14（月）", perks: "运动福利 · 会员权益", level: "小厂" },
  soul: { salary: "16k·14（月）", perks: "年轻团队 · 扁平管理", level: "小厂" },
  boss: { salary: "17k·14（月）", perks: "业务增长快 · 晋升空间大", level: "小厂" },
  moji: { salary: "15k·14（月）", perks: "老牌团队 · 节奏平衡", level: "小厂" },

  cadg: { salary: "18k·14（月）", perks: "编制机会 · 国家项目 · 加班较多", level: "传统" },
  ecadi: { salary: "17k·14（月）", perks: "一线城市 · 地标项目 · 专业氛围浓", level: "传统" },
  vanke: { salary: "19k·14（月）", perks: "地产资源 · 稳定现金流 · 福利完善", level: "传统" },
  longfor: { salary: "18k·14（月）", perks: "项目多 · 城市轮岗 · 发展路径清晰", level: "传统" },
  seu_design: { salary: "16k·14（月）", perks: "学院氛围 · 科研项目 · 校园环境", level: "传统" },
  gad: { salary: "17k·14（月）", perks: "商业项目 · 设计氛围浓 · 成长快", level: "传统" },
  cushman: { salary: "20k·14（月）", perks: "全球资源 · 英文环境 · 地产人脉", level: "传统" },
  cbre: { salary: "21k·14（月）", perks: "全球项目 · 商业地产资源 · 专业培训", level: "传统" },
  jll: { salary: "21k·14（月）", perks: "国际平台 · 多元业务线 · 地产咨询经验", level: "传统" },

  // 车企
  tesla: { salary: "35k·14（月）", perks: "马斯克文化 · 股票期权 · 国际团队", level: "车企" },
  nio: { salary: "30k·15（月）", perks: "用车福利 · 快速成长 · 社区文化", level: "车企" },
  li: { salary: "32k·15（月）", perks: "家庭用车 · 扁平管理 · 绩效奖金", level: "车企" },
  xpeng: { salary: "28k·14（月）", perks: "技术导向 · 自动驾驶前沿 · 期权", level: "车企" },
  byd: { salary: "25k·13（月）", perks: "新能源龙头 · 稳定 · 全国布局", level: "车企" },

  // 投行
  cicc: { salary: "50k·16（月）", perks: "国内顶级 · 央企背景 · 高端人脉", level: "投行" },
  citic: { salary: "45k·16（月）", perks: "综合金融 · 资源广 · 晋升体系完善", level: "投行" },
  goldman: { salary: "80k+·16（月）", perks: "全球顶级 · 股票 · 华尔街精英圈", level: "投行" },
  morgan: { salary: "75k·16（月）", perks: "国际平台 · 高强度培养 · 顶级履历", level: "投行" },

  // 补充中厂
  ctrip: { salary: "20k·14（月）", perks: "旅游福利 · 弹性假期 · 稳定", level: "中厂" },
  didi: { salary: "22k·14（月）", perks: "出行补贴 · 年终奖 · 成长快", level: "中厂" },
  iqiyi: { salary: "19k·14（月）", perks: "内容文化 · 会员权益 · 创意氛围", level: "中厂" },

  // 补充小厂
  fanka: { salary: "15k·13（月）", perks: "年轻团队 · 高颜值文化", level: "小厂" },
  mixue: { salary: "16k·13（月）", perks: "下沉市场 · 快速扩张 · 活力氛围", level: "小厂" },
  chayan: { salary: "15k·13（月）", perks: "中式文化 · 创意设计 · 品牌感强", level: "小厂" },
  zuoyebang: { salary: "17k·14（月）", perks: "教育赛道 · 技术成长 · 远程灵活", level: "小厂" },
  yuanfudao: { salary: "17k·14（月）", perks: "在线教育 · 学习氛围 · 成长空间", level: "小厂" },

  // 游戏公司
  mihoyo: { salary: "28k·16（月）", perks: "高额年终 · 免费三餐 · 顶配福利", level: "游戏" },
  netease_game: { salary: "25k·16（月）", perks: "猪厂食堂 · 互娱雷火 · 成熟培养", level: "游戏" },
  lilith: { salary: "26k·15（月）", perks: "出海高奖金 · 扁平氛围 · 弹性办公", level: "游戏" },
  hypergryph: { salary: "24k·15（月）", perks: "工业美学 · 咖啡自由 · 极客文化", level: "游戏" },
  papergames: { salary: "23k·15（月）", perks: "3D审美标杆 · 弹性打卡 · 暖心团队", level: "游戏" },
  kuro: { salary: "22k·15（月）", perks: "动作演出 · 开放世界 · 快速成长", level: "游戏" },
  daxuan_tech: { salary: "26k·16（月）", perks: "AI互动叙事 · 创意自由 · 工作室分红", level: "游戏" },
};

const SCORE_OFFERS: ScoreOffer[] = COMPANIES.flatMap((company) => {
  const meta = COMPANY_OFFER_META[company.id];
  return meta ? [{
    id: company.id,
    name: company.name,
    category: company.category,
    salary: meta.salary,
    thresholds: company.thresholds as Record<string, number>,
  }] : [];
});

function getInternshipScoreValue(internship: InternshipOption): number {
  const company = internship.companyId ? COMPANIES.find((item) => item.id === internship.companyId) : null;
  if (!company) return 8;
  const difficulty = calculateCompanyDifficulty(company.thresholds as Record<string, number>);
  if (difficulty >= 0.9) return 22;
  if (difficulty >= 0.6) return 18;
  if (difficulty >= 0.3) return 13;
  return 8;
}

function getOfferRouteId(offerId: string | null): string | null {
  if (!offerId) return null;
  const level = COMPANY_OFFER_META[offerId]?.level;
  if (level === "大厂" || level === "中厂" || level === "小厂") return "internet";
  if (level === "外企") return "foreign";
  if (level === "咨询") return "consulting";
  if (level === "投行") return "investment_banking";
  if (level === "车企") return "automotive";
  if (level === "游戏") return "game";
  if (level === "传统") return "architecture";
  return null;
}

const COMPANY_LOGOS: Record<string, string> = {
  tencent: "./assets/visuals/companies/tencent.webp",
  bytedance: "./assets/visuals/companies/bytedance.webp",
  alibaba: "./assets/visuals/companies/alibaba.webp",
  jd: "./assets/visuals/companies/jd.webp",
  baidu: "./assets/visuals/companies/baidu.webp",
  kuaishou: "./assets/visuals/companies/kuaishou.webp",
  google: "./assets/visuals/companies/google.webp",
  microsoft: "./assets/visuals/companies/microsoft.webp",
  meta: "./assets/visuals/companies/meta.webp",
  mckinsey: "./assets/visuals/companies/mckinsey.webp",
  bcg: "./assets/visuals/companies/bcg.webp",
  bain: "./assets/visuals/companies/bain.webp",
  deloitte: "./assets/visuals/companies/deloitte.webp",
  tesla: "./assets/visuals/companies/tesla.webp",
  li: "./assets/visuals/companies/li.webp",
  xpeng: "./assets/visuals/companies/xpeng.webp",
  byd: "./assets/visuals/companies/byd.webp",
  netease: "./assets/visuals/companies/netease.webp",
  beike: "./assets/visuals/companies/beike.webp",
  iflytek: "./assets/visuals/companies/iflytek.webp",
  xiaohongshu: "./assets/visuals/companies/xiaohongshu.webp",
  bilibili: "./assets/visuals/companies/bilibili.webp",
  dewu: "./assets/visuals/companies/dewu.webp",
  ctrip: "./assets/visuals/companies/ctrip.webp",
  didi: "./assets/visuals/companies/didi.webp",
  iqiyi: "./assets/visuals/companies/iqiyi.webp",
  keep: "./assets/visuals/companies/keep.webp",
  soul: "./assets/visuals/companies/soul.webp",
  boss: "./assets/visuals/companies/boss.webp",
  fanka: "./assets/visuals/companies/fanka.webp",
  mixue: "./assets/visuals/companies/mixue.webp",
  chayan: "./assets/visuals/companies/chayan.webp",
  zuoyebang: "./assets/visuals/companies/zuoyebang.webp",
  yuanfudao: "./assets/visuals/companies/yuanfudao.webp",
  cadg: "./assets/visuals/companies/cadg.webp",
  vanke: "./assets/visuals/companies/vanke.webp",
  longfor: "./assets/visuals/companies/longfor.webp",
  cushman: "./assets/visuals/companies/cushman.webp",
  cbre: "./assets/visuals/companies/cbre.webp",
  jll: "./assets/visuals/companies/jll.webp",
  amazon: "./assets/visuals/companies/amazon.webp",
  apple: "./assets/visuals/companies/apple.webp",
  nio: "./assets/visuals/companies/nio.webp",
  cicc: "./assets/visuals/companies/cicc.webp",
  citic: "./assets/visuals/companies/citic.webp",
  goldman: "./assets/visuals/companies/goldman-sachs.webp",
  morgan: "./assets/visuals/companies/morgan-stanley.webp",
  moji: "./assets/visuals/companies/moji.webp",
  ecadi: "./assets/visuals/companies/ecadi.webp",
  seu_design: "./assets/visuals/companies/seu-design.webp",
  gad: "./assets/visuals/companies/gad.webp",
  meituan: "./assets/visuals/companies/meituan.webp",
  pdd: "./assets/visuals/companies/pdd.webp",
  antgroup: "./assets/visuals/companies/antgroup.webp",
  mihoyo: "./assets/visuals/companies/mihoyo.png",
  netease_game: "./assets/visuals/companies/netease.webp",
  lilith: "./assets/visuals/companies/lilith.png",
  hypergryph: "./assets/visuals/companies/hypergryph.png",
  papergames: "./assets/visuals/companies/papergames.png",
  kuro: "./assets/visuals/companies/kuro.svg",
  daxuan_tech: "./assets/visuals/companies/daxuan_tech.png",
};
const COMPANY_ENDING_BACKGROUNDS: Record<string, string> = {
  tencent: "./assets/visuals/endings/tencent.webp",
  bytedance: "./assets/visuals/endings/bytedance.webp",
  alibaba: "./assets/visuals/endings/alibaba.webp",
  jd: "./assets/visuals/endings/jd.webp",
  baidu: "./assets/visuals/endings/baidu.webp",
  kuaishou: "./assets/visuals/endings/kuaishou.webp",
  google: "./assets/visuals/endings/google.webp",
  microsoft: "./assets/visuals/endings/microsoft.webp",
  amazon: "./assets/visuals/endings/amazon.webp",
  meta: "./assets/visuals/endings/meta.webp",
  apple: "./assets/visuals/endings/apple.webp",
  mckinsey: "./assets/visuals/endings/mckinsey.webp",
  bcg: "./assets/visuals/endings/bcg.webp",
  bain: "./assets/visuals/endings/bain.webp",
  deloitte: "./assets/visuals/endings/deloitte.webp",
  tesla: "./assets/visuals/endings/tesla.webp",
  nio: "./assets/visuals/endings/nio.webp",
  li: "./assets/visuals/endings/li.webp",
  xpeng: "./assets/visuals/endings/xpeng.webp",
  byd: "./assets/visuals/endings/byd.webp",
  citic: "./assets/visuals/endings/citic.webp",
  cicc: "./assets/visuals/endings/cicc.webp",
  goldman: "./assets/visuals/endings/goldman.webp",
  morgan: "./assets/visuals/endings/morgan.webp",
  netease: "./assets/visuals/endings/netease.webp",
  beike: "./assets/visuals/endings/beike.webp",
  iflytek: "./assets/visuals/endings/iflytek.webp",
  xiaohongshu: "./assets/visuals/endings/xiaohongshu.webp",
  bilibili: "./assets/visuals/endings/bilibili.webp",
  dewu: "./assets/visuals/endings/dewu.webp",
  ctrip: "./assets/visuals/endings/ctrip.webp",
  didi: "./assets/visuals/endings/didi.webp",
  iqiyi: "./assets/visuals/endings/iqiyi.webp",
  keep: "./assets/visuals/endings/keep.webp",
  soul: "./assets/visuals/endings/soul.webp",
  boss: "./assets/visuals/endings/boss.webp",
  moji: "./assets/visuals/endings/moji.webp",
  fanka: "./assets/visuals/endings/fanka.webp",
  mixue: "./assets/visuals/endings/mixue.webp",
  chayan: "./assets/visuals/endings/chayan.webp",
  zuoyebang: "./assets/visuals/endings/zuoyebang.webp",
  yuanfudao: "./assets/visuals/endings/yuanfudao.webp",
  cadg: "./assets/visuals/endings/cadg.webp",
  ecadi: "./assets/visuals/endings/ecadi.webp",
  vanke: "./assets/visuals/endings/vanke.webp",
  longfor: "./assets/visuals/endings/longfor.webp",
  seu_design: "./assets/visuals/endings/seu-design.webp",
  gad: "./assets/visuals/endings/gad.webp",
  cushman: "./assets/visuals/endings/cushman.webp",
  cbre: "./assets/visuals/endings/cbre.webp",
  jll: "./assets/visuals/endings/jll.webp",
  meituan: "./assets/visuals/endings/meituan.webp",
  pdd: "./assets/visuals/endings/pdd.webp",
  antgroup: "./assets/visuals/endings/antgroup.webp",
};
const ENDING_BACKGROUNDS: Record<string, string> = {
  expelled: "./assets/visuals/endings/expelled.webp",
  self_doubt_quit: "./assets/visuals/endings/self-doubt-quit.webp",
  age_anxiety_pivot: "./assets/visuals/endings/age-anxiety-pivot.webp",
  stress_breakdown: "./assets/visuals/endings/stress-breakdown.webp",
  delayed_graduation: "./assets/visuals/endings/delayed-graduation.webp",
  failed: "./assets/visuals/endings/failed.webp",
};
const OFFER_CATEGORY_ACCENTS: Record<string, string> = {
  "互联网大厂": "#5b8cff",
  "游戏公司": "#a855f7",
  "外企科技": "#72c7d8",
  "咨询公司": "#c9a84c",
  "车企": "#70c998",
  "投行": "#d8bd69",
  "中厂": "#a78bfa",
  "小厂": "#f59e5b",
  "传统路径": "#94a3b8",
};

function getOfferRole(category: string): string {
  if (category === "咨询公司") return "战略咨询顾问";
  if (category === "投行") return "投资银行分析师";
  if (category === "传统路径") return "建筑与项目管理岗";
  if (category === "车企") return "智能产品经理";
  if (category === "游戏公司") return "关卡 / 世界观策划（校招）";
  return "产品经理（校招）";
}

function normalizeDistributionCount(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function normalizeGameResultDistribution(value: unknown): GameResultDistribution {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const endings = Array.isArray(raw.endings) ? raw.endings : [];
  const offers = Array.isArray(raw.offers) ? raw.offers : [];
  return {
    total: normalizeDistributionCount(raw.total),
    endings: endings.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      return typeof row.title === "string" ? [{ title: row.title, count: normalizeDistributionCount(row.count) }] : [];
    }),
    offers: offers.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      return typeof row.name === "string" ? [{ name: row.name, count: normalizeDistributionCount(row.count) }] : [];
    }),
  };
}

function aggregateGameResultRows(rows: GameResultDistributionRow[]): GameResultDistribution {
  const endingCounts = new Map<string, number>();
  const offerCounts = new Map<string, number>();
  rows.forEach((row) => {
    if (row.ending_title) endingCounts.set(row.ending_title, (endingCounts.get(row.ending_title) ?? 0) + 1);
    if (row.offer_name) offerCounts.set(row.offer_name, (offerCounts.get(row.offer_name) ?? 0) + 1);
  });
  return {
    total: rows.length,
    endings: Array.from(endingCounts, ([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count),
    offers: Array.from(offerCounts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  };
}

// 简化的实习机会（根据当前能力值筛选）
interface InternshipOption {
  id: string;
  companyId?: string;
  title: string;
  companyName: string;
  stipend: string;
  description: string;
  minLogic: number;
  minExpression: number;
  minEnglish?: number;
  minStructured?: number;
  detailedAchievements?: string[]; // 新增：用于结局页展示的具体工作成就
}

type InternshipChannel = "official" | "direct" | "referral";
type InternshipApplicationStatus = "submitted" | "interview" | "interview_pending" | "offered" | "rejected" | "silent" | "accepted" | "declined";

interface InternshipApplication {
  id: string;
  internshipId: string;
  channel: InternshipChannel;
  submittedRound: number;
  status: InternshipApplicationStatus;
  message: string;
  interviewStage?: "invited" | "preparing" | "in_progress" | "waiting_result";
  interviewPreparation?: ComputerInterviewPreparation;
  interviewQuestionIndex?: number;
  interviewAnswers?: ComputerInterviewAnswer[];
  interviewScore?: number;
  interviewPassed?: boolean;
  interviewCompletedRound?: number;
  fitAtSubmission?: "matched" | "stretch";
  screeningMindsetSettled?: boolean;
  interviewResultMindsetSettled?: boolean;
  mindsetFeedback?: string;
}

/**
 * 投递渠道元信息（固定属性）
 * 实际加成由 getChannelBonus() 按属性分档动态计算
 */
const INTERNSHIP_CHANNELS: Array<{
  id: InternshipChannel;
  label: string;
  description: string;
}> = [
  { id: "official", label: "官网海投", description: "不消耗人脉，反馈较慢，胜在稳定。" },
  { id: "direct", label: "招聘平台直聊", description: "主动联系招聘者，表达越强越有效。" },
  { id: "referral", label: "校友内推", description: "让简历被看到，人脉越高越有效。" },
];

/** 渠道解锁门槛（统一为 40） */
const CHANNEL_UNLOCK_THRESHOLD = 40;

/** expression 分档（直聊）：40-54 / 55-69 / 70+ → +3 / +6 / +10 */
function getDirectBonus(expression: number): number {
  if (expression < 40) return 0;
  if (expression < 55) return 3;
  if (expression < 70) return 6;
  return 10;
}

/** network 分档（内推）：40-59 / 60-79 / 80+ → +5 / +9 / +18 */
function getReferralBonus(network: number): number {
  if (network < 40) return 0;
  if (network < 60) return 5;
  if (network < 80) return 9;
  return 18;
}

/** 渠道是否已解锁（属性门槛统一为 40；official 始终可用） */
function isChannelUnlocked(channelId: InternshipChannel, stats: Stats): boolean {
  if (channelId === "official") return true;
  if (channelId === "direct") return stats.expression >= CHANNEL_UNLOCK_THRESHOLD;
  if (channelId === "referral") return stats.network >= CHANNEL_UNLOCK_THRESHOLD;
  return false;
}

/** 渠道当前实际加成（含解锁判定，未解锁返回 0） */
function getChannelBonus(channelId: InternshipChannel, stats: Stats): number {
  if (!isChannelUnlocked(channelId, stats)) return 0;
  if (channelId === "direct") return getDirectBonus(stats.expression);
  if (channelId === "referral") return getReferralBonus(stats.network);
  return 0; // official
}

/** 渠道锁定提示文案 */
function getChannelLockHint(channelId: InternshipChannel, stats: Stats): string | null {
  if (isChannelUnlocked(channelId, stats)) return null;
  if (channelId === "direct") return `需要表达能力 ≥ ${CHANNEL_UNLOCK_THRESHOLD}（当前 ${Math.round(stats.expression)}）`;
  if (channelId === "referral") return `需要人脉 ≥ ${CHANNEL_UNLOCK_THRESHOLD}（当前 ${Math.round(stats.network)}）`;
  return null;
}

/** 渠道档位叙事文案（已解锁时） */
function getChannelTierLabel(channelId: InternshipChannel, stats: Stats): string | null {
  if (!isChannelUnlocked(channelId, stats)) return null;
  if (channelId === "official") return "稳定渠道，无需任何属性";
  if (channelId === "direct") {
    if (stats.expression < 55) return "初窥门径：能把话说清楚，但还显生硬";
    if (stats.expression < 70) return "略有所成：会包装自己，话术熟练";
    return "沟通达人：三言两语抓住 HR 注意力";
  }
  if (channelId === "referral") {
    if (stats.network < 60) return "初识人脉：认识几个师兄师姐";
    if (stats.network < 80) return "小有圈子：在院内有些名气";
    return "人脉达人：能直接联系到部门负责人";
  }
  return null;
}

const INTERNSHIP_OPTIONS: InternshipOption[] = [
  {
    id: "intern_tencent",
    title: "产品策划实习生",
    companyId: "tencent",
    companyName: "腾讯",
    stipend: "400 元/天 · 住房补贴",
    description: "参与微信或互娱业务线的日常需求评审，负责功能模块的产品设计与竞品分析。",
    minLogic: 68,
    minExpression: 65,
    detailedAchievements: [
      "负责微信搜一搜功能模块的竞品分析，输出20页分析报告，获部门内部好评。",
      "参与设计新版朋友圈广告投放逻辑，协助提升点击率 0.5%。",
    ],
  },
  {
    id: "intern_tencent_pm",
    title: "产品经理实习生",
    companyId: "tencent",
    companyName: "腾讯",
    stipend: "450 元/天 · 住房补贴",
    description: "负责核心业务线的产品规划与迭代，需具备极强的逻辑思维与跨部门沟通能力。",
    minLogic: 72,
    minExpression: 68,
    detailedAchievements: [
      "独立负责某社交功能灰度测试，协调开发与测试团队，按时上线并回收万份用户反馈。",
      "主导产品需求评审会（PRD），推动跨部门协作，解决历史遗留的交互体验问题。",
    ],
  },
  {
    id: "intern_tencent_ops",
    title: "产品运营实习生",
    companyId: "tencent",
    companyName: "腾讯",
    stipend: "350 元/天 · 班车接送",
    description: "协助策划线上活动方案，监控运营数据指标，优化用户活跃度。",
    minLogic: 62,
    minExpression: 65,
    detailedAchievements: [
      "策划并执行春节红包活动，累计触达用户超百万，日活提升显著。",
      "每日监控核心运营数据，输出日报周报，及时发现并反馈业务异常。",
    ],
  },
  {
    id: "intern_bytedance",
    title: "产品运营实习生",
    companyId: "bytedance",
    companyName: "字节跳动",
    stipend: "400 元/天 · 三餐全包",
    description: "参与拉新活动的策略制定与落地执行，分析用户数据并输出优化方案。",
    minLogic: 65,
    minExpression: 62,
    detailedAchievements: [
      "参与抖音春节集卡活动运营，负责社群答疑与用户反馈收集，优化活动FAQ。",
      "通过A/B Test分析不同推送文案效果，优化Push点击率提升 10%。",
    ],
  },
  {
    id: "intern_bytedance_aipm",
    title: "AI产品经理实习生",
    companyId: "bytedance",
    companyName: "字节跳动",
    stipend: "500 元/天 · 就近租房补贴",
    description: "参与大模型应用场景落地，需对AIGC技术有深入理解并能转化为产品需求。",
    minLogic: 75,
    minExpression: 70,
    detailedAchievements: [
      "参与豆包APP对话模型微调数据标注标准制定，提升模型回复准确率。",
      "调研海外AIGC应用场景，输出竞品分析报告，为内部产品迭代提供策略支持。",
    ],
  },
  {
    id: "intern_bytedance_content",
    title: "内容运营实习生",
    companyId: "bytedance",
    companyName: "字节跳动",
    stipend: "350 元/天 · 下午茶",
    description: "负责抖音/头条内容生态的治理与推荐策略优化，挖掘优质创作者。",
    minLogic: 60,
    minExpression: 65,
    detailedAchievements: [
      "审核并挖掘优质知识类创作者，建立核心作者库，累计签约入驻达人50+。",
      "优化内容审核SOP，提升低质内容拦截效率，净化平台内容生态。",
    ],
  },
  {
    id: "intern_ali_product",
    title: "产品经理实习生",
    companyId: "alibaba",
    companyName: "阿里巴巴",
    stipend: "400 元/天 · 园区食堂",
    description: "参与淘宝/天猫核心交易链路的产品设计，需具备极强的商业敏感度。",
    minLogic: 70,
    minExpression: 65,
    detailedAchievements: [
      "参与淘宝大促期间购物车功能优化，协助提升凑单转化率。",
      "负责商家后台订单管理模块重构，简化操作流程，商家满意度提升。",
    ],
  },
  {
    id: "intern_ali_operation",
    title: "行业运营实习生",
    companyId: "alibaba",
    companyName: "阿里巴巴",
    stipend: "300 元/天 · 餐补",
    description: "负责特定行业商家的拓展与维护，策划大促营销活动。",
    minLogic: 62,
    minExpression: 68,
    detailedAchievements: [
      "负责服饰行业商家入驻审核与培训，累计服务商家超200家。",
      "策划双11行业会场楼层布局，协调设计资源，保障页面按时上线。",
    ],
  },
  {
    id: "intern_meituan_strategy",
    title: "商业分析实习生",
    companyId: "meituan",
    companyName: "美团",
    stipend: "350 元/天 · 免费开水",
    description: "协助进行外卖业务的经营分析与竞对调研，产出高质量分析报告。",
    minLogic: 75,
    minExpression: 60,
    detailedAchievements: [
      "搭建城市外卖业务监控报表，每日追踪单量、客单价等核心指标。",
      "深入调研下沉市场外卖竞争格局，输出30页深度分析报告，供管理层决策参考。",
    ],
  },
  {
    id: "intern_meituan_pm",
    title: "产品实习生",
    companyId: "meituan",
    companyName: "美团",
    stipend: "300 元/天 · 团建多",
    description: "负责到店业务B端商户后台的功能优化，注重逻辑闭环。",
    minLogic: 68,
    minExpression: 55,
    detailedAchievements: [
      "优化商家端评价管理功能，提升商家回复效率及用户满意度。",
      "参与收银系统硬件对接流程梳理，输出标准化接入文档，降低沟通成本。",
    ],
  },
  {
    id: "intern_pdd_strategy",
    title: "策略产品实习生",
    companyId: "pdd",
    companyName: "拼多多",
    stipend: "500 元/天 · 包三餐",
    description: "参与百亿补贴等核心业务的增长策略制定，抗压能力要求极高。",
    minLogic: 78,
    minExpression: 50,
    detailedAchievements: [
      "分析百亿补贴用户复购数据，制定精准发券策略，ROI提升显著。",
      "监控竞品价格变动，动态调整商品补贴力度，确保价格优势。",
    ],
  },
  {
    id: "intern_netease_game_pm",
    title: "游戏策划实习生",
    companyId: "netease",
    companyName: "网易游戏",
    stipend: "400 元/天 · 猪厂食堂",
    description: "参与新项目的数值或文案策划，需要丰富的游戏阅历与创意。",
    minLogic: 65,
    minExpression: 75,
    detailedAchievements: [
      "负责某MMORPG游戏支线任务文案撰写，设计沉浸式剧情体验。",
      "配置游戏道具数值表，参与经济系统平衡性测试与调优。",
    ],
  },
  {
    id: "intern_mihoyo_level",
    title: "关卡策划实习生",
    companyId: "mihoyo",
    companyName: "米哈游",
    stipend: "450 元/天 · 免费三餐",
    description: "用建筑空间思维搭建开放世界白盒关卡，打磨玩家探索动线与视觉引导。",
    minLogic: 66,
    minExpression: 62,
    detailedAchievements: [
      "基于建筑空间序列原理设计大世界主城白盒动线，显著降低测试期玩家迷路率。",
      "协同美术与程序完成 2 个大型秘境的兴趣点（POI）与情绪节奏落地。",
    ],
  },
  {
    id: "intern_hypergryph_world",
    title: "世界观与场景策划实习生",
    companyId: "hypergryph",
    companyName: "鹰角网络",
    stipend: "400 元/天 · 咖啡自由",
    description: "结合历史建筑考据与工业美学，参与新区域空间设定与世界观文档撰写。",
    minLogic: 62,
    minExpression: 65,
    detailedAchievements: [
      "融合近现代建筑史考据，输出 1.5 万字核心城邦空间设定与视觉参考手册。",
      "主导剧情演出场景的空间情绪板设计，获主美与叙事总监高度认可。",
    ],
  },
  {
    id: "intern_daxuan_narrative",
    title: "AI 互动叙事策划实习生",
    companyId: "daxuan_tech",
    companyName: "大轩科技",
    stipend: "400 元/天 · 独立工作室氛围",
    description: "在大轩科技游戏工作室参与下一代 AI 互动叙事与跨界模拟游戏的机制设计。",
    minLogic: 64,
    minExpression: 64,
    detailedAchievements: [
      "设计建筑研究生转行题材的数值分支与秋招排期玩法原型，玩家留存表现优异。",
      "探索大语言模型自由行动裁判与动态结局系统，推动核心玩法落地。",
    ],
  },
  {
    id: "intern_netease_pm",
    title: "产品策划实习生",
    companyId: "netease",
    companyName: "网易云音乐",
    stipend: "350 元/天 · 严选折扣",
    description: "负责社区互动氛围的营造与功能迭代，关注年轻用户心理。",
    minLogic: 60,
    minExpression: 70,
    detailedAchievements: [
      "策划云村评论区互动活动，引导用户生产优质乐评，提升社区活跃度。",
      "参与播客功能改版调研，访谈核心用户，输出体验优化建议。",
    ],
  },
  {
    id: "intern_kuaishou_pm",
    title: "产品经理实习生",
    companyId: "kuaishou",
    companyName: "快手",
    stipend: "450 元/天 · 房补",
    description: "负责直播业务的变现产品设计，需对下沉市场用户有深刻理解。",
    minLogic: 68,
    minExpression: 62,
    detailedAchievements: [
      "设计直播间互动礼物特效，提升用户打赏意愿与互动氛围。",
      "优化主播后台数据看板，帮助主播更好地进行直播复盘。",
    ],
  },
  {
    id: "intern_kuaishou_ops",
    title: "社区运营实习生",
    companyId: "kuaishou",
    companyName: "快手",
    stipend: "300 元/天 · 冰激凌",
    description: "挖掘站内优质短视频内容，维护核心创作者关系。",
    minLogic: 55,
    minExpression: 65,
    detailedAchievements: [
      "挖掘三农领域优质创作者，提供内容指导与流量扶持，孵化百万粉账号。",
      "策划短视频挑战赛活动，吸引数十万用户参与拍摄，播放量破亿。",
    ],
  },
  {
    id: "intern_jd_pm",
    title: "产品经理实习生",
    companyId: "jd",
    companyName: "京东",
    stipend: "350 元/天 · 餐补",
    description: "参与物流供应链系统的产品优化，注重流程效率与逻辑严密性。",
    minLogic: 72,
    minExpression: 55,
    detailedAchievements: [
      "参与仓储管理系统（WMS）功能优化，提升分拣出库效率。",
      "设计配送员APP端路线规划功能，辅助提升最后一公里配送时效。",
    ],
  },
  {
    id: "intern_microsoft_pm",
    title: "Program Manager Intern",
    companyId: "microsoft",
    companyName: "微软",
    stipend: "500 元/天 · 弹性不打卡",
    description: "参与Azure云服务或Office套件的产品规划，全英文工作环境，极度重视逻辑与沟通。",
    minLogic: 85,
    minExpression: 80,
    detailedAchievements: [
      "Collaborated with engineering team to define specs for new Azure features.",
      "Conducted user research across global markets to identify pain points in Office suite.",
    ],
  },
  {
    id: "intern_google_pm",
    title: "Associate Product Manager Intern",
    companyId: "google",
    companyName: "Google",
    stipend: "600 元/天 · 顶级食堂",
    description: "负责Search或Ads产品的创新功能探索，需要极客精神与全球化视野。",
    minLogic: 88,
    minExpression: 75,
    detailedAchievements: [
      "Analyzed search query data to identify emerging user trends and propose new features.",
      "Worked on Google Ads UI improvements, increasing advertiser retention rate.",
    ],
  },
  {
    id: "intern_amazon_ops",
    title: "Operations Intern",
    companyId: "amazon",
    companyName: "Amazon",
    stipend: "400 元/天 · 领导力准则",
    description: "负责跨境电商业务的数据监控与流程优化，强调数据驱动决策。",
    minLogic: 78,
    minExpression: 70,
    detailedAchievements: [
      "Optimized cross-border logistics processes, reducing delivery time by 15%.",
      "Built dashboards to monitor inventory levels and predict stock shortages.",
    ],
  },
  {
    id: "intern_mckinsey_pta",
    title: "Part-time Assistant",
    companyId: "mckinsey",
    companyName: "麦肯锡",
    stipend: "350 元/天 · 顶级圈层",
    description: "协助顾问团队进行行业研究与专家访谈，需要极强的案头研究能力与PPT制作技巧。",
    minLogic: 90,
    minExpression: 85,
    detailedAchievements: [
      "Conducting extensive desk research on the EV market in China.",
      "Assisting in preparing client presentation decks and expert interview notes.",
    ],
  },
  {
    id: "intern_bcg_pta",
    title: "Project Assistant",
    companyId: "bcg",
    companyName: "BCG",
    stipend: "300 元/天 · 每日水果",
    description: "参与数字化转型项目的战略咨询，高强度脑力激荡，逻辑思维要求极高。",
    minLogic: 88,
    minExpression: 82,
    detailedAchievements: [
      "Supported digital transformation strategy for a Fortune 500 client.",
      "Analyzed financial data to build market sizing models.",
    ],
  },
  {
    id: "intern_goldman_ibd",
    title: "Investment Banking Intern",
    companyId: "goldman",
    companyName: "高盛",
    stipend: "1000 元/天 · 华尔街精英",
    description: "参与IPO或并购项目的估值建模，工作强度极大但回报丰厚，精英文化浓厚。",
    minLogic: 92,
    minExpression: 78,
    detailedAchievements: [
      "Built DCF models for potential M&A targets in the TMT sector.",
      "Prepared pitch books and industry landscape analysis for senior bankers.",
    ],
  },
  {
    id: "intern_loreal_mkt",
    title: "Marketing Intern",
    companyName: "欧莱雅",
    stipend: "200 元/天 · 免费化妆品",
    description: "负责高端护肤品牌的新品上市策划，需要敏锐的时尚触觉与流利的英语表达。",
    minLogic: 65,
    minExpression: 85,
    detailedAchievements: [
      "Assisted in launching a new skincare product line, coordinating with KOLs.",
      "Analyzed social media campaign performance and provided optimization suggestions.",
    ],
  },
  {
    id: "intern_tesla_pm",
    title: "Product Management Intern",
    companyId: "tesla",
    companyName: "Tesla",
    stipend: "450 元/天 · 马斯克文化",
    description: "参与自动驾驶或能源产品的用户体验优化，First Principles思维至上。",
    minLogic: 82,
    minExpression: 70,
    detailedAchievements: [
      "Applied First Principles thinking to redesign the charging station user journey.",
      "Analyzed vehicle data to improve Autopilot safety features.",
    ],
  },
  {
    id: "intern_apple_marcom",
    title: "Marcom Intern",
    companyId: "apple",
    companyName: "Apple",
    stipend: "500 元/天 · 保密文化",
    description: "协助大中华区市场营销活动的落地，对细节要求近乎苛刻。",
    minLogic: 75,
    minExpression: 88,
    detailedAchievements: [
      "Supported localization of global marketing campaigns for the Greater China region.",
      "Ensured strict adherence to brand guidelines in all creative assets.",
    ],
  },
  {
    id: "intern_xiaohongshu",
    title: "社区商业化实习生",
    companyId: "xiaohongshu",
    companyName: "小红书",
    stipend: "300 元/天 · 下午茶",
    description: "负责内容互动相关的体验优化，协助推进社区变现的专项调研。",
    minLogic: 60,
    minExpression: 58,
    detailedAchievements: [
      "负责种草笔记的互动数据分析，优化笔记分发权重逻辑，提升互动率。",
      "参与社区电商大促活动运营，对接品牌方与博主，保障活动顺利落地。",
    ],
  },
  {
    id: "intern_bilibili",
    title: "用户体验实习生",
    companyId: "bilibili",
    companyName: "哔哩哔哩",
    stipend: "300 元/天 · 弹性打卡",
    description: "设计B站新功能的原型线框图，从0到1收集用户反馈完成灰度测试。",
    minLogic: 55,
    minExpression: 55,
    detailedAchievements: [
      "参与B站移动端投稿工具改版，输出低保真原型图，协助设计师完成UI设计。",
      "收集用户关于弹幕功能的反馈意见，整理成需求文档，推动产品优化迭代。",
    ],
  },
  {
    id: "intern_keep",
    title: "初级产品实习生",
    companyId: "keep",
    companyName: "Keep",
    stipend: "200 元/天 · 免费健身",
    description: "从用户访谈到上线跟踪都需要你参与，是快速了解产品全流程的好机会。",
    minLogic: 45,
    minExpression: 45,
    detailedAchievements: [
      "负责Keep跑步功能的用户调研，访谈30+核心用户，挖掘用户痛点。",
      "跟进新版本功能埋点数据验证，确保数据上报准确性。",
    ],
  },
  {
    id: "intern_local_media",
    title: "新媒体小编",
    companyName: "某本地MCN",
    stipend: "120 元/天 · 零食管饱",
    description: "负责公众号排版和简单的短视频剪辑，只要细心就能胜任。",
    minLogic: 30,
    minExpression: 35,
    detailedAchievements: [
      "独立负责公众号每日推文排版，累计阅读量超10万。",
      "剪辑制作本地探店短视频，单条视频最高播放量达5万。",
    ],
  },
  {
    id: "intern_startup_ops",
    title: "用户运营实习生",
    companyName: "初创社交App",
    stipend: "150 元/天 · 弹性工作",
    description: "在社群里陪用户聊天，收集反馈，偶尔帮忙写写文案。",
    minLogic: 35,
    minExpression: 40,
    detailedAchievements: [
      "维护核心用户社群，每日活跃度维持在20%以上。",
      "撰写APP版本更新日志与活动预热文案，提升用户更新率。",
    ],
  },
  {
    id: "intern_design_firm",
    title: "设计助理实习生",
    companyName: "直向建筑",
    stipend: "100 元/天 · 老板nice",
    description: "帮忙整理素材库，做一些简单的PS修图工作，能学到基础技能。",
    minLogic: 30,
    minExpression: 30,
    detailedAchievements: [
      "整理公司过往项目素材库，建立规范的分类索引体系。",
      "协助完成某公建项目文本排版与PS效果图后期处理。",
    ],
  },
  {
    id: "intern_ecom_cs",
    title: "电商客服实习生",
    companyName: "建筑学代画淘宝店",
    stipend: "120 元/天 · 提成",
    description: "回复买家咨询，处理售后订单，需要极好的耐心。",
    minLogic: 25,
    minExpression: 45,
    detailedAchievements: [
      "每日接待超200位买家咨询，保持旺旺回复率100%。",
      "妥善处理售后纠纷，店铺DSR评分维持在4.9分以上。",
    ],
  },
  {
    id: "intern_local_soe",
    title: "行政助理实习生",
    companyId: "cadg",
    companyName: "中国建筑设计研究院",
    stipend: "100 元/天 · 食堂超好",
    description: "协助整理档案，收发文件，工作节奏慢，适合考公备考。",
    minLogic: 35,
    minExpression: 35,
    detailedAchievements: [
      "负责部门会议纪要整理与档案归档工作，确保文档零丢失。",
      "协助组织部门团建活动与日常行政物资采购。",
    ],
  },
  {
    id: "intern_data_entry",
    title: "建筑设计实习生",
    companyId: "seu_design",
    companyName: "东南大学建筑设计研究院",
    stipend: "150 元/天 · 校园环境",
    description: "负责将别人的方案拼凑成自己的方案，工作枯燥但繁杂，不需要动脑。",
    minLogic: 20,
    minExpression: 20,
    detailedAchievements: [
      "协助绘制项目扩初图纸，完成楼梯间、卫生间详图绘制。",
      "根据主创设计师草图，快速搭建SU模型推敲体块方案。",
    ],
  },
  {
    id: "intern_event_assist",
    title: "活动执行助理",
    companyId: "mixue",
    companyName: "蜜雪冰城",
    stipend: "140 元/天 · 包盒饭",
    description: "帮忙布置会场，搬运物料，现场维持秩序，体力活较多。",
    minLogic: 30,
    minExpression: 40,
    detailedAchievements: [
      "参与蜜雪冰城音乐节现场执行，负责物料搬运与现场秩序维护。",
      "协助搭建活动展台，确保现场活动流程顺畅进行。",
    ],
  },
  {
    id: "intern_edu_tutor",
    title: "游戏产品与开发实习生",
    companyName: "大轩科技有限公司",
    stipend: "200 元/天 · 弹性远程",
    description: "参与《我是一个“建”人》建筑转行模拟器的产品设计与开发，把建筑生的真实经历做成可玩的分支叙事。",
    minLogic: 40,
    minExpression: 45,
    detailedAchievements: [
      "参与随机事件、属性系统与分支叙事设计，将建筑生转行经历转化为可交互玩法。",
      "协助迭代 React + TypeScript 游戏界面，并根据玩家反馈优化选择与结局体验。",
    ],
  },
  {
    id: "intern_boss",
    title: "产品助理",
    companyId: "boss",
    companyName: "Boss直聘",
    stipend: "250 元/天 · 导师带教",
    description: "协助产品经理进行需求调研和数据整理，参与日常的立项会议。",
    minLogic: 40,
    minExpression: 40,
  },
  {
    id: "intern_fanka",
    title: "内容审核实习生",
    companyId: "fanka",
    companyName: "翻咔",
    stipend: "150 元/天 · 弹性工作",
    description: "负责LGBT社群内容审核与话题引导，及时处理违规内容。",
    minLogic: 35,
    minExpression: 40,
    detailedAchievements: [
      "负责社区每日内容巡查，处理违规内容，维护社区健康生态。",
      "策划周末话题活动，引导用户分享生活动态，提升社区活跃度。",
    ],
  },
  {
    id: "intern_chayan",
    title: "新媒体运营实习生",
    companyId: "chayan",
    companyName: "茶颜悦色",
    stipend: "140 元/天 · 奶茶自由",
    description: "参与公众号与小红书的内容策划，撰写推文。",
    minLogic: 35,
    minExpression: 45,
    detailedAchievements: [
      "撰写品牌联名活动推文，阅读量突破 5w+。",
      "负责小红书账号日常运营，拍摄产品图并撰写种草文案。",
    ],
  },
  {
    id: "intern_ctrip",
    title: "产品运营实习生",
    companyId: "ctrip",
    companyName: "携程",
    stipend: "200 元/天 · 旅游津贴",
    description: "协助跟进机票/酒店业务线的活动配置与数据复盘。",
    minLogic: 50,
    minExpression: 45,
    detailedAchievements: [
      "配置大促期间的机票优惠券活动，监控领取率与核销率。",
      "分析用户退改签数据，输出优化建议报告。",
    ],
  },
  {
    id: "intern_didi",
    title: "用户增长实习生",
    companyId: "didi",
    companyName: "滴滴",
    stipend: "250 元/天 · 晚餐",
    description: "参与司机端或乘客端的拉新活动策划与执行。",
    minLogic: 55,
    minExpression: 45,
    detailedAchievements: [
      "协助策划司机端拉新奖励活动，通过数据分析优化奖励梯度。",
      "负责地推渠道的数据回收与作弊排查。",
    ],
  },
  {
    id: "intern_iqiyi",
    title: "内容策略实习生",
    companyId: "iqiyi",
    companyName: "爱奇艺",
    stipend: "180 元/天 · 追剧自由",
    description: "分析剧集播放数据，协助制定剧集推广策略。",
    minLogic: 50,
    minExpression: 50,
    detailedAchievements: [
      "分析站内热播剧集的用户画像，为宣发团队提供数据支持。",
      "参与自制综艺的选题策划会，提供年轻用户视角的创意。",
    ],
  },
  {
    id: "intern_zuoyebang",
    title: "用户研究实习生",
    companyId: "zuoyebang",
    companyName: "作业帮",
    stipend: "200 元/天 · 免费晚餐",
    description: "协助进行K12用户访谈，整理用户反馈。",
    minLogic: 45,
    minExpression: 45,
    detailedAchievements: [
      "招募并访谈 20 位初中生家长，挖掘在线辅导痛点。",
      "整理用户反馈录音，输出用户体验地图。",
    ],
  },
  {
    id: "intern_yuanfudao",
    title: "课程产品实习生",
    companyId: "yuanfudao",
    companyName: "猿辅导",
    stipend: "220 元/天 · 零食",
    description: "参与在线课程的标准化课件制作与验收。",
    minLogic: 45,
    minExpression: 40,
    detailedAchievements: [
      "审核并优化小学数学课程的互动课件，提升学生完课率。",
      "跟进直播课现场，收集主讲老师与学生的互动反馈。",
    ],
  },
  {
    id: "intern_gad",
    title: "建筑设计实习生",
    companyId: "gad",
    companyName: "gad",
    stipend: "120 元/天 · 豪宅项目",
    description: "参与高端住宅项目的立面深化与文本制作。",
    minLogic: 40,
    minExpression: 30,
    detailedAchievements: [
      "协助绘制某高端住宅项目的立面大样图。",
      "参与项目汇报文本的排版与分析图绘制。",
    ],
  },
  {
    id: "intern_cushman",
    title: "房地产分析实习生",
    companyId: "cushman",
    companyName: "戴德梁行",
    stipend: "150 元/天 · CBD办公",
    description: "协助撰写写字楼/商业地产市场季度报告。",
    minLogic: 50,
    minExpression: 55,
    detailedAchievements: [
      "收集并整理主要城市的甲级写字楼租金与空置率数据。",
      "协助分析师撰写季度市场报告，翻译部分英文摘要。",
    ],
  },
  {
    id: "intern_tesla",
    title: "产品体验实习生",
    companyId: "tesla",
    companyName: "Tesla",
    stipend: "200 元/天 · 期权梦想",
    description: "参与车辆交付环节的用户教育与体验优化。",
    minLogic: 50,
    minExpression: 50,
    detailedAchievements: [
      "协助交付中心优化车主提车流程，提车满意度提升。",
      "收集用户对车机系统的反馈，翻译并反馈给总部产品团队。",
    ],
  },
  {
    id: "intern_cicc",
    title: "行研分析实习生",
    companyId: "cicc",
    companyName: "中金公司",
    stipend: "300 元/天 · 顶级光环",
    description: "协助分析师进行行业数据搜集与底稿搭建。",
    minLogic: 60,
    minExpression: 45,
    detailedAchievements: [
      "负责新能源汽车行业的数据日报更新，熟练使用Wind终端。",
      "协助撰写深度行业报告的图表绘制与数据核对。",
    ],
  },
  {
    id: "intern_baidu_ai_pm",
    companyId: "baidu",
    title: "AI 产品经理实习生",
    companyName: "百度",
    stipend: "350 元/天 · AI 业务",
    description: "参与搜索或大模型产品的需求分析、用户反馈整理与功能迭代。",
    minLogic: 68,
    minExpression: 62,
    minStructured: 65,
    detailedAchievements: ["整理大模型产品用户反馈并完成需求分级。", "参与搜索功能竞品分析，输出产品优化建议。"],
  },
  {
    id: "intern_ant_business",
    companyId: "antgroup",
    title: "商业分析实习生",
    companyName: "蚂蚁集团",
    stipend: "400 元/天 · 园区餐补",
    description: "围绕支付与数字金融业务搭建分析框架，协助完成经营复盘。",
    minLogic: 75,
    minExpression: 65,
    minStructured: 72,
    detailedAchievements: ["搭建业务指标看板并定位转化漏斗异常。", "协助完成行业研究与季度经营复盘。"],
  },
  {
    id: "intern_meta_uxr",
    companyId: "meta",
    title: "UX Research Intern",
    companyName: "Meta",
    stipend: "600 元/天 · Remote Collaboration",
    description: "参与国际化产品用户研究，从访谈与行为数据中提炼体验洞察。",
    minLogic: 76,
    minExpression: 75,
    minEnglish: 82,
    minStructured: 72,
    detailedAchievements: ["Designed and conducted interviews with cross-market users.", "Synthesized research findings into product recommendations."],
  },
  {
    id: "intern_bain_aci",
    companyId: "bain",
    title: "Associate Consultant Intern",
    companyName: "Bain",
    stipend: "500 元/天 · 项目制",
    description: "协助咨询项目完成市场研究、访谈纪要与问题拆解。",
    minLogic: 80,
    minExpression: 74,
    minEnglish: 68,
    minStructured: 80,
    detailedAchievements: ["完成消费行业市场规模测算与竞品分析。", "将专家访谈整理为结构化项目洞察。"],
  },
  {
    id: "intern_deloitte_consulting",
    companyId: "deloitte",
    title: "Consulting Analyst Intern",
    companyName: "Deloitte",
    stipend: "300 元/天 · 客户项目",
    description: "参与数字化转型项目，协助整理业务流程并制作客户汇报材料。",
    minLogic: 72,
    minExpression: 68,
    minEnglish: 65,
    minStructured: 72,
    detailedAchievements: ["梳理客户现有业务流程并识别关键痛点。", "参与制作数字化转型方案与管理层汇报。"],
  },
  {
    id: "intern_nio_ux_ops",
    companyId: "nio",
    title: "用户体验运营实习生",
    companyName: "蔚来",
    stipend: "300 元/天 · 用户活动",
    description: "参与用户社区与线下空间体验运营，连接产品、服务和用户反馈。",
    minLogic: 62,
    minExpression: 68,
    detailedAchievements: ["协助策划用户中心活动并复盘到场与满意度数据。", "整理车主反馈，推动服务流程体验优化。"],
  },
  {
    id: "intern_li_strategy",
    companyId: "li",
    title: "产品策略实习生",
    companyName: "理想",
    stipend: "350 元/天 · 晚餐班车",
    description: "研究家庭用户出行场景，支持车型功能与产品策略判断。",
    minLogic: 72,
    minExpression: 62,
    minStructured: 70,
    detailedAchievements: ["分析家庭用户出行需求并形成场景地图。", "参与竞品车型功能拆解和策略汇报。"],
  },
  {
    id: "intern_xpeng_cockpit",
    companyId: "xpeng",
    title: "智能座舱产品实习生",
    companyName: "小鹏",
    stipend: "320 元/天 · 通勤班车",
    description: "参与车机交互与智能座舱功能设计，跟踪需求到测试闭环。",
    minLogic: 70,
    minExpression: 58,
    minStructured: 68,
    detailedAchievements: ["绘制车机功能用户旅程并提出交互优化建议。", "跟踪需求评审、测试反馈与版本上线。"],
  },
  {
    id: "intern_byd_planning",
    companyId: "byd",
    title: "产品规划实习生",
    companyName: "比亚迪",
    stipend: "250 元/天 · 食宿补贴",
    description: "协助新能源车型市场研究、用户需求分析与配置规划。",
    minLogic: 65,
    minExpression: 56,
    minStructured: 64,
    detailedAchievements: ["整理新能源细分市场销量与配置数据。", "协助输出目标用户画像和车型配置建议。"],
  },
  {
    id: "intern_citic_ibd",
    companyId: "citic",
    title: "投资银行部实习生",
    companyName: "中信证券",
    stipend: "300 元/天 · 项目补贴",
    description: "协助完成行业研究、申报材料核查与项目底稿整理。",
    minLogic: 78,
    minExpression: 64,
    minEnglish: 68,
    minStructured: 76,
    detailedAchievements: ["核对项目申报材料并维护尽调底稿。", "完成行业数据搜集与可比公司分析。"],
  },
  {
    id: "intern_morgan_ibd",
    companyId: "morgan",
    title: "IBD Summer Analyst",
    companyName: "Morgan Stanley",
    stipend: "650 元/天 · Summer Program",
    description: "参与跨境投融资项目的行业研究、估值分析与材料制作。",
    minLogic: 84,
    minExpression: 75,
    minEnglish: 82,
    minStructured: 82,
    detailedAchievements: ["Built comparable-company analysis for a cross-border transaction.", "Supported pitchbook preparation and financial data verification."],
  },
  {
    id: "intern_beike_product",
    companyId: "beike",
    title: "居住产品实习生",
    companyName: "贝壳找房",
    stipend: "250 元/天 · 居住研究",
    description: "把建筑空间理解转化为线上找房与居住服务产品体验。",
    minLogic: 58,
    minExpression: 55,
    minStructured: 56,
    detailedAchievements: ["梳理用户从搜索房源到线下带看的完整旅程。", "参与户型标签与房源信息展示优化。"],
  },
  {
    id: "intern_iflytek_ai_pm",
    companyId: "iflytek",
    title: "AI 产品实习生",
    companyName: "科大讯飞",
    stipend: "240 元/天 · AI 场景",
    description: "参与语音与大模型产品的场景调研、数据验收和需求设计。",
    minLogic: 62,
    minExpression: 56,
    minStructured: 60,
    detailedAchievements: ["整理教育场景语音交互需求与异常样本。", "协助完成 AI 功能验收标准和需求文档。"],
  },
  {
    id: "intern_dewu_growth",
    companyId: "dewu",
    title: "用户增长实习生",
    companyName: "得物",
    stipend: "260 元/天 · 潮流业务",
    description: "围绕年轻用户完成增长活动配置、数据监测与策略复盘。",
    minLogic: 57,
    minExpression: 55,
    detailedAchievements: ["监测拉新活动漏斗并定位关键流失环节。", "协助设计用户召回实验与活动复盘。"],
  },
  {
    id: "intern_soul_community",
    companyId: "soul",
    title: "社区产品实习生",
    companyName: "Soul",
    stipend: "220 元/天 · 弹性工作",
    description: "参与社交社区互动功能和内容生态治理的产品迭代。",
    minLogic: 48,
    minExpression: 52,
    detailedAchievements: ["分析新用户破冰路径并提出功能优化方案。", "整理社区内容反馈，协助更新治理规则。"],
  },
  {
    id: "intern_moji_ops",
    companyId: "moji",
    title: "产品运营实习生",
    companyName: "墨迹天气",
    stipend: "180 元/天 · 弹性打卡",
    description: "参与天气场景内容运营、用户反馈和功能数据复盘。",
    minLogic: 42,
    minExpression: 44,
    detailedAchievements: ["策划极端天气专题并跟踪用户触达数据。", "整理天气预警功能反馈并推动体验优化。"],
  },
  {
    id: "intern_ecadi_arch",
    companyId: "ecadi",
    title: "建筑设计实习生",
    companyName: "华东建筑设计研究院",
    stipend: "180 元/天 · 项目餐补",
    description: "参与大型公共建筑方案深化、模型推敲与汇报文本制作。",
    minLogic: 45,
    minExpression: 35,
    detailedAchievements: ["参与公共建筑方案模型与分析图绘制。", "协助完成设计竞标文本和汇报材料。"],
  },
  {
    id: "intern_vanke_design_mgmt",
    companyId: "vanke",
    title: "产品设计管理实习生",
    companyName: "万科",
    stipend: "220 元/天 · 地产项目",
    description: "从开发商视角参与住宅产品定位、设计协调与现场巡检。",
    minLogic: 55,
    minExpression: 52,
    minStructured: 52,
    detailedAchievements: ["整理住宅产品竞品调研与户型对标。", "参与设计单位协调会并跟踪问题闭环。"],
  },
  {
    id: "intern_longfor_commercial",
    companyId: "longfor",
    title: "商业空间运营实习生",
    companyName: "龙湖",
    stipend: "210 元/天 · 商场餐补",
    description: "参与商业空间客流分析、活动运营与商户体验优化。",
    minLogic: 52,
    minExpression: 55,
    detailedAchievements: ["分析商场分时客流并提出空间导视优化建议。", "协助执行商业活动并复盘商户与顾客反馈。"],
  },
  {
    id: "intern_cbre_research",
    companyId: "cbre",
    title: "市场研究实习生",
    companyName: "世邦魏理仕",
    stipend: "220 元/天 · CBD办公",
    description: "参与办公、商业与产业地产市场数据研究和报告撰写。",
    minLogic: 57,
    minExpression: 55,
    minEnglish: 60,
    detailedAchievements: ["维护重点城市办公市场租金与空置率数据库。", "协助撰写季度房地产市场研究报告。"],
  },
  {
    id: "intern_jll_consulting",
    companyId: "jll",
    title: "城市与地产咨询实习生",
    companyName: "仲量联行",
    stipend: "230 元/天 · 咨询项目",
    description: "参与城市更新、产业园区与商业地产咨询项目。",
    minLogic: 60,
    minExpression: 58,
    minEnglish: 62,
    minStructured: 58,
    detailedAchievements: ["完成城市更新案例研究与政策信息梳理。", "协助搭建产业园区定位和业态分析框架。"],
  },
];

function getInternshipRequirementGaps(option: InternshipOption, stats: Stats) {
  const gaps = [
    { key: "logic", label: "逻辑能力", value: stats.logic - option.minLogic },
    { key: "expression", label: "表达能力", value: stats.expression - option.minExpression },
  ];
  if (option.minEnglish !== undefined) gaps.push({ key: "english", label: "英语能力", value: stats.english - option.minEnglish });
  if (option.minStructured !== undefined) gaps.push({ key: "structured", label: "结构化思维", value: stats.structured - option.minStructured });
  return gaps;
}

function getInternshipFitInfo(option: InternshipOption, stats: Stats): { label: string; reason: string; color: string } {
  const gaps = getInternshipRequirementGaps(option, stats);
  const weakest = [...gaps].sort((a, b) => a.value - b.value)[0];

  if (weakest.value >= 6) {
    return { label: "匹配", reason: "核心能力达到岗位要求", color: "#81c784" };
  }
  if (weakest.value >= -5) {
    return { label: "可以尝试", reason: weakest.value >= 0 ? "能力基本符合，仍需看经历" : `${weakest.label}略有不足`, color: "#64b5f6" };
  }
  return { label: "冲刺", reason: `${weakest.label}与岗位要求存在差距`, color: "#ef9a9a" };
}

function getInternshipListings(stats: Stats): InternshipOption[] {
  const shuffled = [...INTERNSHIP_OPTIONS];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  const matched = shuffled.filter((option) => getInternshipRequirementGaps(option, stats).every((gap) => gap.value >= -5));
  const stretch = shuffled.filter((option) => !matched.includes(option));
  return [...matched.slice(0, 4), ...stretch.slice(0, 2)].slice(0, 6);
}
function resolveInternshipScreening(
  applications: InternshipApplication[],
  stats: Stats
): InternshipApplication[] {
  return applications.map((application) => {
    if (application.status !== "submitted") return application;
    const option = INTERNSHIP_OPTIONS.find((item) => item.id === application.internshipId);
    if (!option) return { ...application, status: "rejected", message: "岗位已经停止招聘。" };

    const channel = INTERNSHIP_CHANNELS.find((item) => item.id === application.channel);
    const requirementGaps = getInternshipRequirementGaps(option, stats);
    const fitMargin = requirementGaps.reduce((total, gap) => total + gap.value, 0) / requirementGaps.length;
    // 渠道加成：按 expression / network 分档动态计算（official=0）
    const channelBonus = getChannelBonus(application.channel, stats);
    const passChance = Math.max(8, Math.min(88, 38 + fitMargin * 1.7 + channelBonus));

    if (Math.random() * 100 < passChance) {
      return { ...application, status: "interview", interviewStage: "invited", interviewQuestionIndex: 0, interviewAnswers: [], interviewScore: 0, message: "简历通过筛选。HR 已将视频面试邀请发送到你的电脑，请在本回合内处理。" };
    }
    if (Math.random() < 0.3) {
      return { ...application, status: "silent", message: "状态停在“已投递”，没有拒信，也没有下一步。" };
    }

    const weakestRequirement = [...requirementGaps].sort((a, b) => a.value - b.value)[0];
    const reason = weakestRequirement.value < 0
      ? `岗位筛选认为你的${weakestRequirement.label}还没有达到当前要求。`
      : "你的经历并不差，但另一位候选人与岗位更直接相关。";
    return { ...application, status: "rejected", message: `简历筛选未通过。${reason}` };
  });
}
const STANDARD_INTERVIEW_OPTIONS: ComputerInterviewQuestion["options"] = [
  { id: "structured", label: "先给结论，再分点说明判断", hint: "强调逻辑和结构" },
  { id: "honest", label: "坦白未知，并说明学习路径", hint: "强调真实和成长性" },
  { id: "evidence", label: "从具体项目、行动和结果讲起", hint: "强调经历与证据" },
];

function getInternshipInterviewQuestions(option: InternshipOption): ComputerInterviewQuestion[] {
  const title = option.title;
  const roleQuestion = title.includes("产品")
    ? "如果让你改进一款每天使用的产品，你会怎样找到最值得解决的问题？"
    : title.includes("运营") || title.includes("内容") || title.includes("市场") || title.includes("Marcom")
      ? "一次活动数据低于预期，你会如何定位问题并提出下一步动作？"
      : title.includes("研究") || title.includes("分析") || title.includes("咨询") || title.includes("行研")
        ? "面对信息不完整的问题，你会如何拆解并形成一个可信的结论？"
        : title.includes("设计") || title.includes("体验")
          ? "请挑一个作品，说明你如何从模糊需求推进到最终方案。"
          : "遇到一项自己从未做过的任务时，你会如何快速上手并交付？";

  return [
    {
      prompt: "请先简单介绍一下自己，并说说为什么申请这个岗位。",
      context: `面试官想判断你的转行动机是否清楚，以及你对 ${option.title} 的理解。`,
      options: STANDARD_INTERVIEW_OPTIONS,
    },
    {
      prompt: "讲一次你在团队中遇到分歧或压力，并最终推动事情向前的经历。",
      context: "请尽量说清当时的目标、你采取的行动和实际结果。",
      options: STANDARD_INTERVIEW_OPTIONS,
    },
    {
      prompt: roleQuestion,
      context: `这是一道与 ${option.companyName} · ${option.title} 更相关的岗位问题。`,
      options: STANDARD_INTERVIEW_OPTIONS,
    },
  ];
}
// ================================================================
// SECTION 8: 子组件
// ================================================================

function StatBar({ statKey, value, delta }: { statKey: StatKey; value: number; delta?: number }) {
  const meta = STAT_META[statKey];
  const showDelta = delta !== undefined && delta !== 0;

  let warning = "";
  if (statKey === 'stress' && value < 15) warning = "警告：精神防线即将崩溃！";
  if (statKey === 'selfDoubt' && value > 85) warning = "警告：自我怀疑濒临极限！";
  if (statKey === 'ageAnxiety' && value > 85) warning = "警告：年龄焦虑已达红线！";

  return (
    <div className="mb-2">
      <div className="flex justify-between items-center mb-0.5">
        <span className="text-[13px]" style={{ color: "rgba(200,220,255,0.55)", fontFamily: "'Noto Sans SC', sans-serif" }}>
          {meta.label}
        </span>
        <div className="flex items-center gap-1.5">
          {showDelta && (
            <span
              className="text-[12px]"
              style={{ color: delta! > 0 ? (meta.positive ? "#4ade80" : "#f87171") : (meta.positive ? "#f87171" : "#4ade80") }}
            >
              {delta! > 0 ? `+${delta}` : delta}
            </span>
          )}
          <span className="text-[13px] tabular-nums" style={{ color: "rgba(200,220,255,0.8)" }}>
            {value}
          </span>
        </div>
      </div>
      <div className="h-1 rounded-full" style={{ background: "rgba(255,255,255,0.07)" }}>
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${value}%`, background: meta.color, opacity: meta.positive ? 1 : 0.85 }}
        />
      </div>
      {warning && (
        <div className="flex items-start gap-1 mt-1 text-[10px] leading-tight text-red-400 animate-pulse">
          <TriangleAlert size={10} className="shrink-0 mt-0.5" />
          <span>{warning}</span>
        </div>
      )}
    </div>
  );
}

function DeltaBadge({ statKey, value }: { statKey: StatKey; value: EffectValue }) {
  const meta = (STAT_META as any)[statKey] || { label: String(statKey), positive: true, color: "#f472b6" };
  const scale = meta?.yuanScale ?? 1;
  const isYuan = !!meta?.yuanScale;

  let numericValue = 0;
  let displayValue = "";

  if (Array.isArray(value)) {
    const [min, max] = value;
    numericValue = (min + max) / 2;
    if (isYuan) {
      const minY = min * scale;
      const maxY = max * scale;
      displayValue = min > 0
        ? `+¥${minY.toLocaleString("zh-CN")}~¥${maxY.toLocaleString("zh-CN")}`
        : `-¥${Math.abs(minY).toLocaleString("zh-CN")}~¥${Math.abs(maxY).toLocaleString("zh-CN")}`;
    } else {
      displayValue = min > 0 ? `+${min}~${max}` : `${min}~${max}`;
    }
  } else {
    numericValue = value as number;
    if (isYuan) {
      const yuan = numericValue * scale;
      displayValue = yuan > 0
        ? `+¥${yuan.toLocaleString("zh-CN")}`
        : `-¥${Math.abs(yuan).toLocaleString("zh-CN")}`;
    } else {
      displayValue = numericValue > 0 ? `+${numericValue}` : `${numericValue}`;
    }
  }

  const positive = meta.positive ? numericValue > 0 : numericValue < 0;

  return (
    <span
      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[13px]"
      style={{
        background: positive ? "rgba(74,222,128,0.12)" : "rgba(248,113,113,0.12)",
        color: positive ? "#4ade80" : "#f87171",
        border: `1px solid ${positive ? "rgba(74,222,128,0.2)" : "rgba(248,113,113,0.2)"}`,
      }}
    >
      {numericValue > 0 ? <TrendingUp size={10} /> : <TrendingDown size={10} />}
      {displayValue}{!isYuan && ` ${meta.label}`}
    </span>
  );
}

// ================================================================
// SECTION 9: 个人简历组件 (ResumeView)
// ================================================================

type InternshipEditableDetails = Pick<InternshipOption, "stipend" | "description" | "detailedAchievements">;

function EditableInternshipDetails({
  internship,
  onSave,
}: {
  internship: InternshipOption;
  onSave: (internshipId: string, updates: InternshipEditableDetails) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [stipendDraft, setStipendDraft] = useState(internship.stipend);
  const [descriptionDraft, setDescriptionDraft] = useState(internship.description);
  const [achievementsDraft, setAchievementsDraft] = useState((internship.detailedAchievements ?? []).join("\n"));

  const resetDrafts = useCallback(() => {
    setStipendDraft(internship.stipend);
    setDescriptionDraft(internship.description);
    setAchievementsDraft((internship.detailedAchievements ?? []).join("\n"));
  }, [internship.stipend, internship.description, internship.detailedAchievements]);

  useEffect(() => {
    if (!isEditing) resetDrafts();
  }, [isEditing, resetDrafts]);

  const saveDetails = () => {
    if (!stipendDraft.trim()) return;
    onSave(internship.id, {
      stipend: stipendDraft.trim(),
      description: descriptionDraft.trim(),
      detailedAchievements: achievementsDraft
        .split(/\r?\n/)
        .map((achievement) => achievement.trim())
        .filter(Boolean),
    });
    setIsEditing(false);
  };

  if (isEditing) {
    return (
      <div className="mt-2 space-y-3 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.025)", border: "1px solid rgba(201,168,76,0.35)" }}>
        <label className="block">
          <span className="mb-1.5 block text-[11px] tracking-wider" style={{ color: "rgba(198,207,234,0.62)" }}>薪资 / 补贴</span>
          <input
            value={stipendDraft}
            onChange={(event) => setStipendDraft(event.target.value)}
            maxLength={80}
            autoFocus
            className="w-full rounded-lg px-3 py-2 text-[13px] outline-none transition-colors focus:border-[#c9a84c]"
            style={{ background: "rgba(255,255,255,0.035)", border: "1px solid rgba(255,255,255,0.09)", color: "#f1f3fb" }}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] tracking-wider" style={{ color: "rgba(198,207,234,0.62)" }}>经历描述</span>
          <textarea
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            maxLength={400}
            rows={4}
            className="w-full resize-y rounded-lg px-3 py-2.5 text-[13px] leading-relaxed outline-none transition-colors focus:border-[#c9a84c]"
            style={{ background: "rgba(255,255,255,0.035)", border: "1px solid rgba(255,255,255,0.09)", color: "#f1f3fb" }}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] tracking-wider" style={{ color: "rgba(198,207,234,0.62)" }}>项目成果（每行一条）</span>
          <textarea
            value={achievementsDraft}
            onChange={(event) => setAchievementsDraft(event.target.value)}
            maxLength={800}
            rows={5}
            placeholder="例如：优化关键流程，核心指标提升 20%"
            className="w-full resize-y rounded-lg px-3 py-2.5 text-[13px] leading-relaxed outline-none transition-colors focus:border-[#c9a84c]"
            style={{ background: "rgba(255,255,255,0.035)", border: "1px solid rgba(255,255,255,0.09)", color: "#f1f3fb" }}
          />
        </label>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            data-cancel-internship-edit="true"
            onClick={() => { resetDrafts(); setIsEditing(false); }}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[11px] transition-colors hover:bg-white/5"
            style={{ color: "rgba(198,207,234,0.75)", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <X size={12} /> 取消
          </button>
          <button
            type="button"
            onClick={saveDetails}
            disabled={!stipendDraft.trim()}
            className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-[11px] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            style={{ background: "#c9a84c", color: "#07101d" }}
          >
            <Check size={12} /> 保存全部修改
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-2 rounded-lg px-3 py-2.5" style={{ background: "rgba(255,255,255,0.018)", border: "1px solid rgba(255,255,255,0.045)" }}>
      <p className="text-[13px] leading-relaxed" style={{ color: "rgba(198,207,234,0.68)" }}>
        {internship.description || "暂无经历描述"}
      </p>
      {internship.detailedAchievements && internship.detailedAchievements.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px]" style={{ color: "rgba(200,220,255,0.6)" }}>
          {internship.detailedAchievements.map((achievement, index) => <li key={index}>{achievement}</li>)}
        </ul>
      )}
      <button
        type="button"
        data-export-hidden="true"
        onClick={() => setIsEditing(true)}
        className="mt-3 inline-flex items-center gap-1 text-[11px] opacity-70 transition-opacity hover:opacity-100"
        style={{ color: "#c9a84c" }}
      >
        <Pencil size={11} /> 编辑薪资、描述与项目成果
      </button>
    </div>
  );
}
function ResumeView({
  character,
  stats,
  pastInternships,
  onUpdateInternshipDetails,
  onClose,
}: {
  character: CharacterInfo;
  stats: Stats;
  pastInternships: InternshipOption[];
  onUpdateInternshipDetails: (internshipId: string, updates: InternshipEditableDetails) => void;
  onClose: () => void;
}) {
  const bg = "#050814";
  const card = "rgba(7, 12, 28, 0.9)";
  const border = "rgba(201,168,76,0.24)";
  const textPrimary = "#f1f3fb";
  const textSecondary = "rgba(198,207,234,0.68)";
  const accent = "#c9a84c";

  return (
    <div
      className="flex flex-col h-full overflow-y-auto"
      style={{ color: textPrimary, fontFamily: "'Noto Sans SC', sans-serif" }}
    >
      <div className="w-full relative">
        <p className="text-[13px] tracking-[0.3em] uppercase mb-6 text-center" style={{ color: accent }}>
          个人简历 · CONFIDENTIAL
        </p>

        <div className="rounded-2xl p-6 mb-4" style={{ background: card, border: "1px solid " + border }}>
          <p className="text-[11px] tracking-[0.22em] uppercase mb-2" style={{ color: textSecondary }}>姓名 / NAME</p>
          <p className="text-[28px] leading-tight" style={{ color: textPrimary, fontFamily: "'Noto Serif SC', serif" }}>
            {character.name || "未命名同学"}
          </p>
        </div>

        {/* 基础信息 */}
        <div className="rounded-2xl p-6 mb-6" style={{ background: card, border: `1px solid ${border}` }}>
          <p className="text-[12px] tracking-widest uppercase mb-4" style={{ color: textSecondary }}>
            教育背景
          </p>
          <div className="flex flex-col gap-5">
            <div>
              <p className="text-[13px] mb-1.5" style={{ color: textSecondary }}>本科</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[16px] leading-tight">{character.undergradSchool}</span>
                <span className="text-[11px] px-1.5 py-0.5 rounded leading-none shrink-0" style={{ background: `${TIER_COLORS[character.undergradTier]}20`, color: TIER_COLORS[character.undergradTier] }}>
                  {TIER_LABELS[character.undergradTier]}
                </span>
              </div>
            </div>
            <div>
              <p className="text-[13px] mb-1.5" style={{ color: textSecondary }}>硕士</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[16px] leading-tight">{character.masterSchool}</span>
                {character.isOverseas ? (
                  <span className="text-[11px] px-1.5 py-0.5 rounded leading-none shrink-0" style={{ background: "#4a9eff20", color: "#4a9eff" }}>海外留学</span>
                ) : (
                  <span className="text-[11px] px-1.5 py-0.5 rounded leading-none shrink-0" style={{ background: `${TIER_COLORS[character.masterTier]}20`, color: TIER_COLORS[character.masterTier] }}>
                    {TIER_LABELS[character.masterTier]}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 实习与项目经历 */}
        <div className="rounded-2xl p-6 mb-6" style={{ background: card, border: `1px solid ${border}` }}>
          <p className="text-[12px] tracking-widest uppercase mb-4" style={{ color: textSecondary }}>
            实习与项目经历
          </p>
          {pastInternships.length === 0 ? (
            <div className="py-6 text-center rounded-lg" style={{ background: "rgba(255,255,255,0.02)" }}>
              <p className="text-[14px] opacity-50">暂无实习经历，简历略显苍白。</p>
            </div>
          ) : (
            <div className="space-y-4">
              {[...pastInternships].reverse().map((internship, idx) => (
                <div key={`${internship.id}-${idx}`} className="pb-4 border-b last:border-0 last:pb-0" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
                  <div className="flex justify-between items-start mb-1">
                    <h4 className="text-[18px] text-white" style={{ fontFamily: "'Noto Serif SC', serif" }}>{internship.companyName}</h4>
                    <span className="text-[13px]" style={{ color: accent }}>{internship.stipend.split(' · ')[0]}</span>
                  </div>
                  <p className="text-[14px] mb-2" style={{ color: "rgba(180,200,240,0.85)" }}>
                    {internship.title}
                  </p>
                  <EditableInternshipDetails internship={internship} onSave={onUpdateInternshipDetails} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ================================================================
// SECTION 10: 主游戏组件
// ================================================================

interface MentorProfileEntry {
  label: string;
  value: string;
}
interface MentorProfileSection {
  title: string;
  entries: MentorProfileEntry[];
}
interface MentorProfile {
  personalInfo: MentorProfileEntry[];        // 个人信息
  education: { period: string; desc: string }[];   // 教育背景
  experience: { period: string; desc: string }[];  // 工作经历
  research: string[];                        // 研究方向
  works: string[];                           // 代表作品/课题
  awards: string[];                          // 获奖
  studentReviews: { stars: number; text: string }[]; // 学生评价
  quote: string;                             // 一句名言
  personality: string;                       // 性格标签描述
}

type MentorGender = "male" | "female";

interface Mentor {
  id: string;
  name: string;          // 默认重组名（真实学者名重组，如"齐廷宝"=齐康×杨廷宝）
  namePool: string[];    // 候选重组名池，每局随机命中其一
  customName?: string;   // 玩家自定义名（可选，填了就用这个）
  gender: MentorGender;  // 随本局实际抽中的导师姓名确定
  title: string;
  description: string;
  bonuses: Partial<Record<StatKey, EffectValue>>;
  emoji: string;
  image: string;
  profile: MentorProfile;
  /** 按名字索引的专属简历，优先级高于 profile（namePool 中其他名字的差异化简历） */
  profileByName?: Record<string, MentorProfile>;
}

const FEMALE_MENTOR_NAMES = new Set(["钱晓茜", "朱薇亚"]);

function getMentorGender(name: string): MentorGender {
  return FEMALE_MENTOR_NAMES.has(name) ? "female" : "male";
}

function resolveMentorName(mentor: Mentor | null): string {
  return mentor?.customName?.trim() || mentor?.name?.trim() || "导师";
}

function personalizeMentorText(text: string, mentor: Mentor | null): string {
  const genderTwist = mentor?.gender === "male"
    ? "而她现在已经变成男的了，具体的你也不太清楚……"
    : "";
  return text
    .replaceAll("{{mentorName}}", resolveMentorName(mentor))
    .replaceAll("{{mentorGenderTwist}}", genderTwist);
}

interface MentorGameplayDetail {
  archetype: string;
  verdict: string;
  bestFor: string[];
  strengths: string[];
  tradeoffs: string[];
}

const MENTOR_GAMEPLAY_DETAILS: Record<string, MentorGameplayDetail> = {
  academic: {
    archetype: "高压学术 · 论文保底最强",
    verdict: "用更难的前期，换最扎实的专业与毕业论文起点。",
    bestFor: ["建筑史与学术路线", "设计院 / 读博", "愿意稳定维护导师关系的玩家"],
    strengths: [
      "四类导师中论文初始分最高，毕业线压力最小",
      "建筑专业力与逻辑推理开局领先，适合深耕本专业",
      "办公室出现率最高，主动汇报与请教更稳定",
    ],
    tradeoffs: [
      "开局心理抗压与导师好感同时下降，前期容错最低",
      "好感越高越不愿收普通礼物；送钱路径也极难成功",
    ],
  },
  hands_off: {
    archetype: "自由放养 · 转行准备最宽松",
    verdict: "时间与空间最自由，但论文和专业成长主要靠自觉。",
    bestFor: ["产品 / 互联网转行", "人脉与逻辑路线", "自驱力强、能独立规划的玩家"],
    strengths: [
      "人脉、逻辑与心理抗压同步提升，转行准备非常舒服",
      "普通礼物接受率相对稳定，师生相处边界宽松",
      "低管理强度，适合把行动投入实习、求职与社交",
    ],
    tradeoffs: [
      "论文初始分为 0，四类导师中最低",
      "办公室出现率仅 30%，临时求助很容易扑空；建筑专业力也会下降",
    ],
  },
  practice: {
    archetype: "工程实务 · 资源与现金最均衡",
    verdict: "开局最稳健，兼顾建筑就业、转行执行力与经济缓冲。",
    bestFor: ["设计院 / 工程实务", "稳健发育", "看重资金与执行力的玩家"],
    strengths: [
      "结构化思维、储蓄资金与建筑专业力同时增长",
      "降低自我怀疑，前期心理与经济容错都很高",
      "四类导师中最容易接受礼物或现金，办公室也较常在",
    ],
    tradeoffs: [
      "论文初始优势只属中等，需要后续主动补学术分",
      "专长偏项目落地，对英语、表达等转行硬指标没有直接加成",
    ],
  },
  overseas: {
    archetype: "国际前沿 · 外企表达最强",
    verdict: "语言、表达与国际人脉成型最快，适合明确的全球化路线。",
    bestFor: ["外企 / 海外机会", "跨学科与表达路线", "希望缓解年龄焦虑的玩家"],
    strengths: [
      "英语与口头表达获得四类导师中最集中的专项提升",
      "兼顾人脉，并直接降低同辈焦虑",
      "论文初始分仅次于学术型，毕业准备相对稳妥",
    ],
    tradeoffs: [
      "师生边界感最强，普通礼物与现金的拒收率最高",
      "办公室出现率 80%，海外交流期间可能扑空；没有建筑专业力直增",
    ],
  },
};

/** 显示用名字：优先 customName，否则默认 name */
function mentorDisplayName(m: Mentor | null): string | null {
  if (!m) return null;
  return (m.customName && m.customName.trim()) ? m.customName.trim() : m.name;
}

function mentorAvatar(m: Mentor | null): string {
  if (!m) return "./assets/visuals/npcs/professor_academic.webp";
  const actualName = (m.customName && m.customName.trim()) ? m.customName.trim() : m.name;
  switch (actualName) {
    // 传统学术型 (academic)
    case "齐廷宝":
      return "./assets/visuals/npcs/professor_academic.webp";
    case "童敦桢":
      return "./assets/visuals/npcs/professor_academic_tong.webp"; // 海浪画
    case "葛慎康":
      return "./assets/visuals/npcs/professor_academic_ge.webp"; // 茶杯与线装书
    case "朱薇亚":
      return "./assets/visuals/npcs/professor_academic_zhu.webp"; // 青花瓷瓶白梅

    // 放养自由型 (hands_off)
    case "钱晓茜":
      return "./assets/visuals/npcs/professor_hands_off.webp";
    case "沈剑葳":
      return "./assets/visuals/npcs/professor_hands_off_shen.webp"; // 红发卡通
    case "李诸葛":
      return "./assets/visuals/npcs/professor_hands_off_li.webp"; // 图纸上睡觉的猫
    case "旸葳":
      return "./assets/visuals/npcs/professor_hands_off_yang.webp"; // 水彩朝阳山脉

    // 实践工程型 (practice)
    case "程恺":
      return "./assets/visuals/npcs/professor_practice.webp";
    case "何建民":
      return "./assets/visuals/npcs/professor_practice_he.webp"; // 鲸鱼雕塑
    case "崔泰宁":
      return "./assets/visuals/npcs/professor_practice_cui.webp"; // 混凝土高楼与蓝天
    case "恺宁":
      return "./assets/visuals/npcs/professor_practice_kai.webp"; // 蓝图、比例尺与眼镜

    // 海归前沿型 (overseas)
    case "常彤":
      return "./assets/visuals/npcs/professor_overseas.webp";
    case "张青":
      return "./assets/visuals/npcs/professor_overseas_zhang.webp"; // 城市夜景
    case "庄惟":
      return "./assets/visuals/npcs/professor_overseas_zhuang.webp"; // 极简包豪斯几何海报
    case "彤青":
      return "./assets/visuals/npcs/professor_overseas_tong.webp"; // 跨海大桥鸟瞰

    default:
      switch (m.id) {
        case "hands_off":
          return "./assets/visuals/npcs/professor_hands_off.webp";
        case "practice":
          return "./assets/visuals/npcs/professor_practice.webp";
        case "overseas":
          return "./assets/visuals/npcs/professor_overseas.webp";
        case "academic":
        default:
          return "./assets/visuals/npcs/professor_academic.webp";
      }
  }
}


const MENTORS: Mentor[] = [
  {
    id: "academic",
    image: "./assets/visuals/mentors/academic.webp",
    // 名字池全部重组自东大/建筑学界院士级学者：
    //   齐廷宝 = 齐康×杨廷宝 / 童敦桢 = 童寯×刘敦桢 / 葛慎康 = 葛明×齐康 / 朱薇亚 = 朱光亚×陈薇
    name: "齐廷宝",
    namePool: ["齐廷宝", "童敦桢", "葛慎康", "朱薇亚"],
    gender: "male",
    title: "国家级重点课题负责人",
    description: "专注学术深度与专业度，对图纸质量要求极高。能显著提升你的建筑底蕴，但由于其严苛性格，初始好感度较低且学术压力巨大。",
    emoji: "🏛️",
    bonuses: { arch: 15, logic: 5, stress: -10, mentorFavorability: -10 },
    profile: {
      personalInfo: [
        { label: "出生年份", value: "1962" },
        { label: "籍贯", value: "江苏南京" },
        { label: "职称", value: "教授 / 博士生导师" },
        { label: "所在单位", value: "东南大学建筑学院" },
        { label: "办公室", value: "前工房 305（挂牌「请勿打扰」）" },
        { label: "联系方式", value: "qi.tb@seu.arch.edu.cn" },
      ],
      education: [
        { period: "1979 — 1983", desc: "南京工学院（现东南大学）建筑学本科" },
        { period: "1983 — 1986", desc: "南京工学院 建筑历史与理论 硕士" },
        { period: "1986 — 1990", desc: "南京工学院 建筑历史与理论 博士（导师：杨廷宝）" },
        { period: "1991 — 1993", desc: "意大利罗马大学 访问学者" },
      ],
      experience: [
        { period: "1993 — 2001", desc: "东南大学建筑系 讲师 → 副教授" },
        { period: "2001 — 2010", desc: "东南大学建筑学院 教授、博士生导师" },
        { period: "2010 — 至今", desc: "国家级重点课题《中国传统建筑形制流变研究》首席专家" },
      ],
      research: [
        "中国传统建筑形制与法式制度",
        "唐宋木构建筑营造体系",
        "建筑遗产保护的理论与方法",
        "东方建筑史比较研究",
      ],
      works: [
        "《营造法式解读（修订版）》——商务印书馆，2018",
        "《唐宋木构建筑形制流变研究》——中国建筑工业出版社，2015",
        "国家级课题：中国传统建筑形制数据库建设（2010-2020）",
        "南京某历史街区保护更新工程（主持设计）",
      ],
      awards: [
        "全国优秀博士学位论文指导教师（2012、2015、2019）",
        "中国建筑学会建筑教育奖（2016）",
        "国家科技进步二等奖（2014，排名 3/10）",
        "国务院政府特殊津贴专家",
      ],
      studentReviews: [
        { stars: 1, text: "组会从下午两点开到晚上十一点。他说这是'思维的密度'。" },
        { stars: 2, text: "画了三个月的图，他只说了两个字：'重画'。" },
        { stars: 5, text: "真的跟他学到东西了，但代价是头发。我现在发际线和唐宋斗栱一样后退。" },
        { stars: 4, text: "看似冷酷，其实半夜会给你发修改建议。只是语气依然像判决书。" },
      ],
      quote: "做学问要耐得住寂寞——但更重要的是，你要配得上寂寞。",
      personality: "完美主义 / 严苛 / 慢热 / 极度护短 / 表面冷面实则深夜给学生发修改建议",
    },
    profileByName: {
      "童敦桢": {
        personalInfo: [
          { label: "出生年份", value: "1957" },
          { label: "籍贯", value: "江苏扬州" },
          { label: "职称", value: "教授 / 博士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "前工房 412（门口贴着宋《营造法式》石印复制页）" },
          { label: "联系方式", value: "tong.dz@seu.arch.edu.cn（发邮件最好附上你的研究摘要）" },
        ],
        education: [
          { period: "1977 — 1981", desc: "南京工学院（现东南大学）建筑学本科（恢复高考后首届）" },
          { period: "1981 — 1984", desc: "南京工学院 建筑历史与理论 硕士（导师：刘敦桢弟子林华）" },
          { period: "1984 — 1989", desc: "同济大学 建筑历史与理论 博士" },
          { period: "1994 — 1995", desc: "日本东京大学 访问研究员（专攻和汉建筑比较）" },
        ],
        experience: [
          { period: "1989 — 1997", desc: "东南大学建筑学院 讲师 → 副教授" },
          { period: "1997 — 2010", desc: "东南大学建筑学院 教授、博士生导师" },
          { period: "2010 — 至今", desc: "国家重点课题《宋代木构建筑形制地域分化研究》首席专家" },
        ],
        research: [
          "宋代木构建筑形制与地域分化",
          "中日传统建筑比较研究",
          "近代建筑史文献整理与校勘",
          "古代建筑测绘与数字化记录",
        ],
        works: [
          "《宋代木构技术的地域差异》——东南大学出版社，2012",
          "《南方宋代建筑遗构考察报告》——文物出版社，2016",
          "主持浙赣古建测绘专项课题，积累实测数据三万余条",
          "《建筑历史研究方法论纲》（合著）——中国建筑工业出版社，2020",
        ],
        awards: [
          "全国文物保护先进个人（2015）",
          "中国建筑学会建筑史学分会优秀著作奖（2013）",
          "东南大学首届「研究生最喜爱导师」（2018）",
          "国务院政府特殊津贴专家",
        ],
        studentReviews: [
          { stars: 5, text: "他要求每张测绘图比例必须精确到毫米。我们爬遍了江浙的祠堂寺庙，但收获是真实的。" },
          { stars: 3, text: "组会发言必须引用一手文献，不能二手转引。查史料到崩溃，但确实练就了真功夫。" },
          { stars: 4, text: "沉默是他组会上最常见的状态。沉默五秒之后说的话，通常值得你记一辈子。" },
          { stars: 5, text: "他不是在培养学生，他是在培养接班人。跟他三年，我知道了什么叫'史学责任'。" },
        ],
        quote: "你的脚踩过那根柱础，才有资格在纸上谈论它。",
        personality: "严谨 / 守正 / 话少但字字有重量 / 极度重视田野考察 / 师门传承感极强",
      },
      "葛慎康": {
        personalInfo: [
          { label: "出生年份", value: "1966" },
          { label: "籍贯", value: "安徽芜湖" },
          { label: "职称", value: "教授 / 博士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "建筑馆 503（书架乱，但他知道每本书在哪）" },
          { label: "联系方式", value: "ge.sk@seu.arch.edu.cn（批评性回复是家常便饭）" },
        ],
        education: [
          { period: "1984 — 1988", desc: "合肥工业大学建筑学本科" },
          { period: "1988 — 1991", desc: "东南大学 建筑历史与理论 硕士" },
          { period: "1991 — 1996", desc: "东南大学 建筑历史与理论 博士（导师：齐康）" },
          { period: "1998 — 2000", desc: "德国卡塞尔大学 洪堡学者" },
        ],
        experience: [
          { period: "1996 — 2004", desc: "东南大学建筑学院 讲师 → 副教授" },
          { period: "2004 — 至今", desc: "东南大学建筑学院 教授、博士生导师" },
        ],
        research: [
          "中国近现代建筑理论的批判性研究",
          "建筑现代性的中国语境",
          "西方建筑理论的译介与本土化",
          "建筑批评的方法论",
        ],
        works: [
          "《现代性与中国建筑：1950-2000》——同济大学出版社，2014",
          "《批判的建筑史：一种方法论的讨论》——东南大学出版社，2018",
          "译著：《建筑批评学》（德文原著）——中国建筑工业出版社，2010",
          "创办学术期刊《建筑批评》（季刊）",
        ],
        awards: [
          "中国建筑学会建筑教育特别贡献奖（2017）",
          "入选教育部「长江学者」特聘教授",
          "德国洪堡基金会研究奖学金",
        ],
        studentReviews: [
          { stars: 4, text: "他会把你的论文初稿批得体无完肤，但那种批评是有建设性的。你哭过之后，你会知道他是对的。" },
          { stars: 3, text: "组会气氛很像答辩。他会问你'你这句话的理论来源是什么'，你最好有准备。" },
          { stars: 5, text: "跟他学了三年，我现在看任何建筑方案都会先问'它背后的意识形态是什么'。这是一种改变了我人生的习惯。" },
          { stars: 2, text: "他对学生的'独立思考'要求极高，但有时候会让人觉得，自己想的任何东西都是浅薄的。" },
        ],
        quote: "批评不是否定——批评是认真对待。你若不批评，说明你根本不在乎。",
        personality: "犀利 / 理论型 / 爱质疑 / 逻辑感极强 / 培养批判思维 / 偶尔刻薄但真心为学生",
      },
      "朱薇亚": {
        personalInfo: [
          { label: "出生年份", value: "1970" },
          { label: "籍贯", value: "江苏南京" },
          { label: "职称", value: "教授 / 博士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "中大院 301（有一盆常青藤和几张古建筑拓片）" },
          { label: "联系方式", value: "zhu.wy@seu.arch.edu.cn（态度温和，但标准不低）" },
        ],
        education: [
          { period: "1988 — 1992", desc: "东南大学建筑学本科" },
          { period: "1992 — 1995", desc: "东南大学 建筑历史与理论 硕士（导师：陈薇）" },
          { period: "1995 — 1999", desc: "东南大学 建筑历史与理论 博士" },
          { period: "2003 — 2005", desc: "法国巴黎第一大学 访问学者（专攻建筑遗产保护理论）" },
        ],
        experience: [
          { period: "1999 — 2006", desc: "东南大学建筑学院 讲师 → 副教授" },
          { period: "2006 — 至今", desc: "东南大学建筑学院 教授、博士生导师；兼任江苏省文物保护专家组成员" },
        ],
        research: [
          "中国古代建筑的礼制与空间秩序",
          "明清官式建筑研究",
          "建筑遗产保护理论与实践",
          "建筑史的性别视角与社会史方法",
        ],
        works: [
          "《明代官式建筑的礼制空间研究》——中国建筑工业出版社，2013",
          "《遗产保护的中国路径》——东南大学出版社，2019",
          "主持南京某明代官衙建筑修缮保护工程（2016）",
          "《建筑的性别史：一种被忽略的视角》——《建筑学报》，2021",
        ],
        awards: [
          "中国建筑史学会女性建筑师特别贡献奖（2018）",
          "江苏省优秀博士学位论文指导教师（2016、2020）",
          "东南大学教学名师（2015）",
          "法国文化骑士勋章（建筑遗产贡献，2022）",
        ],
        studentReviews: [
          { stars: 5, text: "她是我见过的最有耐心的导师。你卡住的时候，她不批评，她跟你一起想。" },
          { stars: 5, text: "改论文的时候，她的批注比正文还长。但那些批注是真正的学术指导，不是挑剔。" },
          { stars: 4, text: "她会给你推荐很多看起来不相关的书，但等你做完论文，你会明白为什么。" },
          { stars: 3, text: "对礼制和等级制度非常执着，偶尔会让人觉得'老师你能不能讲一点现代的'。但她的知识是真的扎实。" },
        ],
        quote: "建筑留存的，不只是形制，还有那个时代的人对世界的理解方式。",
        personality: "温和 / 细腻 / 学术品位高雅 / 极具耐心 / 女性视角独到 / 培养人文关怀",
      },
    },
  },
  {
    id: "hands_off",
    image: "./assets/visuals/mentors/hands-off.webp",
    // 名字池重组自东大建筑学院相关学者：
    //   钱晓茜 = 钱锋×汪晓茜 / 沈剑葳 = 沈旸×张剑葳 / 李诸葛 = 李海清×诸葛净 / 旸葳 = 沈旸×张剑葳
    name: "钱晓茜",
    namePool: ["钱晓茜", "沈剑葳", "李诸葛", "旸葳"],
    gender: "female",
    title: "自由主义学术推崇者",
    description: "很少管学生，给了你极大的自我探索空间。适合发展人脉与逻辑思维，环境宽松，压力极小，但也需要你更自律地维持专业输出。",
    emoji: "🪁",
    bonuses: { network: 10, logic: 10, stress: 10, arch: -5 },
    profile: {
      personalInfo: [
        { label: "出生年份", value: "1978" },
        { label: "籍贯", value: "浙江杭州" },
        { label: "职称", value: "副教授 / 硕士生导师" },
        { label: "所在单位", value: "东南大学建筑学院" },
        { label: "办公室", value: "中大院 212（门常年开着，里面没人）" },
        { label: "联系方式", value: "q.xx@seu.arch.edu.cn（回复周期：3-14 个工作日）" },
      ],
      education: [
        { period: "1996 — 2000", desc: "东南大学建筑学本科" },
        { period: "2000 — 2003", desc: "东南大学 建筑历史与理论 硕士" },
        { period: "2004 — 2007", desc: "瑞典皇家理工（KTH）建筑史 博士" },
        { period: "2007 — 2009", desc: "瑞士苏黎世联邦理工（ETH）博士后" },
      ],
      experience: [
        { period: "2009 — 2015", desc: "东南大学建筑学院 讲师 → 副教授" },
        { period: "2015 — 至今", desc: "近代建筑史研究方向带头人之一（但很少开会）" },
      ],
      research: [
        "中国近代建筑史与中西建筑交流",
        "近代建筑师群体研究",
        "江南近代城市形态演变",
        "建筑史的叙事学与图像学方法",
      ],
      works: [
        "《近代中国建筑师的海外经历研究》——中国建筑工业出版社，2019",
        "《江南近代城市建筑形态（1840-1949）》——东南大学出版社，2017",
        "策划：近代建筑师群体口述史展（2021，上海）",
        "专栏「建筑史的边角料」（某建筑类公众号，月更，有时季更）",
      ],
      awards: [
        "中国建筑学会青年学者奖（2014）",
        "近代建筑史专业委员会理事",
        "学生票选「最想请他喝茶」导师 Top 3（2018-2023 连续六年）",
      ],
      studentReviews: [
        { stars: 5, text: "一个学期见三次面。每次见面他都说'你自己看着办'。但毕业论文他真的逐字看。" },
        { stars: 4, text: "存在感约等于图书馆的猫——你知道他在，但你很少见到。" },
        { stars: 3, text: "自由是真自由，但没人管的时候，你需要惊人的自律。我差点废了。" },
        { stars: 5, text: "他不催你，但你会在某个深夜突然意识到：再不做就来不及了。这是一种高级的负罪感教育。" },
      ],
      quote: "我不需要管你——但你需要对你自己负责。做不到的话，门在那边。",
      personality: "散漫 / 随性 / 表面不在乎实则暗中观察 / 学术品味极高 / 社交达人",
    },
    profileByName: {
      "沈剑葳": {
        personalInfo: [
          { label: "出生年份", value: "1981" },
          { label: "籍贯", value: "浙江宁波" },
          { label: "职称", value: "副教授 / 硕士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "建筑馆 308（有一把吉他靠在角落，从来不解释）" },
          { label: "联系方式", value: "shen.jw@seu.arch.edu.cn（或在某建筑类播客节目找到他）" },
        ],
        education: [
          { period: "1999 — 2003", desc: "东南大学建筑学本科" },
          { period: "2003 — 2006", desc: "东南大学 建筑历史与理论 硕士" },
          { period: "2007 — 2011", desc: "荷兰代尔夫特理工大学 建筑史 博士" },
        ],
        experience: [
          { period: "2011 — 2017", desc: "东南大学建筑学院 讲师 → 副教授" },
          { period: "2017 — 至今", desc: "副教授；主持跨学科项目「建筑与声景」" },
        ],
        research: [
          "近代建筑史的跨媒介叙事",
          "建筑与声景、音乐的关系研究",
          "荷兰现代建筑对中国的影响",
          "建筑史的大众化传播方法",
        ],
        works: [
          "《声音的建筑：空间听觉史》——东南大学出版社，2020",
          "播客「建筑与人」主播（月均 15 万收听量）",
          "策划：「近代建筑与城市声景」沉浸式展览（2022）",
          "《你应该了解的 50 个建筑史瞬间》——大众读物，2021",
        ],
        awards: [
          "中国建筑传媒奖·学术贡献奖（2021）",
          "东南大学青年教师教学竞赛一等奖（2018）",
          "荷兰代尔夫特理工大学优秀博士论文奖（2011）",
        ],
        studentReviews: [
          { stars: 5, text: "他比我爸还少管我，但他是我认识的最有趣的人。每次组会像是在聊天，但结束之后你会发现思路全开了。" },
          { stars: 4, text: "他鼓励我把论文写成一篇好看的文章，而不是一堆注脚。这改变了我对学术写作的理解。" },
          { stars: 3, text: "想从他那里得到具体的指导，得自己主动要求。否则他会默认你'一切都好'。" },
          { stars: 5, text: "他说：'学术不是苦难，是探险。如果你觉得痛苦，说明你走错路了。'我把这句话存进备忘录了。" },
        ],
        quote: "最好的研究，是你自己都忍不住想告诉别人的那种。",
        personality: "艺术家气质 / 跨界思维 / 不按规矩出牌 / 大众传播力极强 / 激发学生创造力",
      },
      "李诸葛": {
        personalInfo: [
          { label: "出生年份", value: "1975" },
          { label: "籍贯", value: "湖南长沙" },
          { label: "职称", value: "教授 / 硕士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "中大院 417（门上贴着'此刻心情随机，请见机行事'）" },
          { label: "联系方式", value: "li.zg@seu.arch.edu.cn（回复时间不固定，但一旦回复通常很长）" },
        ],
        education: [
          { period: "1993 — 1997", desc: "湖南大学建筑学本科" },
          { period: "1997 — 2000", desc: "东南大学 建筑历史 硕士" },
          { period: "2000 — 2004", desc: "东南大学 建筑学 博士" },
          { period: "2005 — 2007", desc: "清华大学 博士后" },
        ],
        experience: [
          { period: "2007 — 2013", desc: "东南大学建筑学院 讲师 → 副教授" },
          { period: "2013 — 至今", desc: "东南大学建筑学院 教授；兼院学生科研创新导师团负责人" },
        ],
        research: [
          "中国近代城市公共空间演变",
          "建筑与日常生活的社会学研究",
          "城市遗存的在地性改造策略",
          "建筑史的田野调查方法",
        ],
        works: [
          "《街道的消失与回归：近代城市公共空间百年演变》——商务印书馆，2018",
          "《日常建筑学：从生活里读懂空间》——大众读物，2022（豆瓣评分 9.1）",
          "参与南京老城南街区活化改造项目（顾问）",
          "学术公众号「诸葛说建筑」（10 万+关注）",
        ],
        awards: [
          "中国建筑学会优秀科普奖（2022）",
          "东南大学最受欢迎公开课教师（连续四年）",
          "《南方周末》年度人文学者（2023）",
        ],
        studentReviews: [
          { stars: 5, text: "他会用你完全想不到的角度解读一栋普通的房子。听完你会觉得，原来每条街道都是历史。" },
          { stars: 4, text: "从不催进度，但他记着你上次说的每一件事。下次见面他会问：'上次说的那个想法，想清楚了吗？'" },
          { stars: 5, text: "他说：'研究是一种生活方式，不是一项任务。你看看那些整天焦虑的学者，都把顺序搞反了。'" },
          { stars: 3, text: "有时候聊着聊着就跑题了，一个小时结束，你发现聊的是城市哲学和存在主义，跟你的论文毫无关系。但好像也有关系。" },
        ],
        quote: "如果你去一条街道，只是为了完成一篇论文，那不如别去。要去，就带着好奇心去。",
        personality: "幽默风趣 / 博学多识 / 以生活为研究 / 极具感召力 / 不修边幅 / 真正的放养大师",
      },
      "旸葳": {
        personalInfo: [
          { label: "出生年份", value: "1979" },
          { label: "籍贯", value: "云南昆明" },
          { label: "职称", value: "副教授 / 硕士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "中大院 209（窗台上有几盆仙人掌，书桌对着南窗）" },
          { label: "联系方式", value: "yang.w@seu.arch.edu.cn（周末一般在爬山，别指望快回）" },
        ],
        education: [
          { period: "1997 — 2001", desc: "云南大学建筑学本科" },
          { period: "2001 — 2004", desc: "东南大学 建筑历史与理论 硕士" },
          { period: "2005 — 2009", desc: "瑞士苏黎世联邦理工（ETH）建筑史 博士" },
        ],
        experience: [
          { period: "2009 — 2016", desc: "东南大学建筑学院 讲师 → 副教授" },
          { period: "2016 — 至今", desc: "副教授；主持「山地聚落建筑遗产」研究方向" },
        ],
        research: [
          "西南少数民族聚落建筑遗产研究",
          "山地环境与建筑空间的关系",
          "建筑的生态性与地域性",
          "建筑遗产的社区参与保护模式",
        ],
        works: [
          "《云贵高原聚落空间形态研究》——东南大学出版社，2016",
          "《山与屋：西南建筑遗产田野报告》——文物出版社，2021",
          "参与贵州苗寨保护与活化项目（驻村半年）",
          "摄影集《聚落》（建筑摄影）——2023 年出版",
        ],
        awards: [
          "中国民族建筑学术奖·田野研究奖（2019）",
          "瑞士苏黎世联邦理工优秀博士论文奖（2009）",
          "东南大学青年教师科研奖（2017）",
        ],
        studentReviews: [
          { stars: 5, text: "她让我去云南驻村三个月做田野。最开始我觉得太离谱了，回来之后我知道那是我研究生阶段最重要的三个月。" },
          { stars: 4, text: "不爱说废话，但观察力极强。你以为她没在看你，其实她一直在看。" },
          { stars: 5, text: "她说：'建筑是关于人的——如果你不关心住在里面的人，你就不是在做建筑研究。'" },
          { stars: 3, text: "田野调查真的很辛苦，爬山、查方言文献、跟老人家沟通。但她说：'舒适区里长不出真东西。'" },
        ],
        quote: "最深刻的建筑学，在那些从未被写进教科书的村落里。",
        personality: "沉静内敛 / 自然哲学气质 / 重视田野 / 关注弱势社区 / 极具行动力 / 不爱开会",
      },
    },
  },
  {
    id: "practice",
    image: "./assets/visuals/mentors/practice.webp",
    // 名字池重组自院士级实践建筑师：
    //   程恺 = 程泰宁×崔恺 / 何建民 = 何镜堂×孟建民 / 崔泰宁 = 崔恺×程泰宁 / 恺宁 = 崔恺×程泰宁
    name: "程恺",
    namePool: ["程恺", "何建民", "崔泰宁", "恺宁"],
    gender: "male",
    title: "大型院总建筑师/合伙人",
    description: "手头有大量落地的公建项目，极其关注就业与实务能力。能帮你积累丰厚的行业资源与执行力，有效缓解转行的不确定感。",
    emoji: "🏗️",
    bonuses: { structured: 12, money: 15, arch: 5, selfDoubt: -10 },
    profile: {
      personalInfo: [
        { label: "出生年份", value: "1968" },
        { label: "籍贯", value: "山东济南" },
        { label: "职称", value: "教授级高级建筑师 / 院总建筑师" },
        { label: "所在单位", value: "某大型建筑设计研究院（兼东大客座教授）" },
        { label: "办公室", value: "院里 18 楼（桌上永远摊着七八个项目的图纸）" },
        { label: "联系方式", value: "通过院办预约，或工地现场偶遇" },
      ],
      education: [
        { period: "1986 — 1990", desc: "清华大学建筑学本科" },
        { period: "1990 — 1993", desc: "清华大学 建筑设计及其理论 硕士" },
        { period: "2002 — 2005", desc: "在职攻读工学博士" },
      ],
      experience: [
        { period: "1993 — 2000", desc: "某大型院 建筑师 → 主任建筑师" },
        { period: "2000 — 2010", desc: "某大型院 副总建筑师 / 设计所所长" },
        { period: "2010 — 至今", desc: "某大型院 总建筑师 / 合伙人，东大客座教授" },
      ],
      research: [
        "公共建筑的落地性与经济性",
        "大型复杂项目的协同设计方法",
        "建筑师的职业发展与行业生态",
      ],
      works: [
        "某省美术馆（主持设计，建成 2012，获部优一等奖）",
        "某市文化中心（主持设计，建成 2016）",
        "某高铁站房（技术负责人，建成 2019）",
        "《一个建筑师的工程笔记》——中国建筑工业出版社，2020",
      ],
      awards: [
        "全国工程勘察设计大师（2018）",
        "中国建筑学会青年建筑师奖（2005）",
        "省科技进步一等奖（2013）",
        "主持项目获国家级奖项 6 项、省部级 12 项",
      ],
      studentReviews: [
        { stars: 5, text: "他直接把我推荐进了大院实习。简历上挂他名字，比什么都管用。" },
        { stars: 4, text: "不会讲花哨的理论，但会告诉你'这根梁为什么不能这么做'。很实在。" },
        { stars: 3, text: "常年不在学校，在工地。想见他得去现场，顺便被塞一顶安全帽。" },
        { stars: 5, text: "他说：'学术是少数人的事，但吃饭是所有人的事。先把饭碗端稳。'" },
      ],
      quote: "推荐信没用——我直接给你介绍个人。你让他看看你的图。",
      personality: "务实 / 直接 / 师傅做派 / 行业资源雄厚 / 不搞虚的 / 极其护学生就业",
    },
    profileByName: {
      "何建民": {
        personalInfo: [
          { label: "出生年份", value: "1963" },
          { label: "籍贯", value: "广东广州" },
          { label: "职称", value: "教授级高级建筑师 / 设计院院长" },
          { label: "所在单位", value: "华南某大型设计研究院（兼东大客座教授）" },
          { label: "办公室", value: "院长室（桌上有一个 1:50 的文化中心模型）" },
          { label: "联系方式", value: "通过院办秘书预约，等候期约两周" },
        ],
        education: [
          { period: "1981 — 1985", desc: "华南工学院（现华南理工）建筑学本科" },
          { period: "1985 — 1988", desc: "同济大学 建筑设计及其理论 硕士" },
          { period: "2004 — 2008", desc: "华南理工大学 在职博士（建筑学）" },
        ],
        experience: [
          { period: "1988 — 1997", desc: "华南某院 建筑师 → 所长" },
          { period: "1997 — 2005", desc: "华南某院 副院长、总建筑师" },
          { period: "2005 — 至今", desc: "院长；主持国家级重大公共建筑项目二十余项" },
        ],
        research: [
          "大型公共建筑的设计方法论",
          "建筑气候适应性与南方地域建筑",
          "建筑品质控制与工程管理",
          "重大公共建筑的文化性表达",
        ],
        works: [
          "某国家博物馆分馆（主持设计，建成 2010，全国优秀工程设计金奖）",
          "某省大剧院（总建筑师，建成 2014，中国建筑学会创作奖）",
          "某城市科技馆（主持，建成 2018）",
          "《大型公共建筑的设计实践》——中国建筑工业出版社，2017",
        ],
        awards: [
          "全国工程勘察设计大师（2014）",
          "中国建筑学会创作大奖（2015）",
          "省政府特殊津贴专家",
          "主持项目获国家级、部级奖项 20 余项",
        ],
        studentReviews: [
          { stars: 5, text: "实习的时候，他亲自带我去工地，指着结构图给我讲每一个节点为什么这样做。这种教育是课堂里学不到的。" },
          { stars: 4, text: "他说'图要能让施工队看懂，看不懂的图等于废图'。这句话让我重新理解了什么叫设计。" },
          { stars: 3, text: "他主要在院里，不太在学校。一个学期能见到两三次就很好了。但每次见面都是干货。" },
          { stars: 5, text: "他直接帮我联系了广州最大的设计院实习。那封邮件比任何推荐信都管用。" },
        ],
        quote: "一个建筑师最终要被评价的，是他建成的东西，不是他画的图。",
        personality: "豪爽 / 南方大院派 / 资历深厚 / 护学生职业发展 / 实战经验极丰富",
      },
      "崔泰宁": {
        personalInfo: [
          { label: "出生年份", value: "1971" },
          { label: "籍贯", value: "河北石家庄" },
          { label: "职称", value: "教授级高级建筑师 / 副总建筑师" },
          { label: "所在单位", value: "中国某大型建筑设计集团（兼东大客座教授）" },
          { label: "办公室", value: "集团总部 15 楼（门上常年挂着施工图审查说明）" },
          { label: "联系方式", value: "ctn@design-group.cn（发设计问题最快回复）" },
        ],
        education: [
          { period: "1989 — 1993", desc: "天津大学建筑学本科" },
          { period: "1993 — 1996", desc: "天津大学 建筑设计及其理论 硕士（导师：彭一刚）" },
          { period: "2005 — 2009", desc: "同济大学 建筑学 在职博士" },
        ],
        experience: [
          { period: "1996 — 2004", desc: "某大型设计集团 建筑师 → 项目负责人" },
          { period: "2004 — 2012", desc: "设计所所长 / 主任建筑师" },
          { period: "2012 — 至今", desc: "集团副总建筑师；兼任东大客座教授（每学期 4 次工作坊）" },
        ],
        research: [
          "复杂结构体系下的建筑空间整合",
          "超高层与大跨建筑设计技术",
          "BIM 技术在大型项目中的应用",
          "建筑防火与疏散设计优化",
        ],
        works: [
          "某市综合体（地上 68 层，技术总负责，建成 2015）",
          "某国际机场 T3 航站楼扩建（主持，建成 2020）",
          "某大型医院综合楼（总建筑师，建成 2022）",
          "《复杂建筑工程的协同设计管理》——中国建筑工业出版社，2019",
        ],
        awards: [
          "全国工程勘察设计大师（2020）",
          "华夏建设科学技术奖一等奖（2016）",
          "中国建筑学会技术特别贡献奖（2021）",
        ],
        studentReviews: [
          { stars: 5, text: "他是我见过的对结构理解最深的建筑师。结构工程师都怕他，因为他发现问题比他们还快。" },
          { stars: 4, text: "工作坊里他会直接红笔改你的图，改得很彻底。但每一处修改他都解释原因，而且总是对的。" },
          { stars: 3, text: "太专注于技术层面，有时候会忽略形式与概念的讨论。适合想走技术路线的同学。" },
          { stars: 5, text: "他帮我内推进了集团总部实习。进去之后才知道，他在里面的口碑好到跟神一样。" },
        ],
        quote: "建筑不是艺术品——它要接受重力、防火规范、施工误差的考验。先活下来，再谈美。",
        personality: "严谨务实 / 技术型 / 雷厉风行 / 解决问题导向 / 极度护学生技术成长",
      },
      "恺宁": {
        personalInfo: [
          { label: "出生年份", value: "1980" },
          { label: "籍贯", value: "浙江温州" },
          { label: "职称", value: "高级建筑师 / 所长" },
          { label: "所在单位", value: "某新兴建筑设计事务所（主持合伙人）" },
          { label: "办公室", value: "事务所开放办公区（跟员工坐在一起，没有独立办公室）" },
          { label: "联系方式", value: "kaining@arch-studio.cn（最快的方式是微信）" },
        ],
        education: [
          { period: "1998 — 2002", desc: "浙江大学建筑学本科" },
          { period: "2002 — 2005", desc: "东南大学 建筑设计及其理论 硕士" },
          { period: "2009 — 2012", desc: "哈佛大学 GSD 建筑学 硕士（第二学位）" },
        ],
        experience: [
          { period: "2005 — 2009", desc: "某国际事务所上海分部 建筑师" },
          { period: "2012 — 2016", desc: "某大型设计院 项目负责人" },
          { period: "2016 — 至今", desc: "自创设计事务所（主持合伙人）；东大兼职导师" },
        ],
        research: [
          "当代中国城市更新实践",
          "小规模建筑的精细化设计",
          "建筑师创业与独立执业模式",
          "可持续建筑的技术与美学整合",
        ],
        works: [
          "某历史街区改造项目（主持，获 2022 年中国建筑传媒奖）",
          "某乡村振兴示范建筑（主持，入选 Dezeen 年度建筑）",
          "《从大院到事务所：一个建筑师的自白》——建筑界畅销读物，2023",
          "某城市公共艺术装置（合作，2021）",
        ],
        awards: [
          "中国建筑传媒奖·实践探索奖（2022）",
          "亚洲建筑师学会 Young Architect Award（2020）",
          "《时代建筑》年度青年建筑师（2021）",
        ],
        studentReviews: [
          { stars: 5, text: "他是那种你真的想追随的人。不是因为他牛，是因为他让你觉得，做建筑这件事本身很值得。" },
          { stars: 5, text: "他帮我看作品集改了三遍，还帮我把握投稿方向。最后我拿到了梦校 offer。" },
          { stars: 4, text: "他鼓励学生去创业，去独立执业。但这条路真的不容易，他也会直说这条路的风险。" },
          { stars: 3, text: "事务所比较忙，有时候约不上。但他很公平，每个学生都会认真对待。" },
        ],
        quote: "你的第一个甲方可能很难搞，但你的第一个建成项目会让你忘记所有的难。",
        personality: "年轻锐气 / 创业精神 / 尊重学生个性 / 国际视野 + 本土实践 / 真诚直率",
      },
    },
  },
  {
    id: "overseas",
    image: "./assets/visuals/mentors/global-scholar.webp",
    // 名字池重组自有海外背景的学者：
    //   常彤 = 常青×张彤 / 张青 = 张彤×常青 / 庄惟 = 庄惟敏×常青 / 彤青 = 张彤×常青
    name: "常彤",
    namePool: ["常彤", "张青", "庄惟", "彤青"],
    gender: "male",
    title: "普林斯顿/AA 优秀归国博士",
    description: "带有鲜明的国际视野，关注叙事表达与跨学科研究。能极大提升你的英语水平与表达逻辑，并利用其海外背景缓解你的年龄焦虑。",
    emoji: "✈️",
    bonuses: { english: 15, expression: 12, network: 5, ageAnxiety: -5 },
    profile: {
      personalInfo: [
        { label: "出生年份", value: "1985" },
        { label: "籍贯", value: "上海" },
        { label: "职称", value: "副教授 / 博士生导师" },
        { label: "所在单位", value: "东南大学建筑学院（海归引进人才）" },
        { label: "办公室", value: "建筑科研楼 1801（极简风，墙上挂一张威尼斯双年展海报）" },
        { label: "联系方式", value: "c.t@seu.arch.edu.cn（中英文均可）" },
      ],
      education: [
        { period: "2003 — 2007", desc: "同济大学建筑学本科（实验班）" },
        { period: "2007 — 2009", desc: "英国 AA 建筑联盟学院 硕士" },
        { period: "2009 — 2014", desc: "美国普林斯顿大学 建筑学博士" },
        { period: "2014 — 2016", desc: "美国哈佛大学 GSD 访问学者" },
      ],
      experience: [
        { period: "2016 — 2020", desc: "东南大学建筑学院 副教授（海归引进）" },
        { period: "2020 — 至今", desc: "博导；主持跨学科研究组「Narrative × Space」" },
      ],
      research: [
        "建筑叙事学与空间认知",
        "跨学科设计方法论（建筑 × 电影 × 哲学）",
        "当代中国建筑的国际化表达",
        "数字人文与建筑批评",
      ],
      works: [
        "Narrative Architecture: A Cross-Disciplinary Approach —— Routledge, 2021",
        "《空间的叙事：当代中国建筑的国际化表达》——同济大学出版社，2020",
        "策展：中国新生代建筑师巡展（2022，威尼斯、上海、北京）",
        "TEDx 演讲：What Buildings Don't Say（2021，播放量 80 万+）",
      ],
      awards: [
        "普林斯顿大学优秀博士论文奖（2014）",
        "中国建筑学会青年建筑师学者奖（2019）",
        "AD 100 中国新生代思想者榜单（2022）",
        "入选国家级青年人才计划（2023）",
      ],
      studentReviews: [
        { stars: 5, text: "英文组会，英文改论文，英文答辩。跟他三年，我雅思裸考 7.5。" },
        { stars: 4, text: "说话像写论文，每句都带定语从句。习惯了之后发现自己也会这么说话。" },
        { stars: 5, text: "他从不说'你应该'，只说'你可以尝试'。这种尊重让人很舒服。" },
        { stars: 3, text: "太年轻了，走在校园里常被误认为博士生。学术品味偏先锋，传统方向慎选。" },
      ],
      quote: "建筑是一种语言——问题在于，你想说哪种方言？还是想学会世界语？",
      personality: "温和 / 知性 / 国际视野 / 年轻有为 / 尊重学生 / 学术品味先锋",
    },
    profileByName: {
      "张青": {
        personalInfo: [
          { label: "出生年份", value: "1983" },
          { label: "籍贯", value: "江苏苏州" },
          { label: "职称", value: "副教授 / 博士生导师" },
          { label: "所在单位", value: "东南大学建筑学院（海归引进）" },
          { label: "办公室", value: "建筑科研楼 1602（窗边有一台 B&O 音响）" },
          { label: "联系方式", value: "zhang.q@seu.arch.edu.cn（中英文均可，通常 24 小时内回复）" },
        ],
        education: [
          { period: "2001 — 2005", desc: "同济大学建筑学本科" },
          { period: "2005 — 2007", desc: "哥伦比亚大学 GSAPP 建筑学 硕士" },
          { period: "2007 — 2012", desc: "哥伦比亚大学 城市设计 博士" },
          { period: "2012 — 2015", desc: "麻省理工学院 城市研究所 博士后" },
        ],
        experience: [
          { period: "2015 — 2019", desc: "东南大学建筑学院 讲师 → 副教授（海归引进）" },
          { period: "2019 — 至今", desc: "副教授、博士生导师；主持「当代城市形态实验室」" },
        ],
        research: [
          "当代城市形态与高密度街区研究",
          "参数化城市设计方法",
          "中美城市发展比较研究",
          "城市数据可视化与空间分析",
        ],
        works: [
          "Urban Morphology in Chinese Cities —— MIT Press, 2020",
          "《数据驱动的城市设计》——同济大学出版社，2022",
          "上海某高密度混合街区设计竞赛（国际一等奖，2019）",
          "城市形态数据集「China Urban Data」（开源，GitHub 5k stars）",
        ],
        awards: [
          "中国建筑学会城市设计学术奖（2021）",
          "哥伦比亚大学优秀博士论文奖（2012）",
          "入选国家级青年人才计划（2022）",
        ],
        studentReviews: [
          { stars: 5, text: "他教会了我用数据看城市。我现在走在街上会不由自主地分析街区肌理，这已经成了一种本能。" },
          { stars: 4, text: "组会用英文，改论文也用英文。最开始很痛苦，三个月之后发现自己的英文学术写作突飞猛进。" },
          { stars: 5, text: "他会帮你联系国际会议投稿，帮你打磨英文摘要。跟他读书，走向国际化是自然而然的事。" },
          { stars: 3, text: "偏重量化方法，如果你更喜欢质性研究或者纯设计，可能会觉得有点格格不入。" },
        ],
        quote: "城市不是建筑的集合——城市是人类行为的沉淀物。读懂它，才能设计它。",
        personality: "理性严谨 / 数据导向 / 国际化 / 开放包容 / 引领学生走向全球学术舞台",
      },
      "庄惟": {
        personalInfo: [
          { label: "出生年份", value: "1979" },
          { label: "籍贯", value: "北京" },
          { label: "职称", value: "教授 / 博士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "建筑科研楼 1901（挂着一张巴塞罗那馆的照片）" },
          { label: "联系方式", value: "zhuang.w@seu.arch.edu.cn（发邮件请附上研究计划或作品）" },
        ],
        education: [
          { period: "1997 — 2001", desc: "清华大学建筑学本科（梁思成班）" },
          { period: "2001 — 2003", desc: "清华大学 建筑学 硕士" },
          { period: "2003 — 2007", desc: "荷兰代尔夫特理工大学（TU Delft）建筑设计理论 博士" },
          { period: "2007 — 2010", desc: "瑞士联邦理工苏黎世 ETH 博士后" },
        ],
        experience: [
          { period: "2010 — 2016", desc: "东南大学建筑学院 副教授" },
          { period: "2016 — 至今", desc: "教授、博士生导师；兼任中国建筑学会国际交流委员会委员" },
        ],
        research: [
          "当代欧洲建筑理论的中国转译",
          "现象学与建筑体验研究",
          "建筑材料性与场所精神",
          "中荷建筑教育比较研究",
        ],
        works: [
          "Architecture Between East and West —— nai010 publishers, 2018",
          "《现象学与建筑：一种回归身体的设计方法》——中国建筑工业出版社，2021",
          "某大学艺术学院新楼（主持设计，2020 年建成，获 Archmarathon 年度奖）",
          "策划中欧建筑教育交流展（2019，鹿特丹、南京巡展）",
        ],
        awards: [
          "中国建筑学会青年学者奖（2017）",
          "TU Delft 优秀博士奖学金",
          "WA 中国建筑奖（2020）",
          "入选教育部「新世纪优秀人才支持计划」",
        ],
        studentReviews: [
          { stars: 5, text: "他会让你去读梅洛-庞蒂，读现象学。最开始很痛苦，后来发现这让我对建筑的理解深了一个维度。" },
          { stars: 4, text: "他改图不改形式，改的是你的思路。'你为什么这么做'永远是他第一个问的问题。" },
          { stars: 5, text: "跟他联系过的荷兰事务所都愿意给他学生机会。他的人脉在欧洲建筑圈真的很广。" },
          { stars: 3, text: "哲学色彩很浓，如果你更看重实操技能，他的培养方向可能不完全契合。" },
        ],
        quote: "建筑是身体与世界的对话，而不是图纸上的线条游戏。",
        personality: "深邃内敛 / 现象学气质 / 欧洲建筑视野 / 注重材料与身体感知 / 思想塑造型导师",
      },
      "彤青": {
        personalInfo: [
          { label: "出生年份", value: "1987" },
          { label: "籍贯", value: "福建厦门" },
          { label: "职称", value: "副教授 / 硕士生导师" },
          { label: "所在单位", value: "东南大学建筑学院" },
          { label: "办公室", value: "建筑科研楼 1705（有一面世界各地机场航站楼的照片墙）" },
          { label: "联系方式", value: "tong.q@seu.arch.edu.cn（出差频繁，回复视情况）" },
        ],
        education: [
          { period: "2005 — 2009", desc: "厦门大学建筑学本科" },
          { period: "2009 — 2011", desc: "代尔夫特理工大学 建筑学 硕士（Cum Laude）" },
          { period: "2011 — 2015", desc: "新加坡国立大学 建筑与城市研究 博士" },
          { period: "2015 — 2017", desc: "新加坡国立大学 城市设计 博士后" },
        ],
        experience: [
          { period: "2017 — 2021", desc: "东南大学建筑学院 讲师 → 副教授（海归引进）" },
          { period: "2021 — 至今", desc: "副教授；主持「基础设施建筑化」研究课题组" },
        ],
        research: [
          "大型基础设施的建筑化设计",
          "东南亚热带城市形态研究",
          "交通枢纽的空间体验设计",
          "建筑与工程的跨学科整合",
        ],
        works: [
          "Infrastructure as Architecture —— Birkhäuser, 2022",
          "《机场、桥梁与城市：基础设施建筑学》——同济大学出版社，2023",
          "参与某国际机场候机区人性化改造研究（顾问）",
          "东南亚某高铁车站概念设计（国际竞赛入围，2021）",
        ],
        awards: [
          "中国建筑学会青年建筑师奖（2022）",
          "新加坡国立大学优秀博士论文奖（2015）",
          "AD 杂志『Emerging Voices』年度提名（2023）",
        ],
        studentReviews: [
          { stars: 5, text: "她带我们去新加坡参加国际学术研讨，全程英文。那次经历让我彻底打开了眼界。" },
          { stars: 4, text: "她的研究方向很前沿，市面上没什么参考文献，你得自己开拓。但这本身就是最好的训练。" },
          { stars: 5, text: "她对学生非常坦诚——包括她自己走过的弯路，她都会告诉你，让你少踩坑。" },
          { stars: 3, text: "课题很硬核，需要懂一点工程和结构。纯做设计或理论的同学可能会不适应。" },
        ],
        quote: "最宏大的建筑学问题，往往藏在工程师认为理所当然的那些决定里。",
        personality: "务实前沿 / 跨学科思维 / 坦诚直率 / 关注工程实践 / 东南亚视野独特",
      },
    },
  },
];

/** 危险指标条形显示组件 —— 专用于会导致游戏结局的临界属性（平铺极简线条） */
function CriticalWarningBar({
  label,
  value,
  delta,
  max,
  dangerBelow,
  warningBelow,
  dangerHint,
  invertDanger,
}: {
  label: string;
  value: number;
  delta?: EffectValue;
  max: number;
  /** 低于此值(正向指标)或高于此值(反向指标)变红 */
  dangerBelow: number;
  warningBelow: number;
  dangerHint: string;
  /** 反向危险：值越高越危险(如自我怀疑、年龄焦虑) */
  invertDanger: boolean;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const isDanger = invertDanger ? value >= dangerBelow : value <= dangerBelow;
  const isWarning = !isDanger && (invertDanger ? value >= warningBelow : value <= warningBelow + 20);

  const barColor = isDanger ? "#ef5350" : isWarning ? "#ff9800" : "#4ade80";
  const labelColor = isDanger ? "#f87171" : isWarning ? "#ffb74d" : "rgba(198,207,234,0.72)";

  // delta badge
  let deltaNum = 0;
  let deltaDisplay = "";
  if (delta !== undefined && delta !== null) {
    if (Array.isArray(delta)) {
      deltaNum = (delta[0] + delta[1]) / 2;
      deltaDisplay = deltaNum > 0 ? `+${delta[0]}~${delta[1]}` : `${delta[0]}~${delta[1]}`;
    } else {
      deltaNum = delta as number;
      deltaDisplay = deltaNum > 0 ? `+${deltaNum}` : `${deltaNum}`;
    }
  }
  const showDelta = delta !== undefined && delta !== null && deltaNum !== 0;
  // 对反向指标，delta 增加是危险的
  const deltaBad = invertDanger ? deltaNum > 0 : deltaNum < 0;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <span className="text-[12px] font-medium" style={{ color: labelColor }}>
          {label}
        </span>
        <div className="flex items-center gap-1.5">
          {showDelta && (
            <span
              className="text-[10px] tabular-nums px-1.5 py-0.5 rounded"
              style={{
                color: deltaBad ? "#f87171" : "#4ade80",
                background: deltaBad ? "rgba(248,113,113,0.1)" : "rgba(74,222,128,0.1)",
              }}
            >
              {deltaDisplay}
            </span>
          )}
          <span
            className="font-mono text-[13px] font-bold tabular-nums"
            style={{ color: isDanger ? "#f87171" : "rgba(241,243,251,0.85)" }}
          >
            {value}
          </span>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${pct}%`, background: barColor }}
        />
      </div>
      {isDanger && (
        <p className="mt-1 text-[9px] tabular-nums text-rose-400">
          ⚠ {dangerHint}
        </p>
      )}
    </div>
  );
}

// 导师简历弹窗的小节标题组件（顶层声明，供角色创建阶段与游戏中简历 Modal 共用）
function ResumeSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-[11px] uppercase tracking-[0.2em] mb-2.5" style={{ color: "#c9a84c" }}>{title}</h4>
      {children}
    </div>
  );
}

/** 导师专属简历弹窗组件（在选导师页面和游戏中均可调用） */
function MentorResumeModal({
  mentorId,
  onClose,
  onSelectMentor,
  rolledMentorNames,
  inCharacterCreation = false,
  playerMasterSchool,
}: {
  mentorId: string | null;
  onClose: () => void;
  onSelectMentor?: (m: Mentor) => void;
  rolledMentorNames: Record<string, string>;
  inCharacterCreation?: boolean;
  /** 玩家所选研究生院校：导师现任职单位与最近一条履历跟随它 */
  playerMasterSchool?: string;
}) {
  if (!mentorId) return null;
  const m = MENTORS.find((x) => x.id === mentorId);
  if (!m) return null;
  const displayName = rolledMentorNames[m.id] ?? m.name;
  const p = m.profileByName?.[displayName] ?? m.profile;
  // 导师现任职单位跟随玩家研究生院校；教育背景和早年工作履历保持原样。
  const school = playerMasterSchool?.trim() ? playerMasterSchool.trim() : "东南大学";
  const withCurrentSchool = (text: string) => text
    .replaceAll("东南大学建筑学院", school)
    .replaceAll("东南大学", school)
    .replaceAll("东大", school);
  const stripPersonalInfoNotes = (text: string) => text
    .replace(/\s*[（(][^）)]*[）)]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  const personalInfo = p.personalInfo.map((it) =>
    ({ ...it, value: it.label === "所在单位" ? school : stripPersonalInfoNotes(it.value) }),
  );
  const experience = p.experience.map((e, i) => {
    if (i !== p.experience.length - 1) return e;
    const currentDescription = withCurrentSchool(e.desc);
    return {
      ...e,
      desc: currentDescription.includes(school)
        ? currentDescription
        : `${school} · ${currentDescription}`,
    };
  });
  const textPrimary = "#f1f3fb";
  const textSecondary = "rgba(198,207,234,0.68)";
  const accent = "#c9a84c";
  const border = "rgba(201,168,76,0.2)";

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.72)" }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-[560px] max-h-[88vh] overflow-y-auto rounded-2xl scrollbar-thin scrollbar-thumb-white/10"
        style={{
          backgroundColor: "#0d1220",
          border: "1px solid #c9a84c44",
          boxShadow: "0 30px 80px rgba(0,0,0,0.6)",
        }}
      >
        {/* 头部：封面 + 名字 */}
        <div className="relative h-28 overflow-hidden rounded-t-2xl">
          <img src={m.image} alt="" className="h-full w-full object-cover object-center opacity-70" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1220] via-[#0d1220]/60 to-transparent" />
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3 top-3 w-8 h-8 flex items-center justify-center rounded-full bg-black/50 text-white hover:bg-[#c9a84c] hover:text-[#070c1c] transition-colors cursor-pointer"
            style={{ top: "calc(0.75rem + var(--taptap-top-inset, 0px))" }}
          >
            ✕
          </button>
          <div className="absolute bottom-3 left-4 flex items-center gap-3">
            <span className="text-3xl">{m.emoji}</span>
            <div>
              <h2 className="text-xl font-bold" style={{ color: textPrimary }}>{displayName}</h2>
              <p className="text-[11px]" style={{ color: accent }}>{m.title}</p>
            </div>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* 性格标签 */}
          <div className="flex items-start gap-2">
            <span className="text-[11px] mt-0.5" style={{ color: textSecondary }}>性格</span>
            <p className="text-[12px] leading-relaxed flex-1" style={{ color: textPrimary }}>{p.personality}</p>
          </div>

          {/* 个人信息 */}
          <ResumeSection title="个人信息">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              {personalInfo.map((it) => (
                <div key={it.label} className="flex items-baseline gap-2 text-[12px]">
                  <span className="shrink-0" style={{ color: textSecondary }}>{it.label}</span>
                  <span className="text-right" style={{ color: textPrimary }}>{it.value}</span>
                </div>
              ))}
            </div>
          </ResumeSection>

          {/* 教育背景 */}
          <ResumeSection title="教育背景">
            <div className="space-y-2">
              {p.education.map((e, i) => (
                <div key={i} className="flex items-start gap-3 text-[12px]">
                  <span className="shrink-0 font-mono text-[11px]" style={{ color: accent, minWidth: "92px" }}>{e.period}</span>
                  <span style={{ color: textPrimary }}>{e.desc}</span>
                </div>
              ))}
            </div>
          </ResumeSection>

          {/* 工作经历 */}
          <ResumeSection title="工作经历">
            <div className="space-y-2">
              {experience.map((e, i) => (
                <div key={i} className="flex items-start gap-3 text-[12px]">
                  <span className="shrink-0 font-mono text-[11px]" style={{ color: accent, minWidth: "92px" }}>{e.period}</span>
                  <span style={{ color: textPrimary }}>{e.desc}</span>
                </div>
              ))}
            </div>
          </ResumeSection>

          {/* 研究方向 */}
          <ResumeSection title="研究方向">
            <div className="flex flex-wrap gap-1.5">
              {p.research.map((r, i) => (
                <span key={i} className="rounded-full px-2.5 py-1 text-[11px]" style={{ backgroundColor: "rgba(201,168,76,0.12)", color: "#e8d9a8", border: "1px solid rgba(201,168,76,0.2)" }}>
                  {r}
                </span>
              ))}
            </div>
          </ResumeSection>

          {/* 代表作 */}
          <ResumeSection title="代表作品 / 课题">
            <ul className="space-y-1.5">
              {p.works.map((w, i) => (
                <li key={i} className="text-[12px] leading-relaxed pl-3 relative" style={{ color: textPrimary }}>
                  <span className="absolute left-0 top-2 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "#c9a84c" }} />
                  {w}
                </li>
              ))}
            </ul>
          </ResumeSection>

          {/* 获奖 */}
          <ResumeSection title="获奖与荣誉">
            <ul className="space-y-1.5">
              {p.awards.map((a, i) => (
                <li key={i} className="text-[12px] leading-relaxed pl-3 relative" style={{ color: textPrimary }}>
                  <span className="absolute left-0 top-2 w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "#c9a84c" }} />
                  {a}
                </li>
              ))}
            </ul>
          </ResumeSection>

          {/* 学生评价 */}
          <ResumeSection title="学生评价（匿名）">
            <div className="space-y-2.5">
              {p.studentReviews.map((r, i) => (
                <div key={i} className="rounded-lg p-3 text-[12px] leading-relaxed" style={{ backgroundColor: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
                  <div className="flex items-center gap-1 mb-1.5">
                    {[1,2,3,4,5].map((s) => (
                      <span key={s} className={s <= r.stars ? "text-[#c9a84c]" : "text-[#444]"}>★</span>
                    ))}
                    <span className="ml-2 text-[10px]" style={{ color: textSecondary }}>匿名同学</span>
                  </div>
                  <p style={{ color: textPrimary }}>「{r.text}」</p>
                </div>
              ))}
            </div>
          </ResumeSection>

          {/* 名言 */}
          <div className="rounded-xl p-4" style={{ backgroundColor: "rgba(201,168,76,0.08)", border: "1px solid rgba(201,168,76,0.18)" }}>
            <p className="text-[13px] italic leading-relaxed text-center" style={{ color: "#e8d9a8", fontFamily: "'Noto Serif SC', serif" }}>
              「{p.quote}」
            </p>
            <p className="text-[10px] text-center mt-2" style={{ color: textSecondary }}>—— {displayName}</p>
          </div>

          {/* 底部操作：角色创建阶段才显示"选这位导师"按钮 */}
          <div className="flex gap-2 pt-1">
            {inCharacterCreation && onSelectMentor && (
              <button
                type="button"
                onClick={() => {
                  onSelectMentor(m);
                  onClose();
                }}
                className="flex-1 rounded-lg py-2.5 text-[13px] font-semibold transition-colors cursor-pointer"
                style={{ backgroundColor: "#c9a84c", color: "#070c1c" }}
              >
                选这位导师 →
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`rounded-lg py-2.5 text-[13px] transition-colors cursor-pointer ${inCharacterCreation ? "px-4" : "flex-1"}`}
              style={{ color: textSecondary, border: "1px solid " + border }}
            >
              关闭
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function formatRate(rate: number): string {
  return `${Math.round(rate * 100)}%`;
}

/** 导师玩法详情：只展示已接入实际规则的数值，避免攻略文案与机制脱节。 */
function MentorDetailModal({
  mentorId,
  onClose,
  onSelectMentor,
  rolledMentorNames,
  inCharacterCreation = false,
}: {
  mentorId: string | null;
  onClose: () => void;
  onSelectMentor?: (m: Mentor) => void;
  rolledMentorNames: Record<string, string>;
  inCharacterCreation?: boolean;
}) {
  if (!mentorId) return null;
  const m = MENTORS.find((candidate) => candidate.id === mentorId);
  if (!m) return null;

  const detail = MENTOR_GAMEPLAY_DETAILS[m.id];
  if (!detail) return null;
  const displayName = rolledMentorNames[m.id] ?? m.name;
  const thesisScore = getInitialThesisScore(m.id);
  const presenceRate = MENTOR_PRESENCE_RATE[m.id] ?? 0.85;
  const giftRates = GIFT_REJECTION_RATES[m.id] ?? GIFT_REJECTION_RATES.academic;
  const cashRates = CASH_GIFT_REJECTION_RATES[m.id] ?? CASH_GIFT_REJECTION_RATES.academic;
  const textPrimary = "#f1f3fb";
  const textSecondary = "rgba(198,207,234,0.68)";
  const accent = "#c9a84c";
  const border = "rgba(201,168,76,0.2)";

  const effectRows = [
    ...Object.entries(m.bonuses).map(([key, rawValue]) => {
      const statKey = key as StatKey;
      const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
      const meta = STAT_META[statKey];
      const beneficial = meta?.positive === false ? value < 0 : value > 0;
      const suffix = meta?.yuanScale ? `（约 ${formatYuan(value * meta.yuanScale)}）` : "";
      return { key, label: meta?.label ?? key, value, suffix, beneficial };
    }),
    {
      key: "thesisScore",
      label: "毕业论文初始分",
      value: thesisScore,
      suffix: "",
      beneficial: thesisScore > 0,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(0,0,0,0.78)", backdropFilter: "blur(5px)" }}
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="mentor-detail-title"
        onClick={(event) => event.stopPropagation()}
        className="relative max-h-[90vh] w-full max-w-[720px] overflow-y-auto rounded-2xl scrollbar-thin scrollbar-thumb-white/10"
        style={{ backgroundColor: "#0d1220", border: "1px solid #c9a84c44", boxShadow: "0 30px 90px rgba(0,0,0,0.68)" }}
      >
        <header className="relative overflow-hidden rounded-t-2xl border-b px-5 pb-5 pt-20 sm:px-7" style={{ borderColor: border }}>
          <img src={m.image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1220] via-[#0d1220]/80 to-[#07101d]/20" />
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导师详情"
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white transition-colors hover:bg-[#c9a84c] hover:text-[#070c1c]"
            style={{ top: "calc(0.75rem + var(--taptap-top-inset, 0px))" }}
          >
            ✕
          </button>
          <div className="relative flex items-end justify-between gap-4">
            <div>
              <p className="mb-1 text-[10px] font-semibold tracking-[0.24em]" style={{ color: accent }}>MENTOR DETAILS</p>
              <h2 id="mentor-detail-title" className="text-2xl font-bold" style={{ color: textPrimary }}>{m.emoji} {displayName}</h2>
              <p className="mt-1 text-[12px]" style={{ color: accent }}>{detail.archetype}</p>
            </div>
            <span className="hidden rounded-full border px-3 py-1 text-[10px] sm:inline" style={{ borderColor: border, color: textSecondary }}>所有数值均来自实际游戏规则</span>
          </div>
        </header>

        <div className="space-y-6 p-5 sm:p-7">
          <div className="rounded-xl border px-4 py-3" style={{ borderColor: border, backgroundColor: "rgba(201,168,76,0.07)" }}>
            <p className="text-[14px] leading-6" style={{ color: "#e8d9a8" }}>{detail.verdict}</p>
          </div>

          <ResumeSection title="完整开局影响">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {effectRows.map((effect) => (
                <div key={effect.key} className="rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2.5">
                  <p className="text-[10px]" style={{ color: textSecondary }}>{effect.label}</p>
                  <p className={`mt-1 font-mono text-[15px] font-bold ${effect.value === 0 ? "text-slate-400" : effect.beneficial ? "text-emerald-400" : "text-rose-400"}`}>
                    {effect.value > 0 ? "+" : ""}{effect.value}
                  </p>
                  {effect.suffix && <p className="mt-0.5 text-[9px]" style={{ color: textSecondary }}>{effect.suffix}</p>}
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-4" style={{ color: textSecondary }}>自我怀疑、同辈焦虑越低越好；心理抗压、导师好感与能力属性越高越好。</p>
          </ResumeSection>

          <ResumeSection title="隐藏机制与概率">
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                <p className="text-[10px]" style={{ color: textSecondary }}>拜访时导师在办公室</p>
                <p className="mt-1 font-mono text-lg font-bold" style={{ color: accent }}>{formatRate(presenceRate)}</p>
                <p className="mt-1 text-[10px] leading-4" style={{ color: textSecondary }}>不在场时本次拜访会扑空。</p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                <p className="text-[10px]" style={{ color: textSecondary }}>普通礼物接受率</p>
                <p className="mt-1 font-mono text-lg font-bold" style={{ color: accent }}>{formatRate(1 - giftRates[0])} → {formatRate(1 - giftRates[4])}</p>
                <p className="mt-1 text-[10px] leading-4" style={{ color: textSecondary }}>从低好感到高好感的五档变化。</p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                <p className="text-[10px]" style={{ color: textSecondary }}>现金接受率</p>
                <p className="mt-1 font-mono text-lg font-bold" style={{ color: accent }}>{formatRate(1 - cashRates[0])} → {formatRate(1 - cashRates[4])}</p>
                <p className="mt-1 text-[10px] leading-4" style={{ color: textSecondary }}>基础概率从试探档到逾矩档；超过 ¥10,000 会触发师德红线。</p>
              </div>
            </div>
          </ResumeSection>

          <ResumeSection title="导师办公室成长路径">
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                { gate: "好感度 < 40", title: "汇报课题进度", effects: "建筑 +8 · 逻辑 +5 · 抗压 +5 · 好感 +2" },
                { gate: "好感度 ≥ 40", title: "深入论文研讨", effects: "建筑 +12 · 逻辑 +8 · 抗压 -3 · 好感 +4" },
                { gate: "始终可用", title: "请教治学历程", effects: "抗压 -8 · 好感 +5" },
                { gate: "好感度 ≥ 50", title: "重点课题与推荐机会", effects: "建筑 +10 · 抗压 -4 · 好感 +3" },
              ].map((item) => (
                <div key={item.title} className="rounded-lg border border-white/[0.07] bg-white/[0.025] p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[12px] font-medium" style={{ color: textPrimary }}>{item.title}</p>
                    <span className="shrink-0 rounded-full bg-white/[0.05] px-2 py-0.5 text-[9px]" style={{ color: textSecondary }}>{item.gate}</span>
                  </div>
                  <p className="mt-2 font-mono text-[10px] leading-4" style={{ color: "#e8d9a8" }}>{item.effects}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-4" style={{ color: textSecondary }}>以上会面收益四类导师一致；导师类型主要改变能否遇到导师以及送礼概率。</p>
          </ResumeSection>

          <div className="grid gap-5 sm:grid-cols-2">
            <ResumeSection title="核心优势">
              <ul className="space-y-2">
                {detail.strengths.map((item) => (
                  <li key={item} className="flex gap-2 text-[12px] leading-5" style={{ color: textPrimary }}><span className="text-emerald-400">＋</span><span>{item}</span></li>
                ))}
              </ul>
            </ResumeSection>
            <ResumeSection title="代价与风险">
              <ul className="space-y-2">
                {detail.tradeoffs.map((item) => (
                  <li key={item} className="flex gap-2 text-[12px] leading-5" style={{ color: textPrimary }}><span className="text-rose-400">－</span><span>{item}</span></li>
                ))}
              </ul>
            </ResumeSection>
          </div>

          <ResumeSection title="适合路线">
            <div className="flex flex-wrap gap-2">
              {detail.bestFor.map((item) => <span key={item} className="rounded-full border px-3 py-1.5 text-[11px]" style={{ borderColor: border, color: "#e8d9a8", backgroundColor: "rgba(201,168,76,0.07)" }}>{item}</span>)}
            </div>
          </ResumeSection>

          <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.05] p-3 text-[11px] leading-5 text-rose-100/80">
            通用规则：导师好感度归零会直接触发劝退结局。现金每学期最多尝试 2 次，连续送钱与高好感都会让收益递减；好感度 ≥ 70 时，现金拒收率减半、成功收益也减半。学术请教与送礼的实际结果仍受当前状态和随机判定影响。
          </div>

          <div className="flex gap-2 pt-1">
            {inCharacterCreation && onSelectMentor && (
              <button type="button" onClick={() => { onSelectMentor(m); onClose(); }} className="flex-1 rounded-lg py-2.5 text-[13px] font-semibold" style={{ backgroundColor: accent, color: "#070c1c" }}>
                选这位导师 →
              </button>
            )}
            <button type="button" onClick={onClose} className={`rounded-lg py-2.5 text-[13px] ${inCharacterCreation ? "px-5" : "flex-1"}`} style={{ color: textSecondary, border: `1px solid ${border}` }}>关闭</button>
          </div>
        </div>
      </section>
    </div>
  );
}

function DecisionStatusRail({
  stats,
  mentor,
  semester,
  round,
  totalRound,
  progressPct,
  phase,
  actionDelta,
  eventDelta,
  tutorialActive = false,
  onViewResume,
  balance,
}: {
  stats: Stats;
  mentor: Mentor | null;
  semester: number;
  round: number;
  totalRound: number;
  progressPct: number;
  phase: GamePhase;
  actionDelta: Partial<Stats>;
  eventDelta: Partial<Stats>;
  tutorialActive?: boolean;
  onViewResume?: () => void;
  balance?: number;
}) {
  const border = "rgba(201,168,76,0.18)";
  const textPrimary = "#f1f3fb";
  const textSecondary = "rgba(198,207,234,0.68)";
  const accent = "#c9a84c";
  const deltaFor = (key: StatKey) =>
    phase === "action_result" ? (actionDelta[key] ?? eventDelta[key]) : eventDelta[key];

  return (
    <aside
      className={`sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-l p-5 lg:flex xl:w-72 scrollbar-thin scrollbar-thumb-white/10 ${tutorialActive ? "z-[221] ring-2 ring-inset ring-[#dec678]/80" : ""}`}
      style={{ borderColor: border, background: "rgba(4,8,18,0.72)", backdropFilter: "blur(12px)" }}
    >
      {/* 导师信息区（好感度内聚展示，低好感显示危机提示） */}
      {mentor && (
        <div className="mb-5 border-b pb-5" style={{ borderColor: border }}>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[10px] tracking-[0.22em]" style={{ color: textSecondary }}>CURRENT MENTOR</p>
            {onViewResume && (
              <button
                type="button"
                onClick={onViewResume}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors hover:bg-white/[0.08]"
                style={{ color: accent }}
                title="查看导师简历"
              >
                <BookOpen size={10} />
                <span>查看简历</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onViewResume}
            className="mb-4 flex w-full items-center gap-3 rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.05] cursor-pointer"
            title="点击查看导师简历"
          >
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border" style={{ borderColor: border }}>
              <img
                src={mentorAvatar(mentor)}
                alt={mentorDisplayName(mentor) ?? "导师"}
                className="h-full w-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px]" style={{ color: textSecondary }}>当前导师</p>
              <p className="truncate text-[15px] font-semibold" style={{ color: textPrimary }}>{mentorDisplayName(mentor)}</p>
            </div>
          </button>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs" style={{ color: textSecondary }}>好感度</span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-sm font-bold" style={{ color: stats.mentorFavorability < 15 ? "#f87171" : accent }}>
                {stats.mentorFavorability}
              </span>
              <DeltaBadge statKey="mentorFavorability" value={deltaFor("mentorFavorability") ?? 0} />
            </div>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
            <div
              className="h-full rounded-full transition-all duration-700"
              style={{
                width: `${Math.max(0, Math.min(100, stats.mentorFavorability))}%`,
                background: stats.mentorFavorability < 20 ? "#ef5350" : accent,
              }}
            />
          </div>
          {stats.mentorFavorability <= 20 && (
            <p className="mt-1.5 text-[9px] tabular-nums text-rose-400">
              ⚠ ≤ 0 → 退学
            </p>
          )}
        </div>
      )}

      {/* 毕业论文估分 */}
      <div className="mb-5 border-b pb-5" style={{ borderColor: border }}>
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] tracking-[0.2em]" style={{ color: textSecondary }}>THESIS · 毕业论文</span>
          <div className="flex items-center gap-1.5">
            <span
              className="font-mono text-sm font-bold"
              style={{ color: calcThesisGrade(stats.thesisScore ?? 0).color }}
            >
              {stats.thesisScore ?? 0}
            </span>
            <DeltaBadge statKey="thesisScore" value={deltaFor("thesisScore") ?? 0} />
          </div>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${Math.max(0, Math.min(100, stats.thesisScore ?? 0))}%`,
              background: calcThesisGrade(stats.thesisScore ?? 0).color,
            }}
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between">
          <span
            className="text-[11px] font-bold"
            style={{ color: calcThesisGrade(stats.thesisScore ?? 0).color }}
          >
            {calcThesisGrade(stats.thesisScore ?? 0).label}
          </span>
          {(stats.thesisScore ?? 0) < 60 && (
            <span className="text-[10px] text-red-400 flex items-center gap-1">
              <TriangleAlert size={10} /> 未达毕业线
            </span>
          )}
        </div>
      </div>

      {/* 储蓄余额展示 */}
      {balance !== undefined && (
        <div className="mb-5 border-b pb-5" style={{ borderColor: border }}>
          <p className="mb-2 text-[10px] tracking-[0.2em]" style={{ color: textSecondary }}>BALANCE</p>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className="font-mono text-[18px] font-bold tabular-nums"
              style={{
                color: balance >= 40000 ? "#4ade80"
                  : balance >= 20000 ? accent
                  : balance >= 8000 ? "#ffb74d"
                  : "#f87171",
              }}
            >
              ¥{balance.toLocaleString("zh-CN")}
            </span>
            <span
              className="text-[10px] px-2 py-0.5 rounded-full border"
              style={{
                color: balance >= 40000 ? "#4ade80"
                  : balance >= 20000 ? accent
                  : balance >= 8000 ? "#ffb74d"
                  : "#f87171",
                borderColor: balance >= 40000 ? "rgba(74,222,128,0.25)"
                  : balance >= 20000 ? "rgba(201,168,76,0.25)"
                  : balance >= 8000 ? "rgba(255,183,77,0.25)"
                  : "rgba(248,113,113,0.25)",
                background: balance >= 40000 ? "rgba(74,222,128,0.08)"
                  : balance >= 20000 ? "rgba(201,168,76,0.08)"
                  : balance >= 8000 ? "rgba(255,183,77,0.08)"
                  : "rgba(248,113,113,0.08)",
              }}
            >
              {balance >= 40000 ? "宽裕" : balance >= 20000 ? "紧巴巴" : balance >= 8000 ? "吃紧" : "见底了"}
            </span>
          </div>
        </div>
      )}

      {/* 危险指标警示区 —— 仅展示会直接触发结局的 3 项（移除重复的导师好感度） */}
      <div className="flex-1">
        <p className="mb-3 text-[10px] tracking-[0.2em]" style={{ color: textSecondary }}>CRITICAL STATUS</p>
        <div className="space-y-4">
          {/* 压力值：≤0 触发崩溃结局 */}
          <CriticalWarningBar
            label="压力承受"
            value={stats.stress}
            delta={deltaFor("stress")}
            max={100}
            dangerBelow={20}
            warningBelow={40}
            dangerHint="≤ 0 → 崩溃"
            invertDanger={false}
          />
          {/* 自我怀疑：≥100 触发放弃结局 */}
          <CriticalWarningBar
            label="自我怀疑"
            value={stats.selfDoubt}
            delta={deltaFor("selfDoubt")}
            max={100}
            dangerBelow={60}
            warningBelow={40}
            dangerHint="≥ 100 → 放弃"
            invertDanger={true}
          />
          {/* 年龄焦虑：≥100 触发转行结局 */}
          <CriticalWarningBar
            label="年龄焦虑"
            value={stats.ageAnxiety}
            delta={deltaFor("ageAnxiety")}
            max={100}
            dangerBelow={60}
            warningBelow={40}
            dangerHint="≥ 100 → 转行"
            invertDanger={true}
          />
        </div>
        <p className="mt-5 text-[9px] leading-4" style={{ color: "rgba(198,207,234,0.35)" }}>
          其余能力属性请在「状态」页查看
        </p>
      </div>
    </aside>
  );
}
type GamePhase =
  | "intro"
  | "chargen"
  | "mentor_choice"
  | "event_view"
  | "action_choice"
  | "action_result"
  | "autumn_recruit"
  | "offer_choice"
  | "ending";

type LocalSaveSlotSummary = {
  slotIndex: number;
  savedAt: string;
  playerName: string;
  schoolName: string;
  semester: number;
  round: number;
  phase: GamePhase;
};

const LOCAL_SAVE_SLOT_KEYS = [
  "archGameSave_slot_1",
  "archGameSave_slot_2",
  "archGameSave_slot_3",
] as const;

function readLocalSaveSlotSummaries(): Array<LocalSaveSlotSummary | null> {
  if (typeof window === "undefined") return [null, null, null];
  return LOCAL_SAVE_SLOT_KEYS.map((storageKey, slotIndex) => {
    const saved = safeStorage.getItem(storageKey);
    if (!saved) return null;
    try {
      const data = JSON.parse(saved) as Record<string, any>;
      if (!data.phase || data.phase === "intro") return null;
      return {
        slotIndex,
        savedAt: typeof data.savedAt === "string" ? data.savedAt : new Date(0).toISOString(),
        playerName: typeof data.character?.name === "string" ? data.character.name : "未命名同学",
        schoolName: typeof data.character?.masterSchool === "string" ? fictionalizeTapTapData(data.character.masterSchool) : "未知学校",
        semester: typeof data.semester === "number" ? data.semester : 1,
        round: typeof data.round === "number" ? data.round : 1,
        phase: data.phase as GamePhase,
      };
    } catch (error) {
      console.error(`Failed to read save slot ${slotIndex + 1}`, error);
      safeStorage.removeItem(storageKey);
      return null;
    }
  });
}

function LocalSaveSettings({
  isOpen,
  onClose,
  slots,
  feedback,
  canSave,
  onSave,
  onLoad,
  onDelete,
  onRestart,
}: {
  isOpen: boolean;
  onClose: () => void;
  slots: Array<LocalSaveSlotSummary | null>;
  feedback: string;
  canSave: boolean;
  onSave: (slotIndex: number) => void;
  onLoad: (slotIndex: number) => void;
  onDelete: (slotIndex: number) => void;
  onRestart: () => void;
}) {
  const persistent = useSyncExternalStore(safeStorage.subscribe, safeStorage.isPersistent);
  const [confirmAction, setConfirmAction] = useState<
    { type: "overwrite" | "delete"; slotIndex: number } | { type: "restart" } | null
  >(null);

  useEffect(() => {
    if (!isOpen) setConfirmAction(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const confirmCopy = confirmAction?.type === "overwrite"
    ? `覆盖存档 ${confirmAction.slotIndex + 1}？原进度将被替换。`
    : confirmAction?.type === "delete"
      ? `删除存档 ${confirmAction.slotIndex + 1}？此操作无法撤销。`
      : confirmAction?.type === "restart"
        ? "重新开始会清除当前自动进度，三个手动存档会保留。"
        : "";

  const runConfirmedAction = () => {
    if (!confirmAction) return;
    if (confirmAction.type === "overwrite") onSave(confirmAction.slotIndex);
    if (confirmAction.type === "delete") onDelete(confirmAction.slotIndex);
    if (confirmAction.type === "restart") onRestart();
    setConfirmAction(null);
  };

  return (
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center px-4 py-6"
      style={{ background: "rgba(1,5,14,0.84)", backdropFilter: "blur(12px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-save-settings-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[calc(100vh-3rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#c9a84c]/25 bg-[#080e1b] shadow-[0_28px_90px_rgba(0,0,0,0.65)]">
        <div className="taptap-capsule-spacer" aria-hidden="true" />
        <header className="flex items-center gap-3 border-b border-white/10 px-5 py-4 sm:px-6">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#c9a84c]/10 text-[#dec678]">
            <Settings size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="local-save-settings-title" className="text-[17px] font-semibold text-slate-100">设置与存档</h2>
            <p className="mt-0.5 text-[10px] text-slate-500">{persistent ? "存档仅保存在当前浏览器，换设备或清理数据后不会同步。" : "设备存储受限：存档暂存在本次页面中，刷新或退出后可能丢失。"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭设置" className="rounded-lg p-2 text-slate-500 transition hover:bg-white/5 hover:text-white">
            <X size={17} />
          </button>
        </header>

        <div className="p-4 sm:p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            {[0, 1, 2].map((slotIndex) => {
              const slot = slots[slotIndex] ?? null;
              const progressLabel = slot?.phase === "ending"
                ? "已达成结局"
                : slot
                  ? `第 ${slot.semester} 学期 · 第 ${slot.round} 回合`
                  : "";
              return (
                <section
                  key={slotIndex}
                  className={`relative min-h-52 overflow-hidden rounded-xl border p-4 transition ${slot ? "border-white/10 bg-white/[0.025]" : "border-dashed border-white/10 bg-black/10"}`}
                >
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-[10px] font-medium tracking-[0.2em] text-[#c9a84c]">SAVE {String(slotIndex + 1).padStart(2, "0")}</span>
                    <span className={`h-1.5 w-1.5 rounded-full ${slot ? "bg-emerald-400" : "bg-slate-700"}`} />
                  </div>

                  {slot ? (
                    <>
                      <div className="min-h-24">
                        <h3 className="truncate text-[16px] font-semibold text-slate-100" title={slot.playerName}>{slot.playerName}</h3>
                        <p className="mt-1 truncate text-[11px] text-slate-400" title={slot.schoolName}>{slot.schoolName}</p>
                        <p className="mt-3 text-[11px] text-[#dec678]">{progressLabel}</p>
                        <p className="mt-1 text-[9px] tabular-nums text-slate-600">{new Date(slot.savedAt).toLocaleString("zh-CN", { hour12: false })}</p>
                      </div>
                      <div className="mt-4 grid grid-cols-[1fr_1fr_auto] gap-1.5">
                        <button type="button" onClick={() => onLoad(slotIndex)} className="flex items-center justify-center gap-1 rounded-lg bg-blue-400/10 px-2 py-2 text-[10px] text-blue-200 transition hover:bg-blue-400/15">
                          <FolderOpen size={12} />读取
                        </button>
                        <button type="button" disabled={!canSave} onClick={() => setConfirmAction({ type: "overwrite", slotIndex })} className="flex items-center justify-center gap-1 rounded-lg bg-[#c9a84c]/10 px-2 py-2 text-[10px] text-[#dec678] transition hover:bg-[#c9a84c]/15 disabled:cursor-not-allowed disabled:opacity-35">
                          <Save size={12} />覆盖
                        </button>
                        <button type="button" onClick={() => setConfirmAction({ type: "delete", slotIndex })} aria-label={`删除存档 ${slotIndex + 1}`} className="rounded-lg px-2.5 py-2 text-slate-600 transition hover:bg-red-400/[0.08] hover:text-red-300">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex min-h-36 flex-col items-center justify-center text-center">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-white/10 text-slate-700">
                        <Save size={16} />
                      </span>
                      <p className="mt-3 text-[11px] text-slate-600">空存档</p>
                      <button type="button" disabled={!canSave} onClick={() => onSave(slotIndex)} className="mt-4 rounded-lg border border-[#c9a84c]/20 bg-[#c9a84c]/8 px-4 py-2 text-[11px] text-[#dec678] transition hover:bg-[#c9a84c]/14 disabled:cursor-not-allowed disabled:opacity-35">
                        保存到此格
                      </button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <ResourcePreloadPanel />

          {feedback && <p className="mt-4 text-center text-[11px] text-emerald-300" aria-live="polite">{feedback}</p>}

          {confirmAction && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-red-400/15 bg-red-400/[0.055] p-3 sm:flex-row sm:items-center">
              <p className="min-w-0 flex-1 text-[11px] text-red-100">{confirmCopy}</p>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={runConfirmedAction} className="rounded-lg bg-red-500 px-3 py-2 text-[10px] font-medium text-white">确认</button>
                <button type="button" onClick={() => setConfirmAction(null)} className="rounded-lg px-3 py-2 text-[10px] text-slate-400 hover:bg-white/5">取消</button>
              </div>
            </div>
          )}

          <footer className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center">
            <p className="flex min-w-0 flex-1 items-center gap-2 text-[10px] text-slate-600">
              <span className={`h-1.5 w-1.5 rounded-full ${persistent ? "bg-emerald-400" : "bg-amber-400"}`} />{persistent ? "游戏过程会自动保存，三个存档格用于保留不同人生路线。" : "当前仅可临时保存，请勿依赖退出后的进度恢复。"}
            </p>
            <button type="button" disabled={!canSave} onClick={() => setConfirmAction({ type: "restart" })} className="flex items-center justify-center gap-2 rounded-lg border border-red-400/15 px-4 py-2.5 text-[11px] text-red-200 transition hover:bg-red-400/[0.06] disabled:cursor-not-allowed disabled:opacity-35">
              <RefreshCw size={13} />重新开始
            </button>
          </footer>
        </div>
      </div>
    </div>
  );
}
const GAME_GUIDE_STEPS = [
  {
    eyebrow: "游戏目录",
    title: "先认识左侧的每一个入口",
    description: "左侧负责切换游戏场景，入口不会消耗回合。",
    items: [
      { label: "地图", copy: "默认首页。选择地点并发起学习、求职或生活行动。" },
      { label: "本回合", copy: "用于快速选择行动、处理随机事件并确认本轮结果。" },
      { label: "电脑", copy: "查看求职邮件、准备面试，并在视频会议中完成岗位问答。", status: "可用" },
      { label: "状态", copy: "查看能力诊断、薄弱项和最接近的职业路线。" },
      { label: "简历", copy: "整理教育经历与实习成果，观察履历成长。" },
      { label: "机会", copy: "未来用于管理更多生涯机会，当前仍在规划中。", status: "规划中" },
      { label: "设置与存档", copy: "管理三个手动存档，也可在这里重新开始。" },
    ],
  },
  {
    eyebrow: "回合选择",
    title: "先读事件，再决定这一回合",
    description: "每个选项会改变能力、资源或心理状态。选择前不会剧透数值，选择后会显示具体影响。",
  },
  {
    eyebrow: "生涯仪表盘",
    title: "随时留意右侧关键数值",
    description: "导师好感度、核心能力和心理状态都会影响 Offer 与最终结局。危险数值出现时，及时调整行动。",
  },
  {
    eyebrow: "AI 转行军师",
    title: "遇到问题，随时问大轩 AI",
    description: "右下角绿色在线头像就是大轩。游戏机制、属性培养、结局路线，以及现实中的转行方向、岗位选择和准备方法，都可以直接问他。",
    items: [
      { label: "游戏攻略", copy: "询问玩法机制、加点思路、Offer 与结局条件。" },
      { label: "现实转行", copy: "讨论真实岗位、能力准备、求职与转型选择。" },
    ],
  },
] as const;

function GameOnboardingGuide({
  step,
  phase,
  onStepChange,
  onFinish,
}: {
  step: number;
  phase: GamePhase;
  onStepChange: (step: number) => void;
  onFinish: () => void;
}) {
  const currentStep = GAME_GUIDE_STEPS[step] ?? GAME_GUIDE_STEPS[0];
  const actionChoiceGuide = step === 1 && phase === "action_choice";
  const actionResultGuide = step === 1 && phase === "action_result";
  const guideTitle = actionChoiceGuide
    ? "从框选区域选择本回合行动"
    : actionResultGuide
      ? "在框选区域查看行动结果"
      : currentStep.title;
  const guideDescription = actionChoiceGuide
    ? "事件已经结算。现在从框选区域选择本回合行动；每项行动都会影响能力、资源或心理状态。"
    : actionResultGuide
      ? "这里会展示本回合行动带来的具体数值变化；确认后即可进入下一回合。"
      : currentStep.description;
  const positionClass = step === 0
    ? "lg:bottom-auto lg:right-auto lg:left-[92px] lg:top-1/2 lg:-translate-y-1/2 xl:left-[228px]"
    : step === 1
      ? (phase === "event_view" ? "lg:right-auto lg:top-auto lg:bottom-8 lg:left-1/2 lg:-translate-x-1/2" : "lg:right-auto lg:bottom-auto lg:top-5 lg:left-1/2 lg:-translate-x-1/2")
      : step === 2
        ? "lg:bottom-auto lg:left-auto lg:right-[272px] lg:top-1/2 lg:-translate-y-1/2 xl:right-[304px]"
        : "lg:left-auto lg:top-auto lg:bottom-6 lg:right-[96px]";

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[210] bg-black/55" aria-hidden="true" />
      <section
        aria-label={`新手指引，第 ${step + 1} 步，共 ${GAME_GUIDE_STEPS.length} 步`}
        aria-live="polite"
        className={`fixed bottom-4 left-4 right-4 z-[230] rounded-2xl border border-[#c9a84c]/35 bg-[#080e1b]/98 p-5 shadow-[0_22px_70px_rgba(0,0,0,0.62)] backdrop-blur-xl sm:left-auto sm:right-4 sm:w-[370px] ${positionClass}`}
      >
        <span
          className={`absolute hidden h-3 w-3 rotate-45 border-[#c9a84c]/35 bg-[#080e1b] lg:block ${step === 0 ? "-left-1.5 top-1/2 -translate-y-1/2 border-b border-l" : step === 1 ? "bottom-[-7px] left-1/2 -translate-x-1/2 border-b border-r" : step === 2 ? "-right-1.5 top-1/2 -translate-y-1/2 border-r border-t" : "-right-1.5 bottom-7 border-r border-t"}`}
          aria-hidden="true"
        />
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#c9a84c]/12 text-[12px] font-semibold text-[#dec678]">
            {step + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-medium uppercase tracking-[0.22em] text-[#c9a84c]">{currentStep.eyebrow}</p>
            <h3 className="mt-1 text-[16px] font-semibold text-slate-100">{guideTitle}</h3>
          </div>
          <button type="button" onClick={onFinish} aria-label="跳过新手指引" className="rounded-lg p-1.5 text-slate-600 transition hover:bg-white/5 hover:text-white">
            <X size={15} />
          </button>
        </div>
        <p className="mt-4 text-[12px] leading-6 text-slate-400">{guideDescription}</p>
        {"items" in currentStep && currentStep.items && (
          <div className="mt-3 space-y-1.5 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5">
            {currentStep.items.map((item) => (
              <div key={item.label} className="flex items-start gap-2.5 rounded-lg px-2 py-1.5">
                <span className="w-[88px] shrink-0 text-[10px] font-medium text-slate-200">{item.label}</span>
                <span className="min-w-0 flex-1 text-[10px] leading-4 text-slate-500">{item.copy}</span>
                {"status" in item && item.status && <span className="shrink-0 rounded bg-[#c9a84c]/10 px-1.5 py-0.5 text-[8px] text-[#d8bd69]">{item.status}</span>}
              </div>
            ))}
          </div>
        )}
        <div className="mt-5 flex items-center gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {GAME_GUIDE_STEPS.map((_, index) => (
              <span key={index} className={`h-1.5 rounded-full transition-all ${index === step ? "w-5 bg-[#c9a84c]" : "w-1.5 bg-white/15"}`} />
            ))}
          </div>
          <span className="text-[10px] tabular-nums text-slate-600">{step + 1} / {GAME_GUIDE_STEPS.length}</span>
          <div className="ml-auto flex gap-2">
            {step > 0 && (
              <button type="button" onClick={() => onStepChange(step - 1)} className="rounded-lg px-3 py-2 text-[11px] text-slate-400 transition hover:bg-white/5 hover:text-white">
                上一步
              </button>
            )}
            <button type="button" onClick={() => step < GAME_GUIDE_STEPS.length - 1 ? onStepChange(step + 1) : onFinish()} className="flex items-center gap-1 rounded-lg bg-[#c9a84c] px-4 py-2 text-[11px] font-semibold text-[#07101d] transition hover:bg-[#ddc46c]">
              {step < GAME_GUIDE_STEPS.length - 1 ? "下一步" : "开始游戏"}<ChevronRight size={13} />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
export function GamePage() {
  const [phase, setPhase] = useState<GamePhase>("intro");
  const [character, setCharacter] = useState<CharacterInfo | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [rerollPending, setRerollPending] = useState(false);
  const rerollPendingRef = useRef(false);
  const [adWaitSeconds, setAdWaitSeconds] = useState(() => Math.max(0, Math.ceil((TAPTAP_AD_READY_AT - Date.now()) / 1000)));
  const [rerollFeedback, setRerollFeedback] = useState("");
  useEffect(() => {
    if (!IS_TAPTAP_BUILD || adWaitSeconds === 0) return;
    const timer = window.setInterval(() => {
      setAdWaitSeconds(Math.max(0, Math.ceil((TAPTAP_AD_READY_AT - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [adWaitSeconds]);
  /** 导师加成与初始论文分应用后的快照，用于三年成长评分。 */
  const [initialStats, setInitialStats] = useState<Stats | null>(null);
  const [mentor, setMentor] = useState<Mentor | null>(null);
  const [semester, setSemester] = useState(1);
  const [round, setRound] = useState(1);

  // 进入开局页即在后台下载完整资源包；不会阻塞玩家输入姓名或进入下一页。
  useEffect(() => {
    assetPreloader.downloadAll();
  }, []);
  const [currentEvent, setCurrentEvent] = useState<GameEvent | null>(null);
  const [activeCampusEvent, setActiveCampusEvent] = useState<CampusEvent | null>(null);
  const [campusEventResult, setCampusEventResult] = useState<{ success: boolean; narrative: string } | null>(null);
  const [seenEventIds, setSeenEventIds] = useState<Set<string>>(new Set());
  const [actionMemory, setActionMemory] = useState<ActionMemory>(createActionMemory);
  /** NPC 社交系统状态（本期新增，可独立清除而不影响其它存档） */
  const [socialState, setSocialState] = useState<SocialState>(createEmptySocialState);
  const [activeSocialNpcId, setActiveSocialNpcId] = useState<string>("professor");
  const [seenCampusIds, setSeenCampusIds] = useState<Set<string>>(new Set());
  const [chosenAction, setChosenAction] = useState<Action | null>(null);
  const [actionDelta, setActionDelta] = useState<Partial<Stats>>({});
  const [eventDelta, setEventDelta] = useState<Partial<Stats>>({});
  /** 修罗场等多对象事件产生的 NPC 好感度实际变化（npcId → delta），用于结算面板展示 */
  const [eventNpcDelta, setEventNpcDelta] = useState<Record<string, number>>({});
  const [ending, setEnding] = useState<Ending | null>(null);
  const [actionNarrative, setActionNarrative] = useState("");
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);
  const [selectedInternshipId, setSelectedInternshipId] = useState<string | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [desktopGameSection, setDesktopGameSection] = useState<DesktopGameSection>("map");
  const [playerNameInput, setPlayerNameInput] = useState("");
  const [playerNameError, setPlayerNameError] = useState("");
  // 导师选择流程：选中后先确认名字，再正式进入游戏
  const [pendingMentor, setPendingMentor] = useState<Mentor | null>(null);
  const [mentorNameInput, setMentorNameInput] = useState("");
  // 每次进入导师选择页时，为 4 个导师各随机抽一个名字（稳定到离开该页为止）
  const [rolledMentorNames, setRolledMentorNames] = useState<Record<string, string>>({});
  // 简历查看：存当前展开简历的 mentorId
  const [resumeMentorId, setResumeMentorId] = useState<string | null>(null);
  // 玩法详情：完整展示开局属性、论文分与导师专属交互机制
  const [detailMentorId, setDetailMentorId] = useState<string | null>(null);
  const [isMentorOfficeOpen, setIsMentorOfficeOpen] = useState(false);
  const [isMentorUnlocked, setIsMentorUnlocked] = useState(false);
  const [isMentorFirstMeet, setIsMentorFirstMeet] = useState(false);

  const handleMentorOfficeOpen = useCallback(() => {
    if (!isMentorUnlocked) {
      setIsMentorUnlocked(true);
      setIsMentorFirstMeet(true);
    } else {
      setIsMentorFirstMeet(false);
    }
    setIsMentorOfficeOpen(true);
  }, [isMentorUnlocked]);
  const [isPeerModalOpen, setIsPeerModalOpen] = useState(false);
  const [peerFavorability, setPeerFavorability] = useState(70);
  const [isLuYuchenModalOpen, setIsLuYuchenModalOpen] = useState(false);
  const [isLuYuchenUnlocked, setIsLuYuchenUnlocked] = useState(false);
  const [isLuYuchenFirstMeet, setIsLuYuchenFirstMeet] = useState(false);
  const [luYuchenFavorability, setLuYuchenFavorability] = useState(50);

  const handleCareerCenterSelect = useCallback(() => {
    if (!isLuYuchenUnlocked) {
      setIsLuYuchenUnlocked(true);
      setIsLuYuchenFirstMeet(true);
      setIsLuYuchenModalOpen(true);
    }
  }, [isLuYuchenUnlocked]);
  const [isBaiXuModalOpen, setIsBaiXuModalOpen] = useState(false);
  const [isBaiXuUnlocked, setIsBaiXuUnlocked] = useState(false);
  const [isBaiXuFirstMeet, setIsBaiXuFirstMeet] = useState(false);
  const [baiXuFavorability, setBaiXuFavorability] = useState(50);

  const handleCafeSelect = useCallback(() => {
    if (semester >= 3 && !isBaiXuUnlocked) {
      setIsBaiXuUnlocked(true);
      setIsBaiXuFirstMeet(true);
      setIsBaiXuModalOpen(true);
    }
  }, [semester, isBaiXuUnlocked]);
  const [isJiangHuaiModalOpen, setIsJiangHuaiModalOpen] = useState(false);
  const [isJiangHuaiUnlocked, setIsJiangHuaiUnlocked] = useState(false);
  const [isJiangHuaiFirstMeet, setIsJiangHuaiFirstMeet] = useState(false);
  const [jiangHuaiFavorability, setJiangHuaiFavorability] = useState(60);
  const [isShenQinghuaiModalOpen, setIsShenQinghuaiModalOpen] = useState(false);
  const [isShenQinghuaiUnlocked, setIsShenQinghuaiUnlocked] = useState(false);
  const [isShenQinghuaiFirstMeet, setIsShenQinghuaiFirstMeet] = useState(false);
  const [shenQinghuaiFavorability, setShenQinghuaiFavorability] = useState(60);

  // 上一回合属性净变化结算（供状态页 ▲/▼ 展示）
  const [lastRoundDelta, setLastRoundDelta] = useState<Partial<Stats>>({});
  const roundStartStatsRef = useRef<Stats | null>(null);

  // 伴侣与表白羁绊状态（支持多对象）
  const [partners, setPartners] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem("arch_sim_partners");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [confessedNpcIds, setConfessedNpcIds] = useState<string[]>(() => {
    try {
      const saved = safeStorage.getItem("arch_sim_confessed_npcs");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleAcceptConfession = useCallback((npcId: string, npcName: string) => {
    setPartners((prev) => {
      if (prev.includes(npcId)) return prev;
      const next = [...prev, npcId];
      try {
        safeStorage.setItem("arch_sim_partners", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const handleMarkConfessed = useCallback((npcId: string) => {
    setConfessedNpcIds((prev) => {
      if (prev.includes(npcId)) return prev;
      const next = [...prev, npcId];
      try {
        safeStorage.setItem("arch_sim_confessed_npcs", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // 伴侣与表白羁绊状态（支持多对象）
  const handleLibrarySelect = useCallback(() => {
    if (!isShenQinghuaiUnlocked) {
      setIsShenQinghuaiUnlocked(true);
      setIsShenQinghuaiFirstMeet(true);
      setIsShenQinghuaiModalOpen(true);
    }
  }, [isShenQinghuaiUnlocked]);

  // 社交系统好感度与解锁状态全双工实时同步
  const syncedSocialState = useMemo<SocialState>(() => {
    const profBond = getBond(socialState, "professor", stats?.mentorFavorability ?? 30, (semester - 1) * 4 + round);
    const peerBond = getBond(socialState, "peer", peerFavorability, (semester - 1) * 4 + round);
    const luBond = getBond(socialState, "lu_yuchen", luYuchenFavorability, (semester - 1) * 4 + round);
    const baiBond = getBond(socialState, "bai_xu", baiXuFavorability, (semester - 1) * 4 + round);
    const jiangBond = getBond(socialState, "jiang_huai", jiangHuaiFavorability, (semester - 1) * 4 + round);
    const shenBond = getBond(socialState, "lab_senior", shenQinghuaiFavorability, (semester - 1) * 4 + round);

    return {
      ...socialState,
      bonds: {
        ...socialState.bonds,
        professor: {
          ...profBond,
          favorability: stats?.mentorFavorability ?? 30,
        },
        peer: {
          ...peerBond,
          favorability: peerFavorability,
        },
        lu_yuchen: {
          ...luBond,
          favorability: luYuchenFavorability,
        },
        bai_xu: {
          ...baiBond,
          favorability: baiXuFavorability,
        },
        jiang_huai: {
          ...jiangBond,
          favorability: jiangHuaiFavorability,
        },
        lab_senior: {
          ...shenBond,
          favorability: shenQinghuaiFavorability,
        },
        shen_qinghuai: {
          ...shenBond,
          npcId: "shen_qinghuai",
          favorability: shenQinghuaiFavorability,
        },
      },
    };
  }, [socialState, stats?.mentorFavorability, peerFavorability, luYuchenFavorability, baiXuFavorability, jiangHuaiFavorability, shenQinghuaiFavorability, semester, round]);

  const socialUnreadCount = unreadCountFor(syncedSocialState, activeSocialNpcId);
  const socialMessages = getMessagesFor(syncedSocialState, activeSocialNpcId);

  const handleDormSelect = useCallback(() => {
    if (!isJiangHuaiUnlocked) {
      setIsJiangHuaiUnlocked(true);
      setIsJiangHuaiFirstMeet(true);
      setIsJiangHuaiModalOpen(true);
    }
  }, [isJiangHuaiUnlocked]);
  // 稳定 mentor prop 引用，避免 MentorOfficeModal 因每次重渲染拿到新对象触发 useEffect 重置
  const mentorOfficeMentorProp = useMemo(
    () => (mentor ? { id: mentor.id, name: mentorDisplayName(mentor), title: mentor.title, image: mentor.image } : null),
    [mentor?.id, mentor?.title, mentor?.image, mentor]
  );
  const [financeState, setFinanceState] = useState<FinanceState>(() => createInitialFinance(38, false));
  const [monthlySettlement, setMonthlySettlement] = useState<MonthlySettlement | null>(null);
  const [selectedEventBranch, setSelectedEventBranch] = useState<EventBranchOption | null>(null);
  const [isCustomEventActionOpen, setIsCustomEventActionOpen] = useState(false);
  const [customEventAction, setCustomEventAction] = useState("");
  const [customEventActionFeedback, setCustomEventActionFeedback] = useState("");
  const [isEvaluatingCustomEventAction, setIsEvaluatingCustomEventAction] = useState(false);
  const [customEventEvaluationStage, setCustomEventEvaluationStage] = useState(0);
  /** AI 推演等待文案轮换计时（每 5 秒 +1） */
  const [waitingQuipTick, setWaitingQuipTick] = useState(0);
  const customEventEvaluationAbortRef = useRef<AbortController | null>(null);

  // 新增状态
  const [pastInternships, setPastInternships] = useState<InternshipOption[]>([]);
  const [currentOfferedInternships, setCurrentOfferedInternships] = useState<InternshipOption[]>([]);
  const [selectedInternshipIds, setSelectedInternshipIds] = useState<string[]>([]);
  const [internshipChannel, setInternshipChannel] = useState<InternshipChannel>("official");
  const [internshipApplications, setInternshipApplications] = useState<InternshipApplication[]>([]);
  const [currentInternshipUpdates, setCurrentInternshipUpdates] = useState<InternshipApplication[]>([]);
  const [internshipApplicationFeedback, setInternshipApplicationFeedback] = useState("");
  const [activeInterviewApplicationId, setActiveInterviewApplicationId] = useState<string | null>(null);
  const [careerInboxNotificationCount, setCareerInboxNotificationCount] = useState(0);
  const [offerBuffs, setOfferBuffs] = useState<Record<string, number>>({});
  const [isResumeOpen, setIsResumeOpen] = useState(false);
  const [receivedOffers, setReceivedOffers] = useState<Company[] | null>(null);
  const [autumnState, setAutumnState] = useState<AutumnRecruitState | null>(null);
  const [autumnCompleted, setAutumnCompleted] = useState(false);
  const [autumnPassedIds, setAutumnPassedIds] = useState<string[] | null>(null);
  const [autumnFinalScores, setAutumnFinalScores] = useState<Record<string, number>>({});
  const [autumnPoolReveals, setAutumnPoolReveals] = useState<AutumnPoolRevealItem[]>([]);
  const [autumnRevealDone, setAutumnRevealDone] = useState(false);
  const [isAutumnSandbox, setIsAutumnSandbox] = useState(false);
  const [shareFeedback, setShareFeedback] = useState("");
  const [isExportingEnding, setIsExportingEnding] = useState(false);
  const endingExportRef = useRef<HTMLDivElement>(null);

  // Supabase 统计状态
  const [globalEndingStats, setGlobalEndingStats] = useState<{ total: number; sameEndingCount: number } | null>(null);
  const [playerRanking, setPlayerRanking] = useState<PlayerRankingSummary | null>(null);
  const [rankingPending, setRankingPending] = useState(false);
  const [globalDistribution, setGlobalDistribution] = useState<GameResultDistribution | null>(null);
  const [isDistributionOpen, setIsDistributionOpen] = useState(false);
  const [distributionLoading, setDistributionLoading] = useState(false);
  const [distributionError, setDistributionError] = useState("");
  const [expandedOfferLevels, setExpandedOfferLevels] = useState<Set<string>>(new Set(["大厂"]));
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [leaderboardBoard, setLeaderboardBoard] = useState<"overall" | "route" | "growth">("overall");
  const [leaderboardRows, setLeaderboardRows] = useState<LeaderboardRow[]>([]);
  const [leaderboardTotal, setLeaderboardTotal] = useState(0);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState("");
  const [hasSubmittedResult, setHasSubmittedResult] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [localSaveUpdatedAt, setLocalSaveUpdatedAt] = useState<string | null>(null);
  const [localSaveFeedback, setLocalSaveFeedback] = useState("");
  const [localSaveSlots, setLocalSaveSlots] = useState<Array<LocalSaveSlotSummary | null>>(() => readLocalSaveSlotSummaries());
  // 开题线提醒：研二下学期 thesisScore < 30 时触发（一次性 banner）
  const [thesisProposalWarning, setThesisProposalWarning] = useState<string | null>(null);

  // ── 荣誉勋章与成就系统状态 ──
  const [currentRunUnlockedAchievements, setCurrentRunUnlockedAchievements] = useState<string[]>([]);
  const [achievementToastQueue, setAchievementToastQueue] = useState<Achievement[]>([]);
  const [achievementAlert, setAchievementAlert] = useState(false);
  const [chosenEventBranchesRecord, setChosenEventBranchesRecord] = useState<Record<string, string>>({});
  const [executedNpcOptionIds, setExecutedNpcOptionIds] = useState<string[]>([]);
  const [usedFreeActionFlag, setUsedFreeActionFlag] = useState(false);

  const turnsCompleted = Math.min(24, Math.max(1, (semester - 1) * 4 + round));
  const finalScore = useMemo<FinalScoreResult | null>(() => {
    if (!stats || !ending) return null;
    const selectedScoreOffer = selectedOfferId
      ? SCORE_OFFERS.find((offer) => offer.id === selectedOfferId) ?? null
      : null;
    const achievementById = new Map(ACHIEVEMENTS.map((item) => [item.id, item]));
    const earlyEndingIds = new Set(["expelled", "self_doubt_quit", "age_anxiety_pivot", "stress_breakdown"]);

    return calculateFinalScore({
      finalStats: stats,
      initialStats: initialStats ?? stats,
      selectedOffer: selectedScoreOffer,
      allOffers: SCORE_OFFERS,
      internships: pastInternships.map((item) => ({ id: item.id, scoreValue: getInternshipScoreValue(item) })),
      achievements: currentRunUnlockedAchievements.flatMap((id) => {
        const achievement = achievementById.get(id);
        return achievement ? [{ id, tier: achievement.tier }] : [];
      }),
      turnsCompleted,
      isEarlyEnding: earlyEndingIds.has(ending.id),
    });
  }, [stats, initialStats, ending, selectedOfferId, pastInternships, currentRunUnlockedAchievements, turnsCompleted]);

  const checkAndUnlockAchievements = useCallback((override?: Partial<AchievementCheckContext>) => {
    if (!stats) return;
    const activePerks = getActivePerks(stats as any).map((p) => p.id);

    const context: AchievementCheckContext = {
      stats: { ...(stats as any), ...(override?.stats ?? {}) },
      character,
      mentor,
      semester,
      round,
      partners: override?.partners ?? partners,
      confessedNpcIds: override?.confessedNpcIds ?? confessedNpcIds,
      pastInternships: override?.pastInternships ?? pastInternships,
      receivedOffers: override?.receivedOffers ?? receivedOffers ?? [],
      selectedOfferId: override?.selectedOfferId !== undefined ? override.selectedOfferId : selectedOfferId,
      ending: override?.ending !== undefined ? override.ending : ending,
      activePerkIds: activePerks,
      seenEventIds: Array.from(seenEventIds),
      chosenEventBranches: { ...chosenEventBranchesRecord, ...(override?.chosenEventBranches ?? {}) },
      actionMemory,
      npcFavorabilities: {
        zhang_yifan: peerFavorability,
        peer: peerFavorability,
        lu_yuchen: luYuchenFavorability,
        bai_xu: baiXuFavorability,
        jiang_huai: jiangHuaiFavorability,
        shen_qinghuai: shenQinghuaiFavorability,
        lab_senior: shenQinghuaiFavorability,
        professor: stats.mentorFavorability,
        mentor: stats.mentorFavorability,
      },
      executedNpcOptionIds: override?.executedNpcOptionIds ?? executedNpcOptionIds,
      totalSocialMessages: Object.values(socialMessages).reduce((acc, m) => acc + (m?.length ?? 0), 0),
      usedFreeAction: override?.usedFreeAction ?? usedFreeActionFlag,
      moneyBalance: financeState.balance,
    };

    const newAchs = evaluateNewAchievements(context, currentRunUnlockedAchievements);
    if (newAchs.length > 0) {
      persistUnlockedAchievements(newAchs, { semester });
      const newIds = newAchs.map((a) => a.id);
      setCurrentRunUnlockedAchievements((prev) => Array.from(new Set([...prev, ...newIds])));
      // 同一次结算可能跨过多个阈值；逐个展示，避免只提示第一枚勋章。
      setAchievementToastQueue((prev) => [...prev, ...newAchs]);
      setAchievementAlert(true);
    }
  }, [
    stats,
    character,
    mentor,
    semester,
    round,
    partners,
    confessedNpcIds,
    pastInternships,
    receivedOffers,
    selectedOfferId,
    ending,
    seenEventIds,
    chosenEventBranchesRecord,
    actionMemory,
    peerFavorability,
    luYuchenFavorability,
    baiXuFavorability,
    jiangHuaiFavorability,
    shenQinghuaiFavorability,
    executedNpcOptionIds,
    socialMessages,
    usedFreeActionFlag,
    financeState.balance,
    currentRunUnlockedAchievements,
  ]);

  // 监听属性/伴侣/阶段变化并自动检测成就
  useEffect(() => {
    if (stats && phase !== "intro") {
      checkAndUnlockAchievements();
    }
  }, [stats, partners, phase, confessedNpcIds.length, pastInternships.length, checkAndUnlockAchievements]);

  useEffect(() => {
    if (!isEvaluatingCustomEventAction) {
      setCustomEventEvaluationStage(0);
      return;
    }

    setCustomEventEvaluationStage(0);
    const timers = [
      window.setTimeout(() => setCustomEventEvaluationStage(1), 6000),
      window.setTimeout(() => setCustomEventEvaluationStage(2), 15000),
      window.setTimeout(() => setCustomEventEvaluationStage(3), 26000),
    ];
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [isEvaluatingCustomEventAction]);

  useEffect(() => () => customEventEvaluationAbortRef.current?.abort(), []);

  // 进入导师选择页时，为每个导师从 namePool 随机命中一个名字
  useEffect(() => {
    if (phase !== "mentor_choice") return;
    const rolled: Record<string, string> = {};
    for (const m of MENTORS) {
      const pool = m.namePool.length > 0 ? m.namePool : [m.name];
      rolled[m.id] = pool[Math.floor(Math.random() * pool.length)];
    }
    setRolledMentorNames(rolled);
    // 清空上次的 pending
    setPendingMentor(null);
    setMentorNameInput("");
  }, [phase]);

  // 兼容旧存档：同一轮投递只能接受一份实习 Offer。
  useEffect(() => {
    const accepted = currentInternshipUpdates.filter((item) => item.status === "accepted");
    if (accepted.length === 0) return;

    const kept = accepted[0];
    const keptOption = INTERNSHIP_OPTIONS.find((item) => item.id === kept.internshipId);
    // 只与「同一轮投递」的流程竞争，避免误伤其他学期/轮次已留痕的实习
    const competing = currentInternshipUpdates.filter((item) => (
      item.id !== kept.id
      && item.submittedRound === kept.submittedRound
      && (item.status === "accepted" || item.status === "offered" || item.status === "interview" || item.status === "interview_pending")
    ));
    if (competing.length === 0) return;

    const competingApplicationIds = new Set(competing.map((item) => item.id));
    const duplicateAcceptedInternshipIds = new Set(
      competing.filter((item) => item.status === "accepted").map((item) => item.internshipId)
    );
    const normalize = (items: InternshipApplication[]) => items.map((item): InternshipApplication => (
      competingApplicationIds.has(item.id)
        ? {
            ...item,
            status: "declined",
            message: `你已经接受了 ${keptOption?.companyName ?? "另一家公司"} 的 Offer，因此放弃了这条流程。`,
          }
        : item
    ));

    setCurrentInternshipUpdates((previous) => normalize(previous));
    setInternshipApplications((previous) => normalize(previous));
    if (duplicateAcceptedInternshipIds.size > 0) {
      setPastInternships((previous) => previous.filter((item) => !duplicateAcceptedInternshipIds.has(item.id)));
    }
  }, [currentInternshipUpdates]);
  // ── 存档/读档逻辑 ──
  const STORAGE_KEY = "archGameSave_v1";

  const buildGameState = useCallback(() => ({
    version: 3,
    savedAt: new Date().toISOString(),
    trackingIds: tracker.getIdentifiers(),
    phase, character, stats, initialStats, mentor, semester, round,
    currentEvent, activeCampusEvent, campusEventResult,
    seenEventIds: Array.from(seenEventIds),
    seenCampusIds: Array.from(seenCampusIds),
    chosenAction, actionDelta, eventDelta, selectedEventBranch, ending,
    actionNarrative, selectedOfferId, selectedInternshipId,
    showTutorial, tutorialStep,
    pastInternships, currentOfferedInternships, selectedInternshipIds, internshipChannel,
    internshipApplications, currentInternshipUpdates, internshipApplicationFeedback, offerBuffs,
    isResumeOpen, receivedOffers,
    autumnState, autumnCompleted, autumnPassedIds, autumnPoolReveals,
    actionMemory,
    financeState,
    lastRoundDelta,
    currentRunUnlockedAchievements,
    playerRanking,
    hasSubmittedResult,
  }), [
    phase, character, stats, initialStats, mentor, semester, round,
    currentEvent, activeCampusEvent, campusEventResult,
    seenEventIds, seenCampusIds,
    chosenAction, actionDelta, eventDelta, selectedEventBranch, ending,
    actionNarrative, selectedOfferId, selectedInternshipId,
    showTutorial, tutorialStep,
    pastInternships, currentOfferedInternships, selectedInternshipIds, internshipChannel,
    internshipApplications, currentInternshipUpdates, internshipApplicationFeedback, offerBuffs,
    isResumeOpen, receivedOffers,
    autumnState, autumnCompleted, autumnPassedIds, autumnPoolReveals,
    actionMemory,
    financeState,
    lastRoundDelta,
    currentRunUnlockedAchievements,
    playerRanking,
    hasSubmittedResult,
  ]);

  const restoreGameState = useCallback((data: Record<string, any>) => {
    data = fictionalizeTapTapData(data);
    if (!data.phase || data.phase === "intro") return false;

    tracker.restoreGameId(data.trackingIds?.gameId);

    setPhase(data.phase as GamePhase);
    if (data.character) {
      const savedCharacter = {
        ...data.character,
        name: typeof data.character.name === "string" && data.character.name.trim()
          ? data.character.name.trim()
          : "未命名同学",
      };
      setCharacter(savedCharacter);
      setPlayerNameInput(savedCharacter.name);
    }
    const restoredStats = normalizeStats(data.stats);
    setStats(restoredStats);
    setInitialStats(normalizeStats(data.initialStats) ?? restoredStats);
    if (restoredStats) roundStartStatsRef.current = restoredStats;
    setLastRoundDelta(data.lastRoundDelta ?? {});
    if (data.financeState) {
      setFinanceState(data.financeState);
    } else if (data.stats) {
      setFinanceState(createInitialFinance(data.stats.money ?? 38, Boolean(data.character?.isOverseas)));
    }
    // 导师恢复：不能用 MENTORS.find 直接覆盖——那会丢掉玩家选的随机名(name)/自定义名(customName)，
    // 导致刷新后回退到默认导师（如放养型变成"钱晓茜"）。这里用最新档案兜底，但保留存档里的名字。
    const savedMentor = data.mentor as Mentor | null;
    const baseMentor = savedMentor ? (MENTORS.find((item) => item.id === savedMentor.id) ?? null) : null;
    if (savedMentor && baseMentor) {
      const restoredMentorName = typeof savedMentor.name === "string" && savedMentor.name
        ? savedMentor.name
        : baseMentor.name;
      setMentor({
        ...baseMentor,
        name: restoredMentorName,
        customName: typeof savedMentor.customName === "string" ? savedMentor.customName : undefined,
        gender: savedMentor.gender === "female" || savedMentor.gender === "male"
          ? savedMentor.gender
          : getMentorGender(restoredMentorName),
      });
    } else {
      setMentor(savedMentor ?? baseMentor ?? null);
    }
    setSemester(data.semester ?? 1);
    setRound(data.round ?? 1);
    setCurrentEvent(EVENTS.find((item) => item.id === data.currentEvent?.id) ?? data.currentEvent ?? null);
    setActiveCampusEvent(CAMPUS_EVENTS.find((item) => item.id === data.activeCampusEvent?.id) ?? data.activeCampusEvent ?? null);
    setCampusEventResult(data.campusEventResult ?? null);
    setSeenEventIds(new Set(Array.isArray(data.seenEventIds) ? data.seenEventIds : []));
    setActionMemory(data.actionMemory && typeof data.actionMemory === "object" ? data.actionMemory : createActionMemory());
    setSeenCampusIds(new Set(Array.isArray(data.seenCampusIds) ? data.seenCampusIds : []));
    setChosenAction(ACTIONS.find((item) => item.id === data.chosenAction?.id) ?? data.chosenAction ?? null);
    setActionDelta(data.actionDelta ?? {});
    setEventDelta(data.eventDelta ?? {});
    setSelectedEventBranch(data.selectedEventBranch ?? null);
    setEnding(ENDINGS.find((item) => item.id === data.ending?.id) ?? data.ending ?? null);
    setActionNarrative(data.actionNarrative ?? "");
    setSelectedOfferId(data.selectedOfferId ?? null);
    setSelectedInternshipId(data.selectedInternshipId ?? null);
    setShowTutorial(Boolean(data.showTutorial));
    setTutorialStep(data.tutorialStep ?? 0);
    setPastInternships(Array.isArray(data.pastInternships) ? data.pastInternships : []);
    setCurrentOfferedInternships(Array.isArray(data.currentOfferedInternships) ? data.currentOfferedInternships : []);
    setSelectedInternshipIds(Array.isArray(data.selectedInternshipIds) ? data.selectedInternshipIds : []);
    setInternshipChannel(data.internshipChannel === "direct" || data.internshipChannel === "referral" ? data.internshipChannel : "official");
    setInternshipApplications(Array.isArray(data.internshipApplications) ? data.internshipApplications : []);
    setCurrentInternshipUpdates(Array.isArray(data.currentInternshipUpdates) ? data.currentInternshipUpdates : []);
    setInternshipApplicationFeedback(typeof data.internshipApplicationFeedback === "string" ? data.internshipApplicationFeedback : "");
    setOfferBuffs(data.offerBuffs ?? {});
    setIsResumeOpen(Boolean(data.isResumeOpen));
    setReceivedOffers(Array.isArray(data.receivedOffers)
      ? data.receivedOffers.map((savedCompany: Company) => COMPANIES.find((company) => company.id === savedCompany.id) ?? savedCompany)
      : null);
    setAutumnState(data.autumnState ?? null);
    setAutumnCompleted(Boolean(data.autumnCompleted));
    setAutumnPassedIds(Array.isArray(data.autumnPassedIds) ? data.autumnPassedIds : null);
    setAutumnPoolReveals(Array.isArray(data.autumnPoolReveals) ? data.autumnPoolReveals : []);
    setCurrentRunUnlockedAchievements(
      Array.isArray(data.currentRunUnlockedAchievements)
        ? data.currentRunUnlockedAchievements.filter((id: unknown): id is string => typeof id === "string")
        : [],
    );
    setAchievementToastQueue([]);
    setAchievementAlert(false);
    setPlayerRanking(data.playerRanking ?? null);
    setHasSubmittedResult(Boolean(data.hasSubmittedResult));
    setDesktopGameSection("map");
    return true;
  }, []);

  const writeLocalSave = useCallback((showFeedback = false) => {
    if (phase === "intro") return;
    try {
      const gameState = buildGameState();
      const persisted = safeStorage.setItem(STORAGE_KEY, JSON.stringify(gameState));
      setLocalSaveUpdatedAt(gameState.savedAt);
      if (showFeedback) setLocalSaveFeedback(persisted ? "进度已保存到当前浏览器" : "进度仅保留在本次页面中，刷新或退出后可能丢失");
    } catch (error) {
      console.error("Failed to save game", error);
      setLocalSaveFeedback("保存失败，请检查浏览器存储权限");
    }
  }, [phase, buildGameState]);

  // 游戏状态变化后自动保存，短暂延迟用于合并同一次结算产生的多项更新。
  useEffect(() => {
    if (phase === "intro") return;
    const timer = window.setTimeout(() => writeLocalSave(false), 250);
    return () => window.clearTimeout(timer);
  }, [phase, writeLocalSave]);

  // 首次进入时自动读取上一次本地进度。
  useEffect(() => {
    const saved = safeStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const data = JSON.parse(saved) as Record<string, any>;
      if (restoreGameState(data)) {
        setLocalSaveUpdatedAt(typeof data.savedAt === "string" ? data.savedAt : null);
      }
    } catch (error) {
      console.error("Failed to load save game", error);
      safeStorage.removeItem(STORAGE_KEY);
      setLocalSaveUpdatedAt(null);
    }
  }, [restoreGameState]);

  const saveLocalGame = useCallback((slotIndex: number) => {
    setLocalSaveFeedback("");
    if (phase === "intro") return;
    try {
      const gameState = buildGameState();
      const persisted = safeStorage.setItem(LOCAL_SAVE_SLOT_KEYS[slotIndex], JSON.stringify(gameState));
      setLocalSaveSlots(readLocalSaveSlotSummaries());
      setLocalSaveFeedback(persisted ? `已保存到存档 ${slotIndex + 1}` : `存档 ${slotIndex + 1} 仅在本次页面有效，退出后可能丢失`);
    } catch (error) {
      console.error("Failed to save slot", error);
      setLocalSaveFeedback("保存失败，请检查浏览器存储权限");
    }
  }, [phase, buildGameState]);

  const loadLocalGame = useCallback((slotIndex: number) => {
    setLocalSaveFeedback("");
    const saved = safeStorage.getItem(LOCAL_SAVE_SLOT_KEYS[slotIndex]);
    if (!saved) {
      setLocalSaveSlots(readLocalSaveSlotSummaries());
      setLocalSaveFeedback(`存档 ${slotIndex + 1} 不存在`);
      return;
    }
    try {
      const data = JSON.parse(saved) as Record<string, any>;
      if (!restoreGameState(data)) throw new Error("Invalid local save");
      setLocalSaveUpdatedAt(typeof data.savedAt === "string" ? data.savedAt : null);
      setLocalSaveFeedback(`已读取存档 ${slotIndex + 1}`);
      setIsSettingsOpen(false);
    } catch (error) {
      console.error("Failed to restore save slot", error);
      setLocalSaveFeedback(`存档 ${slotIndex + 1} 已损坏，无法读取`);
    }
  }, [restoreGameState]);

  const deleteLocalSave = useCallback((slotIndex: number) => {
    const persisted = safeStorage.removeItem(LOCAL_SAVE_SLOT_KEYS[slotIndex]);
    setLocalSaveSlots(readLocalSaveSlotSummaries());
    setLocalSaveFeedback(persisted ? `存档 ${slotIndex + 1} 已删除` : "仅移除了本次页面内的存档，设备上的旧存档未能删除");
  }, []);

  // === 埋点 game_quit：监听页面隐藏/关闭，记录退出点 ===
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        // 只在未到达结局时记录"中途退出"
        if (phase !== "ending") {
          const turnIndex = stats ? (semester - 1) * 4 + (round - 1) : null;
          tracker.track("game_quit", {
            last_phase: phase,
            last_turn_index: turnIndex,
            quit_reason: "tab_hidden",
            stats_at_quit: stats,
          }, {
            turnIndex,
            semester,
            round,
            phase,
            statsSnapshot: stats,
          });
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", handleVisibility);
    };
  }, [phase, semester, round, stats]);

  // 监听结局状态，提交数据并获取统计
  useEffect(() => {
    if (phase === "ending" && ending && stats && finalScore && !hasSubmittedResult) {
      // 正常结局会在同一轮补发结局类成就，稍等一次状态合并后再固化成绩。
      const timer = window.setTimeout(() => {
        setHasSubmittedResult(true);
        setRankingPending(true);
      const submitAndFetch = async () => {
        try {
          const { anonymousId, gameId } = tracker.getIdentifiers();
          const selectedCompany = selectedOfferId ? COMPANIES.find((company) => company.id === selectedOfferId) ?? null : null;
          const payload = {
            anonymous_id: anonymousId,
            game_id: gameId,
            player_display_name: character?.name ?? null,
            ending_id: ending.id,
            ending_title: ending.title,
            offer_id: selectedOfferId,
            offer_name: selectedCompany?.name ?? null,
            route_id: getOfferRouteId(selectedOfferId),
            mentor_id: mentor?.id ?? null,
            mentor_name: mentor?.name ?? null,
            character_tier: character ? TIER_LABELS[character.undergradTier] : null,
            undergrad_school: character?.undergradSchool ?? null,
            master_school: character?.masterSchool ?? null,
            is_overseas: character?.isOverseas ?? false,
            initial_stats: initialStats ?? stats,
            final_stats: stats,
            turns_completed: turnsCompleted,
            internship_ids: pastInternships.map((item) => item.id),
            achievement_ids: currentRunUnlockedAchievements,
            client_score_total: finalScore.preciseTotal,
            score_version: FINAL_SCORE_VERSION,
            season_id: FINAL_SCORE_SEASON_ID,
          };

          const { data: scoreData, error: scoreError } = await supabase.rpc("submit_game_result_v1", { p_result: payload });
          if (!scoreError && scoreData && typeof scoreData === "object") {
            const result = scoreData as Record<string, any>;
            const currentPlayer = result.currentPlayer as Record<string, any> | undefined;
            if (currentPlayer) {
              setPlayerRanking({
                rank: Number(currentPlayer.rank ?? 0),
                totalPlayers: Number(currentPlayer.totalPlayers ?? result.totalPlayers ?? 0),
                percentile: Number(currentPlayer.percentile ?? 0),
                routeRank: currentPlayer.routeRank == null ? null : Number(currentPlayer.routeRank),
                routePlayers: currentPlayer.routePlayers == null ? null : Number(currentPlayer.routePlayers),
              });
            }
          } else {
            // 数据库脚本尚未安装时继续保留原有结局分布采集，不信任客户端分数参与排名。
            console.warn("排行榜 RPC 暂不可用，已降级为基础结局统计。", scoreError?.message);
            const legacyPayload = {
              ending_title: ending.title,
              offer_name: selectedCompany?.name ?? null,
              character_tier: character ? TIER_LABELS[character.undergradTier] : null,
              undergrad_school: character?.undergradSchool ?? null,
              master_school: character?.masterSchool ?? null,
              is_overseas: character?.isOverseas ?? false,
              mentor_name: mentor?.name ?? null,
              final_stats: stats,
              internship_count: pastInternships.length,
            };
            await supabase.from("game_results").insert(legacyPayload);
          }

          const { count: totalCount, error: countError } = await supabase
            .from('game_results')
            .select('*', { count: 'exact', head: true });
          const { count: sameEndingCount, error: sameEndingError } = await supabase
            .from('game_results')
            .select('*', { count: 'exact', head: true })
            .eq('ending_title', ending.title);
          if (!countError && !sameEndingError) {
            setGlobalEndingStats({
              total: totalCount || 0,
              sameEndingCount: sameEndingCount || 0
            });
          }
        } catch (err) {
          console.error('Supabase: 未知错误', err);
        } finally {
          setRankingPending(false);
        }
      };
      submitAndFetch();
      }, 250);
      return () => window.clearTimeout(timer);
    }
  }, [phase, ending, stats, finalScore, hasSubmittedResult, selectedOfferId, character, mentor, initialStats, turnsCompleted, pastInternships, currentRunUnlockedAchievements]);

  const loadGlobalDistribution = useCallback(async () => {
    if (distributionLoading || globalDistribution) return;
    setDistributionLoading(true);
    setDistributionError("");

    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc("get_game_result_distribution");
      let distribution: GameResultDistribution | null = null;

      if (!rpcError && rpcData) {
        distribution = normalizeGameResultDistribution(rpcData);
      } else {
        // Compatibility fallback for projects that have not installed the aggregate RPC yet.
        const pageSize = 1000;
        const rows: GameResultDistributionRow[] = [];
        for (let from = 0; from < 100000; from += pageSize) {
          const { data, error } = await supabase
            .from("game_results")
            .select("ending_title, offer_name")
            .range(from, from + pageSize - 1);
          if (error) throw rpcError ?? error;
          const page = (data ?? []) as GameResultDistributionRow[];
          rows.push(...page);
          if (page.length < pageSize) break;
        }
        distribution = aggregateGameResultRows(rows);
      }

      setGlobalDistribution(fictionalizeTapTapData(distribution));
    } catch (error) {
      console.error("Supabase: 全服分布获取失败", error);
      setDistributionError("暂时无法读取全服分布，请稍后重试");
    } finally {
      setDistributionLoading(false);
    }
  }, [distributionLoading, globalDistribution]);

  const loadLeaderboard = useCallback(async (board: "overall" | "route" | "growth") => {
    setLeaderboardLoading(true);
    setLeaderboardError("");
    try {
      const routeId = board === "route" ? getOfferRouteId(selectedOfferId) : null;
      if (board === "route" && !routeId) {
        setLeaderboardRows([]);
        setLeaderboardTotal(0);
        setLeaderboardError("本局没有可用于路线榜的 Offer 路线");
        return;
      }
      const { data, error } = await supabase.rpc("get_leaderboard", {
        p_season_id: FINAL_SCORE_SEASON_ID,
        p_score_version: FINAL_SCORE_VERSION,
        p_board_type: board === "growth" ? "growth" : "overall",
        p_route_id: routeId,
        p_mentor_id: null,
        p_limit: 50,
        p_offset: 0,
      });
      if (error) throw error;
      const result = data && typeof data === "object" ? data as Record<string, unknown> : {};
      setLeaderboardTotal(Number(result.totalPlayers ?? 0));
      setLeaderboardRows(fictionalizeTapTapData(Array.isArray(result.rows) ? result.rows as LeaderboardRow[] : []));
    } catch (error) {
      console.error("Supabase: 排行榜读取失败", error);
      setLeaderboardRows([]);
      setLeaderboardTotal(0);
      setLeaderboardError("排行榜服务暂不可用，请先安装数据库评分脚本或稍后重试");
    } finally {
      setLeaderboardLoading(false);
    }
  }, [selectedOfferId]);

  useEffect(() => {
    if (!isLeaderboardOpen || phase !== "ending") return;
    void loadLeaderboard(leaderboardBoard);
  }, [isLeaderboardOpen, leaderboardBoard, phase, loadLeaderboard]);

  // 开始游戏：姓名固定，学校与属性仍可重新生成
  const startGame = useCallback(() => {
    const normalizedName = playerNameInput.trim().replace(/\s+/g, " ");
    if (!normalizedName) {
      setPlayerNameError("请先输入你的名字");
      return;
    }
    const { character: c, stats: s } = generateCharacter(normalizedName);
    // === 埋点 game_start ===
    tracker.startNewGame();
    tracker.track("game_start", {
      entry_source: document.referrer ? "external" : "direct",
      is_returning_player: safeStorage.getItem("tracker_anonymous_id") !== null,
      name_length: normalizedName.length,
    }, { phase: "intro" });
    setPlayerNameInput(normalizedName);
    setPlayerNameError("");
    setRerollFeedback("");
    setCharacter(c);
    setStats(s);
    setInitialStats(null);
    setPlayerRanking(null);
    roundStartStatsRef.current = s;
    setLastRoundDelta({});
    setSemester(1);
    setRound(1);
    setIsMentorUnlocked(false);
    setIsMentorFirstMeet(false);
    setIsMentorOfficeOpen(false);
    setSeenEventIds(new Set());
    setSeenCampusIds(new Set());
    setActionMemory(createActionMemory());
    setPhase("chargen");
  }, [playerNameInput]);

  const rerollBackground = useCallback(async () => {
    if (!character || rerollPendingRef.current) return;
    if (IS_TAPTAP_BUILD) {
      if (Date.now() < TAPTAP_AD_READY_AT) return;
      const gateway = getTapTapRewardedReroll();
      if (!gateway) {
        setRerollFeedback("激励视频广告尚未配置或暂不可用，当前背景可直接继续游戏。");
        return;
      }
      rerollPendingRef.current = true;
      setRerollPending(true);
      setRerollFeedback("正在准备激励视频…");
      try {
        const result = await gateway.watch();
        if (result !== "completed") {
          setRerollFeedback(result === "dismissed" ? "未看完广告，背景保持不变。" : "暂无可播放的广告，请稍后再试。");
          return;
        }
      } finally {
        rerollPendingRef.current = false;
        setRerollPending(false);
      }
    }
    const next = generateCharacter(character.name);
    setCharacter(next.character);
    setStats(next.stats);
    setInitialStats(null);
    roundStartStatsRef.current = next.stats;
    setRerollFeedback(IS_TAPTAP_BUILD ? "广告已看完，已生成新背景。" : "");
  }, [character]);

  const confirmCharacter = useCallback(() => {
    // === 埋点 character_confirm ===
    if (character && stats) {
      tracker.track("character_confirm", {
        name_length: character.name.length,
        tier: TIER_LABELS[character.masterTier] ?? `tier_${character.masterTier}`,
        undergrad_school: character.undergradSchool,
        master_school: character.masterSchool,
        is_overseas: character.isOverseas,
        init_stats: stats,
      }, {
        phase: "chargen",
        statsSnapshot: stats,
      });
    }
    setPhase("mentor_choice");
  }, [character, stats]);

  const updateInternshipDetails = useCallback((internshipId: string, updates: InternshipEditableDetails) => {
    setPastInternships((previous) => previous.map((internship) => (
      internship.id === internshipId ? { ...internship, ...updates } : internship
    )));
  }, []);

  const maybeShowEvent = useCallback(
    (currentStats: Stats, sem: number, seen: Set<string>) => {
      setSelectedEventBranch(null);
      setIsCustomEventActionOpen(false);
      setCustomEventAction("");
      setCustomEventActionFeedback("");
      customEventEvaluationAbortRef.current?.abort();
      customEventEvaluationAbortRef.current = null;
      setIsEvaluatingCustomEventAction(false);
      const hasEvent = Math.random() < 0.75;
      if (!hasEvent) {
        setPhase("action_choice");
        return;
      }
      const causalStats: CausalStats = currentStats;
      const ev = getCausalEvent(
        EVENTS,
        seen,
        causalStats,
        actionMemory,
        { isOverseas: character?.isOverseas || false, semester: sem, partners },
      );
      if (!ev) {
        setPhase("action_choice");
      } else {
        setCurrentEvent(ev);
        setPhase("event_view");
      }
    },
    [character, actionMemory, partners]
  );

  const selectMentor = useCallback(
    (m: Mentor, customName?: string) => {
      if (!stats) return;
      const finalMentor: Mentor = { ...m };
      if (customName && customName.trim()) {
        finalMentor.customName = customName.trim().slice(0, 12);
      }
      // 把随机命中的名字落到 mentor.name，保证存档/显示一致
      const rolled = rolledMentorNames[m.id];
      const profileName = rolled || m.name;
      if (rolled && !finalMentor.customName) {
        finalMentor.name = rolled;
      }
      finalMentor.gender = getMentorGender(profileName);
      setMentor(finalMentor);
      setIsMentorUnlocked(false);
      setIsMentorFirstMeet(false);
      setIsMentorOfficeOpen(false);

      // —— 社交系统初始化：同步 NPC 显示名 + 通过对话树触发开场白 ——
      const displayName = (finalMentor.customName && finalMentor.customName.trim())
        ? finalMentor.customName.trim()
        : finalMentor.name;
      setProfessorDisplayName(displayName);
      setSocialState((prev) => {
        // 初始化 professor bond，好感度沿用 bonuses 结算后的值
        const { newStats } = applyEffects(stats, m.bonuses);
        const initFavor = newStats.mentorFavorability ?? 30;
        // 先建空 state + bond，然后用对话树引擎触发 prof_opening
        const withBond: SocialState = {
          ...prev,
          bonds: {
            ...prev.bonds,
            professor: {
              npcId: "professor",
              favorability: initFavor,
              messageIds: [],
              anchorFlags: [],
              lastInteractionRound: 0,
              completedTreeIds: [],
              activeTreeId: null,
              activeNodeId: null,
              pendingTreeIds: [],
              chatsThisRound: 0,
              milestoneFlags: [],
              lastChatsResetRound: 0,
            },
          },
        };
        // 触发开场对话树（trigger.type="unlock" 会自动命中已解锁的 professor）
        const triggered = checkTreeTriggers(withBond, {
          semester: 1,
          round: 1,
          totalRound: 1,
        });
        return triggered.state;
      });

      const { newStats } = applyEffects(stats, m.bonuses);
      // 注入导师类型决定的初始论文分（学术35 / 海归25 / 实践15 / 放养0）
      const finalStats = { ...newStats, thesisScore: getInitialThesisScore(m.id) };
      setStats(finalStats);
      setInitialStats(finalStats);
      setFinanceState(createInitialFinance(finalStats.money ?? 38, character?.isOverseas ?? false));
      maybeShowEvent(finalStats, 1, new Set());
      setShowTutorial(true);
      setTutorialStep(0);
      setDesktopGameSection("map");
      // === 埋点 mentor_select ===
      tracker.track("mentor_select", {
        mentor_id: m.id,
        mentor_name: finalMentor.name,
        mentor_custom_name: finalMentor.customName ?? null,
      }, { phase: "mentor_choice" });
      tracker.setContext({ turnIndex: 0, semester: 1, round: 1, phase: "event_view" });
    },
    [stats, maybeShowEvent, rolledMentorNames]
  );

  /**
   * 把微信侧引擎（打招呼 / 对话树）产生的好感度变化回写到 AVG 侧本地好感状态，
   * 实现全双工同步：界面展示、恋爱门槛、伴侣 buff、修罗场事件都读本地状态。
   */
  const syncNpcFavorDelta = useCallback((npcId: string, delta: number) => {
    if (!delta) return;
    const clampFavor = (v: number) => Math.max(0, Math.min(100, v));
    switch (npcId) {
      case "professor":
      case "mentor":
        setStats((prev) => (prev ? { ...prev, mentorFavorability: clampFavor(prev.mentorFavorability + delta) } : prev));
        break;
      case "zhang_yifan":
      case "peer":
        setPeerFavorability((prev) => clampFavor(prev + delta));
        break;
      case "lu_yuchen":
        setLuYuchenFavorability((prev) => clampFavor(prev + delta));
        break;
      case "bai_xu":
        setBaiXuFavorability((prev) => clampFavor(prev + delta));
        break;
      case "jiang_huai":
        setJiangHuaiFavorability((prev) => clampFavor(prev + delta));
        break;
      case "shen_qinghuai":
      case "lab_senior":
        setShenQinghuaiFavorability((prev) => clampFavor(prev + delta));
        break;
      default:
        break;
    }
  }, []);

  /** 玩家在消息 Tab 选择回复当前 NPC —— 通过对话树引擎推进 */
  const handleSocialReply = useCallback(
    (option: NPCReplyOption) => {
      const currentRound = (semester - 1) * 4 + round;
      const targetNpcId = activeSocialNpcId;

      // 应用 statEffects 的回调（对话树引擎会调用它）
      const applyStatEffects = (effects: Record<string, number>) => {
        setStats((prevStats) => {
          if (!prevStats) return prevStats;
          const next = { ...prevStats };
          for (const [key, delta] of Object.entries(effects)) {
            // 只更新 Stats 中存在的数值字段
            if (key in next && typeof (next as Record<string, unknown>)[key] === "number") {
              (next as Record<string, number>)[key] = Math.max(
                0,
                Math.min(100, ((next as Record<string, number>)[key] as number) + delta),
              );
            }
          }
          return next;
        });
      };

      // 同步推进引擎，按前后 bond 差值把好感变化回写到 AVG 侧（全 NPC 通用）
      const prevFavor = socialState.bonds[targetNpcId]?.favorability ?? 30;
      const nextSocial = advanceDialogue(socialState, targetNpcId, option.id, applyStatEffects, currentRound);
      setSocialState(nextSocial);
      const nextFavor = nextSocial.bonds[targetNpcId]?.favorability ?? prevFavor;
      syncNpcFavorDelta(targetNpcId, nextFavor - prevFavor);
    },
    [semester, round, activeSocialNpcId, socialState, syncNpcFavorDelta]
  );

  /** 进入消息 Tab 时标记当前 NPC 已读 */
  const handleSocialMarkRead = useCallback(() => {
    setSocialState((prev) => markAllRead(prev, activeSocialNpcId));
  }, [activeSocialNpcId]);

  /** 切换消息 Tab 中的 NPC */
  const handleSocialSelectNpc = useCallback((npcId: string) => {
    setActiveSocialNpcId(npcId);
    setSocialState((prev) => markAllRead(prev, npcId));
  }, []);

  /** 在联系人 Tab / 消息 Tab 主动发消息（打招呼） */
  const handleSocialGreeting = useCallback((npcId: string, customText?: string) => {
    const totalRound = (semester - 1) * 4 + round;
    // 同步调用引擎：首条消息 +2 好感，后续消息忙碌不回好感（规则在 sendGreeting 内部）
    const prevFavor = socialState.bonds[npcId]?.favorability ?? 30;
    const nextSocial = sendGreeting(socialState, npcId, totalRound, customText);
    setSocialState(nextSocial);
    // 把引擎产生的好感变化回写 AVG 侧本地状态，否则界面与恋爱系统看不到加成
    const nextFavor = nextSocial.bonds[npcId]?.favorability ?? prevFavor;
    syncNpcFavorDelta(npcId, nextFavor - prevFavor);
    setActiveSocialNpcId(npcId);
  }, [semester, round, socialState, syncNpcFavorDelta]);

  // 角色确认后，进入第一回合（先判断事件）
  const beginFirstRound = useCallback(() => {
    if (!character || !stats) return;
    maybeShowEvent(stats, 1, new Set());
  }, [character, stats, maybeShowEvent]);

  // 玩家选择事件分支：此时结算属性，但先停留在结果叙事页。
  const chooseEventBranch = useCallback((branch: EventBranchOption) => {
    if (!currentEvent || !stats || selectedEventBranch) return;

    // 选项属性门槛：未达标不可选（双保险，UI 层同时锁定）
    if (branch.requireStat) {
      const current = (stats as Record<string, number | undefined>)[branch.requireStat.key] ?? 0;
      if (current < branch.requireStat.min) return;
    }

    // 条件变体：选择时判定（如导师好感 ≥ 85 触发"网开一面"分支）
    let resolved = branch;
    if (branch.variant) {
      const v = (stats as Record<string, number | undefined>)[branch.variant.when.stat] ?? 0;
      if (v >= branch.variant.when.min) {
        resolved = {
          ...branch,
          tag: branch.variant.tag ?? branch.tag,
          effects: branch.variant.effects,
          npcEffects: branch.variant.npcEffects ?? branch.npcEffects,
          resultText: branch.variant.resultText,
        };
      }
    }

    const newSeen = new Set(seenEventIds);
    newSeen.add(currentEvent.id);
    setSeenEventIds(newSeen);

    // 汇总 NPC 好感变化：显式 npcEffects + 伴侣连锁分摊
    const npcDeltas: Record<string, number> = { ...(resolved.npcEffects ?? {}) };
    if (resolved.npcEffectsOtherPartners !== undefined) {
      for (const pId of partners) {
        if (!(pId in npcDeltas)) npcDeltas[pId] = resolved.npcEffectsOtherPartners;
      }
    }

    // 导师好感并入 stats.mentorFavorability 走统一结算
    const statEffects: Record<string, number> = { ...resolved.effects };
    for (const key of ["professor", "mentor"]) {
      if (npcDeltas[key] !== undefined) {
        statEffects.mentorFavorability = (statEffects.mentorFavorability ?? 0) + npcDeltas[key];
        delete npcDeltas[key];
      }
    }

    const { newStats, delta } = applyEffects(stats, statEffects);
    setStats(newStats);
    setEventDelta(delta);

    // NPC 专属好感结算（clamp 0-100，记录实际变化供结算面板展示）
    if (Object.keys(npcDeltas).length > 0) {
      const clampFavor = (v: number) => Math.max(0, Math.min(100, v));
      const currentFavor: Record<string, number> = {
        zhang_yifan: peerFavorability,
        peer: peerFavorability,
        lu_yuchen: luYuchenFavorability,
        bai_xu: baiXuFavorability,
        jiang_huai: jiangHuaiFavorability,
        shen_qinghuai: shenQinghuaiFavorability,
        lab_senior: shenQinghuaiFavorability,
      };
      const applyFavor = (d: number) => (prev: number) => clampFavor(prev + d);
      const actual: Record<string, number> = {};
      for (const [npcId, d] of Object.entries(npcDeltas)) {
        const prev = currentFavor[npcId];
        if (typeof prev !== "number") continue;
        actual[npcId] = clampFavor(prev + d) - prev;
      }
      for (const [npcId, d] of Object.entries(npcDeltas)) {
        switch (npcId) {
          case "zhang_yifan":
          case "peer":
            setPeerFavorability(applyFavor(d));
            break;
          case "lu_yuchen":
            setLuYuchenFavorability(applyFavor(d));
            break;
          case "bai_xu":
            setBaiXuFavorability(applyFavor(d));
            break;
          case "jiang_huai":
            setJiangHuaiFavorability(applyFavor(d));
            break;
          case "shen_qinghuai":
          case "lab_senior":
            setShenQinghuaiFavorability(applyFavor(d));
            break;
          default:
            break;
        }
      }
      setEventNpcDelta(actual);
    } else {
      setEventNpcDelta({});
    }

    setSelectedEventBranch(resolved);
    setChosenEventBranchesRecord((prev) => ({ ...prev, [currentEvent.id]: resolved.id }));
    setTimeout(() => {
      checkAndUnlockAchievements({
        stats: newStats,
        chosenEventBranches: { [currentEvent.id]: resolved.id },
      });
    }, 0);

    // 行为记忆：记录事件结算（更新节奏因子 / 锁定必触发标记）
    setActionMemory((prev) => {
      const meta = EVENT_META[currentEvent.id];
      const theme = meta?.theme ?? "growth";
      const mood = meta?.mood ?? (currentEvent.type ?? "positive");
      let next = recordEventOutcome(prev, currentEvent.id, theme, mood);
      if (isGuaranteedHit(currentEvent.id, prev, newStats, semester)) {
        next = markGuaranteedTriggered(next, currentEvent.id);
      }
      return next;
    });

    // 特殊事件仍保留原有的名牌厂加成。
    if (currentEvent.id === "e45") {
      setOfferBuffs((previous) => ({ ...previous, tencent: (previous.tencent || 0) + 15, bytedance: (previous.bytedance || 0) + 15 }));
    } else if (currentEvent.id === "e46") {
      setOfferBuffs((previous) => ({ ...previous, xiaohongshu: (previous.xiaohongshu || 0) + 20, bilibili: (previous.bilibili || 0) + 20 }));
    } else if (currentEvent.id === "e47") {
      setOfferBuffs((previous) => ({ ...previous, google: (previous.google || 0) + 20, microsoft: (previous.microsoft || 0) + 20 }));
    }
  }, [currentEvent, stats, seenEventIds, selectedEventBranch, semester, partners, peerFavorability, luYuchenFavorability, baiXuFavorability, jiangHuaiFavorability, shenQinghuaiFavorability, checkAndUnlockAchievements]);

  const submitCustomEventAction = useCallback(async () => {
    const action = customEventAction.trim();
    if (!currentEvent || !stats || selectedEventBranch || isEvaluatingCustomEventAction || action.length < 10) return;

    customEventEvaluationAbortRef.current?.abort();
    const controller = new AbortController();
    customEventEvaluationAbortRef.current = controller;
    setIsEvaluatingCustomEventAction(true);
    setWaitingQuipTick(Math.floor(Math.random() * AI_WAITING_QUIPS.length));
    setCustomEventActionFeedback("");

    try {
      const evaluation = fictionalizeTapTapData(await evaluateCustomEventAction({
        event: {
          id: currentEvent.id,
          title: personalizeMentorText(currentEvent.title, mentor),
          description: personalizeMentorText(currentEvent.description, mentor),
          type: currentEvent.type,
        },
        action,
        stats,
        character,
        semester,
        referenceBranches: (EVENT_BRANCHES[currentEvent.id] ?? []).map((branch) => ({
          label: branch.label,
          tag: branch.tag,
          effects: branch.effects,
        })),
        signal: controller.signal,
      }));

      setUsedFreeActionFlag(true);
      setTimeout(() => {
        checkAndUnlockAchievements({ usedFreeAction: true });
      }, 0);

      chooseEventBranch({
        id: "D",
        label: evaluation.summary,
        tag: evaluation.tag,
        effects: evaluation.effects,
        resultText: evaluation.resultText,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        setCustomEventActionFeedback("已取消推演，你的输入已保留，可以修改后重新提交。");
      } else {
        console.error("Custom event evaluation failed:", error);
        setCustomEventActionFeedback(error instanceof Error ? error.message : "AI 推演失败，请稍后重试。");
      }
    } finally {
      if (customEventEvaluationAbortRef.current === controller) {
        customEventEvaluationAbortRef.current = null;
        setIsEvaluatingCustomEventAction(false);
      }
    }
  }, [
    character,
    chooseEventBranch,
    currentEvent,
    customEventAction,
    isEvaluatingCustomEventAction,
    mentor,
    selectedEventBranch,
    semester,
    stats,
  ]);

  // AI 推演等待期间每 5 秒轮换一句风味文案
  useEffect(() => {
    if (!isEvaluatingCustomEventAction) return;
    const timer = window.setInterval(() => setWaitingQuipTick((v) => v + 1), 5000);
    return () => window.clearInterval(timer);
  }, [isEvaluatingCustomEventAction]);

  // ── e62 那艺娜演唱会事件专属 BGM：玩家真正看到事件页时才循环播放，关闭即停 ──
  // 注意：事件抽中时玩家可能还停在地图页（事件卡隐藏），此时响起会剧透，
  // 因此必须等玩家点进「本回合」面板（desktopGameSection === "round"）才播放
  const eventBgmRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const shouldPlay =
      currentEvent?.id === "e62" &&
      phase === "event_view" &&
      desktopGameSection === "round";
    if (shouldPlay && !eventBgmRef.current) {
      const audio = new Audio("assets/audio/bgm/e62_nayina.mp3");
      audio.volume = 0.55;
      audio.loop = true;
      audioSettings.register(audio);
      eventBgmRef.current = audio;
      audio.play().catch(() => {
        // 浏览器自动播放策略受阻时静默容错
      });
    } else if (!shouldPlay && eventBgmRef.current) {
      eventBgmRef.current.pause();
      audioSettings.unregister(eventBgmRef.current);
      eventBgmRef.current = null;
    }
  }, [currentEvent, phase, desktopGameSection]);
  useEffect(
    () => () => {
      if (eventBgmRef.current) {
        eventBgmRef.current.pause();
        audioSettings.unregister(eventBgmRef.current);
        eventBgmRef.current = null;
      }
    },
    [],
  );

  // ── 随机事件专属音频：事件页首次展示时只播放一遍 ──
  const oneShotEventAudioRef = useRef<HTMLAudioElement | null>(null);
  const playedOneShotEventIdRef = useRef<string | null>(null);
  useEffect(() => {
    const eventId = currentEvent?.id ?? null;
    const audioUrl = eventId ? ONE_SHOT_EVENT_AUDIO[eventId] : undefined;
    const shouldPlay = Boolean(audioUrl) && phase === "event_view" && desktopGameSection === "round";

    if (!audioUrl) playedOneShotEventIdRef.current = null;

    if (shouldPlay && eventId && audioUrl && playedOneShotEventIdRef.current !== eventId) {
      if (oneShotEventAudioRef.current) {
        oneShotEventAudioRef.current.pause();
        audioSettings.unregister(oneShotEventAudioRef.current);
      }
      const audio = new Audio(audioUrl);
      audio.volume = 0.65;
      audio.loop = false;
      audioSettings.register(audio);
      playedOneShotEventIdRef.current = eventId;
      oneShotEventAudioRef.current = audio;
      audio.addEventListener("ended", () => {
        audioSettings.unregister(audio);
        if (oneShotEventAudioRef.current === audio) oneShotEventAudioRef.current = null;
      }, { once: true });
      audio.play().catch(() => {
        // 浏览器自动播放策略受阻时静默容错；本次事件不重复尝试，避免意外重播。
      });
    } else if (!shouldPlay && oneShotEventAudioRef.current) {
      oneShotEventAudioRef.current.pause();
      audioSettings.unregister(oneShotEventAudioRef.current);
      oneShotEventAudioRef.current = null;
    }
  }, [currentEvent, phase, desktopGameSection]);
  useEffect(
    () => () => {
      if (oneShotEventAudioRef.current) {
        oneShotEventAudioRef.current.pause();
        audioSettings.unregister(oneShotEventAudioRef.current);
        oneShotEventAudioRef.current = null;
      }
    },
    [],
  );

  // ── 电脑终端（求职/微信界面）环境 BGM：打开电脑期间循环播放，返回即停 ──
  const computerBgmRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const shouldPlay = desktopGameSection === "computer";
    if (shouldPlay && !computerBgmRef.current) {
      const audio = new Audio("assets/audio/bgm/computer_terminal.mp3");
      audio.volume = 0.4;
      audio.loop = true;
      audioSettings.register(audio);
      computerBgmRef.current = audio;
      audio.play().catch(() => {
        // 浏览器自动播放策略受阻时静默容错
      });
    } else if (!shouldPlay && computerBgmRef.current) {
      computerBgmRef.current.pause();
      audioSettings.unregister(computerBgmRef.current);
      computerBgmRef.current = null;
    }
  }, [desktopGameSection]);
  useEffect(
    () => () => {
      if (computerBgmRef.current) {
        computerBgmRef.current.pause();
        audioSettings.unregister(computerBgmRef.current);
        computerBgmRef.current = null;
      }
    },
    [],
  );
  // 看完分支结果后返回地图继续行动；没有分支数据的旧事件沿用原结算方式。
  const acknowledgeEvent = useCallback(() => {
    if (!currentEvent || !stats) return;
    const branches = EVENT_BRANCHES[currentEvent.id] ?? [];
    if (branches.length > 0) {
      if (!selectedEventBranch) return;
      setPhase("action_choice");
      setDesktopGameSection("map");
      return;
    }

    const newSeen = new Set(seenEventIds);
    newSeen.add(currentEvent.id);
    setSeenEventIds(newSeen);
    const { newStats, delta } = applyEffects(stats, currentEvent.effects);
    setStats(newStats);
    setEventDelta(delta);
    // 行为记忆：旧式无分支事件也要结算
    setActionMemory((prev) => {
      const meta = EVENT_META[currentEvent.id];
      const theme = meta?.theme ?? "growth";
      const mood = meta?.mood ?? (currentEvent.type ?? "positive");
      let next = recordEventOutcome(prev, currentEvent.id, theme, mood);
      if (isGuaranteedHit(currentEvent.id, prev, newStats, semester)) {
        next = markGuaranteedTriggered(next, currentEvent.id);
      }
      return next;
    });
    setPhase("action_choice");
    setDesktopGameSection("map");
  }, [currentEvent, stats, seenEventIds, selectedEventBranch, semester]);

  // 玩家选择行动
  const chooseAction = useCallback(
    (action: Action) => {
      const pendingInterview = internshipApplications.find((application) => application.status === "interview");
      if (pendingInterview) {
        setCareerInboxNotificationCount((previous) => Math.max(previous, 1));
        setActiveInterviewApplicationId(null);
        setDesktopGameSection("computer");
        return;
      }
      if (!stats) return;
      const { newStats, delta } = applyEffects(stats, action.effects);
      // === 埋点 action_choose ===
      const currentTurnIndex = (semester - 1) * 4 + (round - 1);
      tracker.track("action_choose", {
        action_id: action.id,
        action_label: action.label,
        stats_before: stats,
      }, {
        turnIndex: currentTurnIndex,
        semester,
        round,
        phase: "action_choice",
        statsSnapshot: stats,
      });
      // 行为记忆：记录玩家本次选择（用于事件权重）
      setActionMemory((prev) => {
        const next = recordAction(prev, action.id as ActionId);
        return recordMentorBetrayal(next, stats.mentorFavorability, newStats.mentorFavorability);
      });
      setStats(newStats);
      setChosenAction(action);
      setActionDelta(delta);
      setActionNarrative(pick(action.narratives));

      if (action.id === "internship") {
        setCurrentOfferedInternships(getInternshipListings(newStats));
        setSelectedInternshipIds([]);
        setInternshipChannel("official");
        setInternshipApplicationFeedback("");
      } else {
        setCurrentOfferedInternships([]);
        setSelectedInternshipIds([]);
      }

      if (action.id === "sidejob") {
        setFinanceState((prev) => ({
          ...prev,
          sideJobIncome: (prev.sideJobIncome || 0) + Math.floor(Math.random() * 1500) + 2000,
        }));
      }

      setPhase("action_result");
      setTimeout(() => {
        checkAndUnlockAchievements({ stats: newStats });
      }, 0);
    },
    [stats, internshipApplications, checkAndUnlockAchievements]
  );

  // 进入下一回合 / 或进入最终 offer 选择阶段
  const nextRound = useCallback(() => {
    const pendingInterview = internshipApplications.find((application) => application.status === "interview");
    if (pendingInterview) {
      setCareerInboxNotificationCount((previous) => Math.max(previous, 1));
      setActiveInterviewApplicationId(null);
      setDesktopGameSection("computer");
      return;
    }
    if (!stats) return;

    const totalRound = (semester - 1) * 4 + round;
    if (chosenAction?.id === "internship" && selectedInternshipIds.length === 0) {
      setInternshipApplicationFeedback("请至少选择 1 个岗位再提交投递。");
      return;
    }

    const completedInterviewResults = internshipApplications
      .filter((application) => application.status === "interview_pending")
      .map((application): InternshipApplication => {
        const option = INTERNSHIP_OPTIONS.find((item) => item.id === application.internshipId);
        const passed = application.interviewPassed === true;
        return {
          ...application,
          status: passed ? "offered" : "rejected",
          message: passed
            ? `面试通过。${option?.companyName ?? "招聘团队"} 向你发来了实习 Offer，等待你的决定。`
            : "感谢你参加面试。团队认可你的投入，但本次决定优先推进与岗位经验更直接的候选人。",
        };
      });
    let newCareerInboxMessageCount = completedInterviewResults.length;
    const completedResultMap = new Map(completedInterviewResults.map((application) => [application.id, application]));
    if (completedInterviewResults.length > 0) {
      setInternshipApplications((previous) => previous.map((application) => completedResultMap.get(application.id) ?? application));

    }

    if (chosenAction?.id === "internship") {
      const submitted = selectedInternshipIds.map((internshipId, index): InternshipApplication => ({
        id: `${internshipId}-${totalRound}-${Date.now()}-${index}`,
        internshipId,
        channel: internshipChannel,
        submittedRound: totalRound,
        status: "submitted",
        fitAtSubmission: (() => {
          const option = INTERNSHIP_OPTIONS.find((item) => item.id === internshipId);
          return option && getInternshipFitInfo(option, stats).label === "冲刺" ? "stretch" : "matched";
        })(),
        message: "简历已投递，等待筛选结果。",
      }));
      const resolved = resolveInternshipScreening(submitted, stats);
      newCareerInboxMessageCount += resolved.filter((application) => application.status === "interview" || application.status === "rejected").length;
      setInternshipApplications((previous) => [...previous, ...resolved]);
      setCurrentInternshipUpdates([...completedInterviewResults, ...resolved]);
      setInternshipApplicationFeedback("");
    } else if (completedInterviewResults.length > 0) {
      setCurrentInternshipUpdates(completedInterviewResults);
    }
    if (newCareerInboxMessageCount > 0) {
      setCareerInboxNotificationCount(newCareerInboxMessageCount);
    }
    setEventDelta({});
    setEventNpcDelta({});
    setSelectedEventBranch(null);
    setIsCustomEventActionOpen(false);
    setCustomEventAction("");
    setCustomEventActionFeedback("");
    customEventEvaluationAbortRef.current?.abort();
    customEventEvaluationAbortRef.current = null;
    setIsEvaluatingCustomEventAction(false);
    setActionDelta({});
    setChosenAction(null);
    setCurrentEvent(null);
    setSelectedInternshipId(null);
    setCurrentOfferedInternships([]);
    setSelectedInternshipIds([]);

    // 1. 被动增加年龄焦虑 (0-5点)
    let { newStats: statsAfterPassive } = applyEffects(stats, { ageAnxiety: [0, 5] });

    // ── 伴侣常驻羁绊加成（每回合结算，数据来自 peerData 的 PARTNER_BUFF_DEFINITIONS）──
    const partnerIncomeLines: SettlementLine[] = [];
    if (partners.length > 0) {
      const partnerStatEffects: Record<string, number> = {};
      for (const pId of partners) {
        const def = PARTNER_BUFF_DEFINITIONS[pId];
        if (!def) continue;
        const fx = def.perTurnEffects;

        // 金钱类：恋人津贴（以 moneyYuan 元为准；无则用 money 抽象分 ×500 兜底）
        const yuan =
          fx.moneyYuan ?? (typeof fx.money === "number" ? Math.round(fx.money * MONEY_SCALE) : 0);
        if (yuan > 0) {
          partnerIncomeLines.push({ label: `${def.name} · 恋人津贴`, amount: yuan, type: "in" });
        }

        // 普通属性类加成
        const attrKeys: (keyof Stats)[] = [
          "stress", "network", "commercial", "industryResearch",
          "selfDoubt", "health", "ageAnxiety", "thesisScore", "arch",
        ];
        const fxMap = fx as unknown as Record<string, unknown>;
        for (const key of attrKeys) {
          const v = fxMap[key];
          if (typeof v === "number" && v !== 0) {
            partnerStatEffects[key] = (partnerStatEffects[key] ?? 0) + v;
          }
        }

        // 白栩 · 神秘盲盒随机属性
        if (fx.randomStatBonus) {
          const pool: (keyof Stats)[] = [
            "arch", "logic", "expression", "commercial", "dataSense", "network", "thesisScore",
          ];
          const key = pool[Math.floor(Math.random() * pool.length)];
          partnerStatEffects[key] = (partnerStatEffects[key] ?? 0) + fx.randomStatBonus.amount;
        }

        // 导师好感锁定（mentorFavorabilityLock → 把导师好感锁到该值）
        if (typeof fx.mentorFavorabilityLock === "number") {
          partnerStatEffects.mentorFavorability =
            fx.mentorFavorabilityLock - (statsAfterPassive.mentorFavorability ?? 0);
        }
      }

      if (Object.keys(partnerStatEffects).length > 0) {
        statsAfterPassive = applyEffects(statsAfterPassive, partnerStatEffects).newStats;
      }
    }
    setStats(statsAfterPassive);

    if (statsAfterPassive.mentorFavorability <= 0) {
      const expelledEnding = ENDINGS.find(e => e.id === "expelled");
      if (expelledEnding) setEnding(expelledEnding);
      // === 埋点 ending_reach（提前结局：导师好感清零）===
      tracker.track("ending_reach", {
        ending_id: "expelled", ending_title: expelledEnding?.title ?? "退学",
        is_early_ending: true, early_trigger_reason: "mentor_zero",
        ending_turn_index: totalRound - 1, final_stats: statsAfterPassive,
        offer_name: null, internship_count: internshipApplications.length,
      }, { phase: "ending", statsSnapshot: statsAfterPassive });
      setPhase("ending");
      return;
    }

    if (statsAfterPassive.selfDoubt >= 100) {
      const selfDoubtEnding = ENDINGS.find(e => e.id === "self_doubt_quit");
      if (selfDoubtEnding) setEnding(selfDoubtEnding);
      // === 埋点 ending_reach（提前结局：自我怀疑爆表）===
      tracker.track("ending_reach", {
        ending_id: "self_doubt_quit", ending_title: selfDoubtEnding?.title ?? "自我怀疑",
        is_early_ending: true, early_trigger_reason: "self_doubt_max",
        ending_turn_index: totalRound - 1, final_stats: statsAfterPassive,
        offer_name: null, internship_count: internshipApplications.length,
      }, { phase: "ending", statsSnapshot: statsAfterPassive });
      setPhase("ending");
      return;
    }

    if (statsAfterPassive.ageAnxiety >= 100) {
      const ageAnxietyEnding = ENDINGS.find(e => e.id === "age_anxiety_pivot");
      if (ageAnxietyEnding) setEnding(ageAnxietyEnding);
      // === 埋点 ending_reach（提前结局：年龄焦虑爆表）===
      tracker.track("ending_reach", {
        ending_id: "age_anxiety_pivot", ending_title: ageAnxietyEnding?.title ?? "年龄焦虑",
        is_early_ending: true, early_trigger_reason: "age_anxiety_max",
        ending_turn_index: totalRound - 1, final_stats: statsAfterPassive,
        offer_name: null, internship_count: internshipApplications.length,
      }, { phase: "ending", statsSnapshot: statsAfterPassive });
      setPhase("ending");
      return;
    }

    if (statsAfterPassive.stress <= 0) {
      const stressEnding = ENDINGS.find(e => e.id === "stress_breakdown");
      if (stressEnding) setEnding(stressEnding);
      // === 埋点 ending_reach（提前结局：压力归零）===
      tracker.track("ending_reach", {
        ending_id: "stress_breakdown", ending_title: stressEnding?.title ?? "压力崩溃",
        is_early_ending: true, early_trigger_reason: "stress_zero",
        ending_turn_index: totalRound - 1, final_stats: statsAfterPassive,
        offer_name: null, internship_count: internshipApplications.length,
      }, { phase: "ending", statsSnapshot: statsAfterPassive });
      setPhase("ending");
      return;
    }

    if (totalRound >= 24) {
      // 不直接给出结局，先进入 offer 选择阶段
      setPhase("offer_choice");
      return;
    }

    let nextSem = semester;
    let nextRd = round + 1;
    if (nextRd > 4) {
      // 研三·上学期结束 → 进入 4 周精细化「金九银十 · 秋招日程模式」
      if (semester === 5 && !autumnCompleted) {
        const snapshot: AutumnStatsSnapshot = {
          arch: statsAfterPassive.arch,
          logic: statsAfterPassive.logic,
          expression: statsAfterPassive.expression,
          english: statsAfterPassive.english,
          structured: statsAfterPassive.structured,
          stress: statsAfterPassive.stress,
          network: statsAfterPassive.network,
          money: statsAfterPassive.money,
          selfDoubt: statsAfterPassive.selfDoubt,
          ageAnxiety: statsAfterPassive.ageAnxiety,
          mentorFavorability: statsAfterPassive.mentorFavorability,
          dataSense: statsAfterPassive.dataSense ?? 40,
          visualTaste: statsAfterPassive.visualTaste ?? 55,
          writingDepth: statsAfterPassive.writingDepth ?? 45,
          codeBasic: statsAfterPassive.codeBasic ?? 30,
          commercial: statsAfterPassive.commercial ?? 40,
          industryResearch: statsAfterPassive.industryResearch ?? 40,
          negotiation: statsAfterPassive.negotiation ?? 40,
          leadership: statsAfterPassive.leadership ?? 40,
          empathy: statsAfterPassive.empathy ?? 50,
          execution: statsAfterPassive.execution ?? 50,
          fastLearning: statsAfterPassive.fastLearning ?? 50,
          alignment: statsAfterPassive.alignment ?? 50,
          reputation: statsAfterPassive.reputation ?? 45,
          health: statsAfterPassive.health ?? 70,
          riskTolerance: statsAfterPassive.riskTolerance ?? 50,
          aestheticTheory: statsAfterPassive.aestheticTheory ?? 55,
          infoChannels: statsAfterPassive.infoChannels ?? 45,
          thesisScore: statsAfterPassive.thesisScore ?? 60,
        };
        const initialAutumn = createInitialAutumnState(snapshot);
        setAutumnState(initialAutumn);
        tracker.track(
          "autumn_enter",
          {
            is_sandbox: false,
            internship_count: pastInternships.length,
            referral_tokens: initialAutumn.referralTokens,
          },
          { phase: "autumn_recruit", statsSnapshot: snapshot as unknown as Record<string, unknown> }
        );
        setPhase("autumn_recruit");
        return;
      }
      nextRd = 1;
      nextSem = semester + 1;
      // 学期切换：清空本学期行为计数
      setActionMemory((prev) => resetSemesterActions(prev));
    }
    setSemester(nextSem);
    setRound(nextRd);
    setDesktopGameSection("map");

    // ── 经济系统月度结算 ──
    const currentFinance = { ...financeState };
    // 检查学期初奖学金
    if (nextRd === 1 && nextSem > semester) {
      const sch = scholarshipByArch(statsAfterPassive.arch);
      if (sch > 0) {
        currentFinance.scholarshipPending = sch;
      }
    }
    const settlement = settleMonth(currentFinance, statsAfterPassive.money, totalRound, partnerIncomeLines);
    statsAfterPassive.money = settlement.newMoney;
    setStats(statsAfterPassive);
    setFinanceState({
      ...currentFinance,
      balance: settlement.newBalance,
      sideJobIncome: 0,
      scholarshipPending: 0,
    });
    setMonthlySettlement(settlement);

    // ── 结算上一回合净属性变化（对比回合起点快照），供状态页 ▲/▼ 展示 ──
    if (roundStartStatsRef.current) {
      const startSnapshot = roundStartStatsRef.current;
      const delta: Partial<Stats> = {};
      const deltaKeys = new Set([...Object.keys(startSnapshot), ...Object.keys(statsAfterPassive)]);
      deltaKeys.forEach((k) => {
        const before = (startSnapshot as any)[k];
        const after = (statsAfterPassive as any)[k];
        if (typeof before === "number" && typeof after === "number" && before !== after) {
          (delta as any)[k] = Math.round((after - before) * 10) / 10;
        }
      });
      setLastRoundDelta(delta);
    }
    roundStartStatsRef.current = { ...statsAfterPassive };

    // ── 开题线提醒：进入研二下学期（semester 4）首回合时，检测论文分是否 < 30 ──
    if (nextSem === 4 && nextRd === 1) {
      const ts = statsAfterPassive.thesisScore ?? 0;
      if (ts < 30) {
        setThesisProposalWarning(
          `⚠ 开题预警：当前毕业论文分仅 ${ts}/100，低于开题线（30）。开题答辩存在被卡风险，建议尽快撰写论文或联系导师辅导。`
        );
      }
    }

    // ── 社交系统：检查是否有新 NPC 解锁 + 对话树触发 ──
    const nextTotalRound = (nextSem - 1) * 4 + nextRd;
    setSocialState((prevSocial) => {
      // 0. 先把 AVG 侧权威好感度回灌 bonds（微信引擎的里程碑/触发检查读 bonds）
      const favorSync: Record<string, number> = {
        professor: stats?.mentorFavorability ?? 30,
        mentor: stats?.mentorFavorability ?? 30,
        peer: peerFavorability,
        zhang_yifan: peerFavorability,
        lu_yuchen: luYuchenFavorability,
        bai_xu: baiXuFavorability,
        jiang_huai: jiangHuaiFavorability,
        lab_senior: shenQinghuaiFavorability,
        shen_qinghuai: shenQinghuaiFavorability,
      };
      let next: SocialState = {
        ...prevSocial,
        bonds: Object.fromEntries(
          Object.entries(prevSocial.bonds).map(([id, bond]) => [
            id,
            favorSync[id] !== undefined ? { ...bond, favorability: favorSync[id] } : bond,
          ]),
        ),
      };

      // 1. 重置本回合聊天计数
      next = resetChatsThisRound(next, nextTotalRound);

      // 2. 检查新解锁的 NPC
      const newlyUnlocked = checkAllUnlocks(
        { semester: nextSem, round: nextRd, totalRound: nextTotalRound },
        next,
      );
      newlyUnlocked.forEach((npcId) => {
        next = greetNpc(next, npcId, nextTotalRound);
      });

      // 3. 检查对话树触发（好感里程碑 + 按回合 + unlock 触发器）
      const triggered = checkTreeTriggers(next, {
        semester: nextSem,
        round: nextRd,
        totalRound: nextTotalRound,
      });
      next = triggered.state;

      return next;
    });

    // === 埋点 round_complete（提前结局已由 return 分支处理，这里记录正常推进的回合）===
    tracker.setContext({ turnIndex: nextRd - 1 + (nextSem - 1) * 4, semester: nextSem, round: nextRd });
    tracker.track("round_complete", {
      completed_turn_index: totalRound - 1, // 已完成的回合（0-based）
      stats_snapshot: statsAfterPassive,
    }, {
      turnIndex: totalRound - 1,
      semester,
      round,
      phase: "action_result",
      statsSnapshot: statsAfterPassive,
    });

    // 10% 概率弹出校招/特招事件 (不在第一学期)
    if (nextSem >= 2 && Math.random() < 0.15) {
      const availableCampusEvents = CAMPUS_EVENTS.filter(
        ce => !seenCampusIds.has(ce.id) && (!ce.condition || ce.condition(statsAfterPassive))
      );
      if (availableCampusEvents.length > 0) {
        setActiveCampusEvent(pick(availableCampusEvents));
      }
    }

    maybeShowEvent(statsAfterPassive, nextSem, seenEventIds);
  }, [stats, semester, round, seenEventIds, seenCampusIds, maybeShowEvent, chosenAction, selectedInternshipIds, internshipChannel, internshipApplications, financeState, partners, peerFavorability, luYuchenFavorability, baiXuFavorability, jiangHuaiFavorability, shenQinghuaiFavorability]);

  const selectInternshipApplication = useCallback((applicationId: string) => {
    setActiveInterviewApplicationId(applicationId || null);
    if (!applicationId || !stats) return;

    const selected = internshipApplications.find((application) => application.id === applicationId);
    if (!selected) return;

    if (!selected.screeningMindsetSettled) {
      const batch = internshipApplications.filter((application) => application.submittedRound === selected.submittedRound);
      const screeningRejections = batch.filter((application) => application.status === "rejected" && !application.interviewStage);
      const interviewCount = batch.filter((application) => Boolean(application.interviewStage)).length;
      const hasScreeningOutcome = screeningRejections.length > 0 || interviewCount > 0;

      if (hasScreeningOutcome) {
        const rejectionCount = screeningRejections.length;
        const baseImpact = rejectionCount === 1
          ? { selfDoubt: 2, stress: -1, ageAnxiety: 0 }
          : rejectionCount === 2
            ? { selfDoubt: 5, stress: -2, ageAnxiety: 0 }
            : rejectionCount >= 3
              ? { selfDoubt: 9, stress: -4, ageAnxiety: 1 }
              : { selfDoubt: 0, stress: 0, ageAnxiety: 0 };
        const weightedRejections = screeningRejections.reduce((total, application) => {
          if (application.fitAtSubmission === "stretch") return total + 0.5;
          if (application.fitAtSubmission === "matched") return total + 1;
          const option = INTERNSHIP_OPTIONS.find((item) => item.id === application.internshipId);
          return total + (option && getInternshipFitInfo(option, stats).label === "冲刺" ? 0.5 : 1);
        }, 0);
        const rejectionFactor = rejectionCount > 0 ? weightedRejections / rejectionCount : 0;
        const resilienceReduction = stats.stress >= 85 ? 2 : stats.stress >= 70 ? 1 : 0;
        const selfDoubtImpact = Math.max(0, Math.round(baseImpact.selfDoubt * rejectionFactor) - resilienceReduction) - interviewCount;
        const stressImpact = rejectionCount > 0 ? -Math.max(1, Math.round(Math.abs(baseImpact.stress) * rejectionFactor)) : 0;
        const ageAnxietyImpact = Math.round(baseImpact.ageAnxiety * rejectionFactor);
        const effects: Record<string, number> = {};
        if (selfDoubtImpact !== 0) effects.selfDoubt = selfDoubtImpact;
        if (stressImpact !== 0) effects.stress = stressImpact;
        if (ageAnxietyImpact !== 0) effects.ageAnxiety = ageAnxietyImpact;
        if (Object.keys(effects).length > 0) {
          setStats((previous) => previous ? applyEffects(previous, effects).newStats : previous);
        }

        const outcomeParts = [
          rejectionCount > 0 ? `${rejectionCount} 份申请未通过` : "",
          interviewCount > 0 ? `${interviewCount} 份申请进入面试` : "",
        ].filter(Boolean);
        const impactParts = [
          selfDoubtImpact !== 0 ? `自我怀疑 ${selfDoubtImpact > 0 ? "+" : ""}${selfDoubtImpact}` : "",
          stressImpact !== 0 ? `抗压值 ${stressImpact}` : "",
          ageAnxietyImpact !== 0 ? `年龄焦虑 +${ageAnxietyImpact}` : "",
        ].filter(Boolean);
        const feedback = `本轮求职反馈：${outcomeParts.join("，")}。${impactParts.length > 0 ? impactParts.join("，") : "心态保持稳定"}。`;
        const settleBatch = (items: InternshipApplication[]) => items.map((application) => application.submittedRound === selected.submittedRound
          ? { ...application, screeningMindsetSettled: true, mindsetFeedback: feedback }
          : application);
        setInternshipApplications((previous) => settleBatch(previous));
        setCurrentInternshipUpdates((previous) => settleBatch(previous));
      }
    }

    if (selected.status === "offered" && !selected.interviewResultMindsetSettled) {
      const offerEffects = { selfDoubt: -4, ageAnxiety: -2 };
      setStats((previous) => previous ? applyEffects(previous, offerEffects).newStats : previous);
      const feedback = "收到 Offer：自我怀疑 -4，年龄焦虑 -2。";
      const settleOffer = (items: InternshipApplication[]) => items.map((application) => application.id === applicationId
        ? { ...application, interviewResultMindsetSettled: true, mindsetFeedback: feedback }
        : application);
      setInternshipApplications((previous) => settleOffer(previous));
      setCurrentInternshipUpdates((previous) => settleOffer(previous));
    }
  }, [internshipApplications, stats]);

  const attendInternshipInterview = useCallback((applicationId: string) => {
    const update = (item: InternshipApplication): InternshipApplication => item.id === applicationId
      && item.status === "interview"
      && item.interviewStage === "invited"
      ? {
          ...item,
          interviewStage: "preparing",
          message: "你已确认参加视频面试。请选择一项面试前准备策略。",
        }
      : item;
    setInternshipApplications((previous) => previous.map(update));
    setCurrentInternshipUpdates((previous) => previous.map(update));
  }, []);

  const declineInternshipInterview = useCallback((applicationId: string) => {
    const update = (item: InternshipApplication): InternshipApplication => item.id === applicationId
      && item.status === "interview"
      && (item.interviewStage === "invited" || item.interviewStage === "preparing")
      ? {
          ...item,
          status: "declined",
          message: "你拒绝了这次面试邀请，这条招聘流程已经结束。",
        }
      : item;
    setInternshipApplications((previous) => previous.map(update));
    setCurrentInternshipUpdates((previous) => previous.map(update));
  }, []);

  const chooseInterviewPreparation = useCallback((applicationId: string, preparation: ComputerInterviewPreparation) => {
    const update = (item: InternshipApplication): InternshipApplication => item.id === applicationId && item.status === "interview"
      ? {
          ...item,
          interviewStage: "in_progress",
          interviewPreparation: preparation,
          interviewQuestionIndex: item.interviewQuestionIndex ?? 0,
          interviewAnswers: item.interviewAnswers ?? [],
          interviewScore: item.interviewScore ?? 0,
          message: "你已进入视频面试。完成三道问题后，招聘团队会在下一回合反馈结果。",
        }
      : item;
    setInternshipApplications((previous) => previous.map(update));
    setCurrentInternshipUpdates((previous) => previous.map(update));
  }, []);

  const answerInternshipInterview = useCallback((applicationId: string, answer: ComputerInterviewAnswer) => {
    if (!stats) return;
    const application = internshipApplications.find((item) => item.id === applicationId);
    const option = application ? INTERNSHIP_OPTIONS.find((item) => item.id === application.internshipId) : null;
    if (!application || !option || application.status !== "interview" || application.interviewStage !== "in_progress") return;

    const questions = getInternshipInterviewQuestions(option);
    const questionIndex = application.interviewQuestionIndex ?? 0;
    const preferredAnswers: ComputerInterviewAnswer[] = ["structured", "evidence", "structured"];
    const abilityScore = answer === "structured"
      ? (stats.logic + stats.structured) / 25
      : answer === "honest"
        ? (stats.expression + stats.stress) / 27
        : (stats.logic + stats.expression) / 25 + pastInternships.length;
    const answerFitBonus = preferredAnswers[questionIndex] === answer ? 3 : 0;
    const preparationBonus = application.interviewPreparation === "company" && questionIndex === 2
      ? 3
      : application.interviewPreparation === "story" && questionIndex === 1
        ? 3
        : application.interviewPreparation === "rest"
          ? 1
          : 0;
    const nextScore = (application.interviewScore ?? 0) + abilityScore + answerFitBonus + preparationBonus;
    const nextAnswers = [...(application.interviewAnswers ?? []), answer];
    const isComplete = questionIndex >= questions.length - 1;
    const currentTotalRound = (semester - 1) * 4 + round;

    let updated: InternshipApplication;
    if (isComplete) {
      const requirementGaps = getInternshipRequirementGaps(option, stats);
      const fitMargin = requirementGaps.reduce((total, gap) => total + gap.value, 0) / requirementGaps.length;
      const passChance = Math.max(16, Math.min(90, 24 + fitMargin * 1.15 + nextScore * 2.35));
      updated = {
        ...application,
        status: "interview_pending",
        interviewStage: "waiting_result",
        interviewQuestionIndex: questionIndex,
        interviewAnswers: nextAnswers,
        interviewScore: nextScore,
        interviewPassed: Math.random() * 100 < passChance,
        interviewCompletedRound: currentTotalRound,
        message: "面试已经结束。招聘团队正在整理评价，结果会在下一回合通过电脑邮箱送达。",
      };
      const { newStats } = applyEffects(stats, { expression: 1, structured: 1 });
      setStats(newStats);
    } else {
      updated = {
        ...application,
        interviewQuestionIndex: questionIndex + 1,
        interviewAnswers: nextAnswers,
        interviewScore: nextScore,
        message: `视频面试进行中：已完成 ${questionIndex + 1} / ${questions.length} 道问题。`,
      };
    }

    setInternshipApplications((previous) => previous.map((item) => item.id === applicationId ? updated : item));
    setCurrentInternshipUpdates((previous) => previous.map((item) => item.id === applicationId ? updated : item));
  }, [internshipApplications, pastInternships.length, round, semester, stats]);
  const acceptInternshipOffer = useCallback((applicationId: string) => {
    const application = internshipApplications.find((item) => item.id === applicationId);
    const option = application ? INTERNSHIP_OPTIONS.find((item) => item.id === application.internshipId) : null;
    if (!application || !option || application.status !== "offered") return;

    // 只与「同一轮投递」的其他流程竞争：不同学期/轮次接受的实习应全部留痕在简历
    const sameRound = internshipApplications.filter(
      (item) => item.id !== applicationId && item.submittedRound === application.submittedRound
    );
    const previouslyAccepted = sameRound.filter((item) => item.status === "accepted");
    const previouslyAcceptedInternshipIds = new Set(previouslyAccepted.map((item) => item.internshipId));
    const competingIds = new Set(
      sameRound
        .filter((item) => (
          item.status === "accepted"
          || item.status === "offered"
          || item.status === "interview"
          || item.status === "interview_pending"
        ))
        .map((item) => item.id)
    );
    const updateBatch = (items: InternshipApplication[]) => items.map((item): InternshipApplication => {
      if (item.id === applicationId) {
        return {
          ...item,
          status: "accepted",
          message: previouslyAccepted.length > 0
            ? `你改为接受 ${option.companyName} 的实习 Offer，原先接受的实习已撤销。这段经历已经加入简历。`
            : `你接受了 ${option.companyName} 的实习 Offer。这段经历已经加入简历。`,
        };
      }
      if (competingIds.has(item.id)) {
        return {
          ...item,
          status: "declined",
          message: item.status === "accepted"
            ? `你后来改为接受 ${option.companyName} 的 Offer，因此撤销了此前的接受决定。`
            : `你已经接受了 ${option.companyName} 的 Offer，因此放弃了这条仍在进行的流程。`,
        };
      }
      return item;
    });

    setInternshipApplications((previous) => updateBatch(previous));
    setCurrentInternshipUpdates((previous) => updateBatch(previous));
    setPastInternships((previous) => {
      const withoutPreviousAcceptance = previous.filter((item) => !previouslyAcceptedInternshipIds.has(item.id));
      return withoutPreviousAcceptance.some((item) => item.id === option.id)
        ? withoutPreviousAcceptance
        : [...withoutPreviousAcceptance, option];
    });

    // 更新实习月薪与常驻城市
    const city = inferCompanyCity(option.companyId, option.companyName);
    const matchDaily = option.stipend ? option.stipend.match(/¥?(\d+)/) : null;
    const dailyPay = matchDaily ? parseInt(matchDaily[1], 10) : 200;
    const monthlyPay = dailyPay * 22;
    setFinanceState((prev) => {
      const updatedCity = applyCityToFinance(prev, city);
      return {
        ...updatedCity,
        monthlyIncome: monthlyPay,
        internshipCompanyName: option.companyName,
      };
    });
  }, [internshipApplications]);
  const declineInternshipOffer = useCallback((applicationId: string) => {
    const application = internshipApplications.find((item) => item.id === applicationId);
    if (!application || application.status !== "offered") return;
    const updated: InternshipApplication = {
      ...application,
      status: "declined",
      message: "你拒绝了这份 Offer，决定继续等待更合适的机会。",
    };
    setInternshipApplications((previous) => previous.map((item) => item.id === applicationId ? updated : item));
    setCurrentInternshipUpdates((previous) => previous.map((item) => item.id === applicationId ? updated : item));
  }, [internshipApplications]);
  // 处理校招/特招弹窗交互
  const handleCampusEvent = useCallback((participate: boolean) => {
    if (!activeCampusEvent || !stats) return;

    if (!participate) {
      setActiveCampusEvent(null);
      setSeenCampusIds(prev => new Set(prev).add(activeCampusEvent.id));
      return;
    }

    // 参与挑战
    const isSuccess = activeCampusEvent.successCondition(stats);
    if (isSuccess) {
      setOfferBuffs(prev => {
        const newBuffs = { ...prev };
        for (const [company, val] of Object.entries(activeCampusEvent.successBuff)) {
          newBuffs[company] = (newBuffs[company] || 0) + val;
        }
        return newBuffs;
      });
    }

    setCampusEventResult({
      success: isSuccess,
      narrative: isSuccess ? activeCampusEvent.successNarrative : activeCampusEvent.failNarrative,
    });
  }, [activeCampusEvent, stats]);

  const dismissCampusResult = useCallback(() => {
    if (activeCampusEvent) {
      setSeenCampusIds(prev => new Set(prev).add(activeCampusEvent.id));
    }
    setActiveCampusEvent(null);
    setCampusEventResult(null);
  }, [activeCampusEvent]);

  // 重新开始
  const resetGame = useCallback(() => {
    // === 埋点 game_reset ===
    tracker.track("game_reset", {
      reset_phase: "ending",
      final_ending_id: ending?.id ?? null,
    });
    safeStorage.removeItem(STORAGE_KEY);
    clearAllAchievements();
    setPhase("intro");
    setCharacter(null);
    setStats(null);
    setInitialStats(null);
    setEnding(null);
    setSelectedOfferId(null);
    setSelectedInternshipId(null);
    setEventDelta({});
    setEventNpcDelta({});
    setSelectedEventBranch(null);
    setIsCustomEventActionOpen(false);
    setCustomEventAction("");
    setCustomEventActionFeedback("");
    customEventEvaluationAbortRef.current?.abort();
    customEventEvaluationAbortRef.current = null;
    setIsEvaluatingCustomEventAction(false);
    setActionDelta({});
    setChosenAction(null);
    setCurrentEvent(null);
    setSeenEventIds(new Set());
    setSeenCampusIds(new Set());
    setActionMemory(createActionMemory());
    setPastInternships([]);
    setCurrentOfferedInternships([]);
    setSelectedInternshipIds([]);
    setInternshipChannel("official");
    setInternshipApplications([]);
    setCurrentInternshipUpdates([]);
    setInternshipApplicationFeedback("");
    setActiveInterviewApplicationId(null);
    setCareerInboxNotificationCount(0);
    setOfferBuffs({});
    setReceivedOffers(null);
    setAutumnState(null);
    setAutumnCompleted(false);
    setAutumnPassedIds(null);
    setAutumnPoolReveals([]);
    setAutumnRevealDone(false);
    setIsAutumnSandbox(false);
    setActiveCampusEvent(null);
    setCampusEventResult(null);
    setGlobalEndingStats(null);
    setPlayerRanking(null);
    setRankingPending(false);
    setGlobalDistribution(null);
    setIsDistributionOpen(false);
    setDistributionLoading(false);
    setDistributionError("");
    setExpandedOfferLevels(new Set(["大厂"]));
    setIsLeaderboardOpen(false);
    setLeaderboardBoard("overall");
    setLeaderboardRows([]);
    setLeaderboardTotal(0);
    setLeaderboardLoading(false);
    setLeaderboardError("");
    setHasSubmittedResult(false);
    setTutorialStep(0);
    setPlayerNameInput("");
    setPlayerNameError("");
    setShareFeedback("");
    setIsExportingEnding(false);
    setCurrentRunUnlockedAchievements([]);
    setAchievementToastQueue([]);
    setAchievementAlert(false);
    setChosenEventBranchesRecord({});
    setExecutedNpcOptionIds([]);
    setUsedFreeActionFlag(false);
    setShowTutorial(false);
    setIsResumeOpen(false);
    setActionNarrative("");
    setIsSettingsOpen(false);
    setLocalSaveUpdatedAt(null);
    setLocalSaveFeedback("");
    setDesktopGameSection("map");
    // ── 恋爱羁绊线：清空伴侣/表白记录（含全局 localStorage，防止跨局残留"开局即恋爱"）──
    setPartners([]);
    setConfessedNpcIds([]);
    safeStorage.removeItem("arch_sim_partners");
    safeStorage.removeItem("arch_sim_confessed_npcs");
    // 各角色好感度回到初始值，解锁/初遇状态重置，保证 80 好感表白流程在新局重新生效
    setPeerFavorability(70);
    setLuYuchenFavorability(50);
    setBaiXuFavorability(50);
    setJiangHuaiFavorability(60);
    setShenQinghuaiFavorability(60);
    setIsLuYuchenUnlocked(false);
    setIsLuYuchenFirstMeet(false);
    setIsBaiXuUnlocked(false);
    setIsBaiXuFirstMeet(false);
    setIsJiangHuaiUnlocked(false);
    setIsJiangHuaiFirstMeet(false);
    setIsShenQinghuaiUnlocked(false);
    setIsShenQinghuaiFirstMeet(false);
    setIsMentorUnlocked(false);
    setIsMentorFirstMeet(false);
    setIsMentorOfficeOpen(false);
    // 微信社交状态清空
    setSocialState(createEmptySocialState());
    setActiveSocialNpcId("professor");
    tracker.startNewGame();
  }, [ending]);

  // ── 渲染：进度显示
  const totalRound = (semester - 1) * 4 + round;
  const progressPct = Math.round((totalRound / 24) * 100);
  const computerInterviews: ComputerInterviewItem[] = [...internshipApplications]
    .reverse()
    .map((application) => {
      const option = INTERNSHIP_OPTIONS.find((item) => item.id === application.internshipId)!;
      const channel = INTERNSHIP_CHANNELS.find((item) => item.id === application.channel);
      return {
        id: application.id,
        company: option?.companyName ?? "招聘团队",
        role: option?.title ?? "实习岗位",
        channelLabel: channel?.label ?? "在线申请",
        stipend: option?.stipend ?? "面议",
        message: application.message,
        status: application.status,
        stage: application.interviewStage ?? "invited",
        preparation: application.interviewPreparation,
        questionIndex: application.interviewQuestionIndex ?? 0,
        answers: application.interviewAnswers ?? [],
        questions: option ? getInternshipInterviewQuestions(option) : [],
        mindsetFeedback: application.mindsetFeedback,
      };
    });
  const computerPendingCount = internshipApplications.filter((application) => application.status === "interview" || application.status === "offered").length;

  // ── 渲染：公司达标情况（结局页用）
  const qualifiedCompanies = stats ? checkQualifiedCompanies(stats, offerBuffs, pastInternships) : [];

  // ================================================================
  // RENDER
  // ================================================================

  // 确保从最新的 EVENTS 数组中获取当前事件对象（包含 type 属性）
  // 解决 React 状态中可能存储了旧版事件对象导致 type 丢失的问题
  const displayEventSource = currentEvent ? EVENTS.find(e => e.id === currentEvent.id) || currentEvent : null;
  const displayEvent = displayEventSource
    ? {
        ...displayEventSource,
        title: personalizeMentorText(displayEventSource.title, mentor),
        description: personalizeMentorText(displayEventSource.description, mentor),
      }
    : null;
  const displayEventBranches = displayEvent ? EVENT_BRANCHES[displayEvent.id] ?? [] : [];

  // 样式变量（偏建筑学术风·玻璃质感）
  const bg =
    "radial-gradient(circle at top left, rgba(201,168,76,0.16), transparent 55%), radial-gradient(circle at bottom right, rgba(63,131,248,0.12), transparent 55%), repeating-linear-gradient(0deg, transparent 0, transparent 63px, rgba(201,168,76,0.035) 64px), repeating-linear-gradient(90deg, transparent 0, transparent 63px, rgba(201,168,76,0.035) 64px), #050814";
  const card = "rgba(7, 12, 28, 0.9)";
  const border = "rgba(201,168,76,0.24)";
  const textPrimary = "#f1f3fb";
  const textSecondary = "rgba(198,207,234,0.68)";
  const accent = "#c9a84c";

  const pageStyle: CSSProperties = {
    minHeight: "100vh",
    background: bg,
    backgroundAttachment: "fixed",
    color: textPrimary,
    fontFamily: "'Noto Sans SC', sans-serif",
    fontSize: "17px",
  };

  // ── 介绍页
  if (phase === "intro") {
    return (
      <div
        style={{
          ...pageStyle,
          backgroundImage: `linear-gradient(90deg, rgba(5,8,20,0.98) 0%, rgba(5,8,20,0.9) 34%, rgba(5,8,20,0.42) 65%, rgba(5,8,20,0.16) 100%), url("./assets/visuals/hero/architecture-career-hero.webp")`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          paddingTop: "calc(1.5rem + var(--taptap-top-inset, 0px))",
        }}
        className="relative flex min-h-screen flex-col items-center justify-center overflow-x-hidden overflow-y-auto px-5 py-6 sm:px-6 lg:py-8"
      >
        <div className="taptap-capsule-spacer" aria-hidden="true" />
        <LocalSaveSettings
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          slots={localSaveSlots}
          feedback={localSaveFeedback}
          canSave={false}
          onSave={saveLocalGame}
          onLoad={loadLocalGame}
          onDelete={deleteLocalSave}
          onRestart={resetGame}
        />
        <div className="relative z-10 max-w-lg w-full text-center lg:text-left lg:mr-[42vw]">
          <p className="mb-4 text-[12px] uppercase tracking-[0.3em]" style={{ color: accent }}>
            ARCH·HISTORIA · 互动叙事
          </p>
          <h1
            className="mb-3 text-4xl sm:text-5xl lg:text-[52px]"
            style={{ color: textPrimary, fontFamily: "'Playfair Display', 'Noto Serif SC', serif", letterSpacing: "0.05em" }}
          >
            我是一个"建"人
          </h1>
          <p className="mb-6 text-[15px] leading-relaxed" style={{ color: textSecondary }}>
            你是一名建筑学硕士研究生。<br />
            行业下行，你决定转行互联网或外企。<br />
            三年，六学期，二十四个回合。<br />
            你的选择决定你的结局。
          </p>
          <div className="mb-6 flex flex-col gap-2 text-left">
            {[
              ["纯文字交互", "数值驱动叙事，类养成 + 随机事件"],
              ["11项属性值", "建筑专业力、逻辑力、导师好感度……"],
              ["52条随机事件", "导师压力、HR已读不回、海归竞争……"],
              ["40+真实实习+12种结局", "从大厂PM到被退学，由你的选择决定"],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="flex items-start gap-3 rounded-xl px-4 py-2.5 backdrop-blur-md transition-transform duration-300 hover:translate-x-1"
                style={{ background: card, border: `1px solid ${border}` }}
              >
                <Zap size={13} style={{ color: accent, marginTop: 2, flexShrink: 0 }} />
                <div>
                  <p className="text-[14px]" style={{ color: textPrimary }}>{title}</p>
                  <p className="text-[13px] mt-0.5" style={{ color: textSecondary }}>{desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mb-4 text-left">
            <label htmlFor="player-name" className="mb-2 block text-[12px] tracking-[0.16em]" style={{ color: accent }}>
              你的姓名 / PLAYER NAME
            </label>
            <input
              id="player-name"
              type="text"
              value={playerNameInput}
              maxLength={16}
              autoComplete="name"
              placeholder="输入姓名，开始这段故事"
              onChange={(event) => {
                setPlayerNameInput(event.target.value);
                if (playerNameError) setPlayerNameError("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") startGame();
              }}
              aria-invalid={Boolean(playerNameError)}
              aria-describedby={playerNameError ? "player-name-error" : undefined}
              className="w-full rounded-xl px-4 py-3 text-[15px] outline-none transition-all placeholder:text-slate-500 focus:ring-2 focus:ring-[#c9a84c]/45"
              style={{ background: "rgba(5,8,20,0.76)", color: textPrimary, border: playerNameError ? "1px solid rgba(239,83,80,0.7)" : "1px solid rgba(201,168,76,0.3)" }}
            />
            {playerNameError && (
              <p id="player-name-error" className="mt-2 text-[12px] text-red-400">{playerNameError}</p>
            )}
          </div>

          <button
            onClick={startGame}
            className="w-full rounded-xl py-3.5 text-[16px] transition-all duration-200 hover:opacity-90 active:scale-95"
            style={{ background: accent, color: "#070d1c" }}
          >
            以 {playerNameInput.trim() || "我的名字"} 开始游戏 →
          </button>
          <button type="button" onClick={() => { setLocalSaveFeedback(""); setLocalSaveSlots(readLocalSaveSlotSummaries()); setIsSettingsOpen(true); }} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.025] py-2.5 text-[12px] text-slate-400 transition hover:border-[#c9a84c]/25 hover:text-[#dec678]">
            <FolderOpen size={14} />查看三个存档格
          </button>
          <button
            type="button"
            onClick={() => {
              const demoStats: Stats = {
                arch: 68, logic: 74, expression: 70, english: 72, structured: 73,
                stress: 65, network: 58, money: 45, selfDoubt: 24, ageAnxiety: 28,
                mentorFavorability: 58, dataSense: 56, visualTaste: 66, writingDepth: 54,
                codeBasic: 42, commercial: 52, industryResearch: 50, negotiation: 48,
                leadership: 48, empathy: 58, execution: 62, fastLearning: 60,
                alignment: 55, reputation: 52, health: 74, riskTolerance: 55,
                aestheticTheory: 60, infoChannels: 55, thesisScore: 66,
              };
              const snap: AutumnStatsSnapshot = {
                ...(demoStats as unknown as AutumnStatsSnapshot),
                thesisScore: demoStats.thesisScore ?? 66,
              };
              setCharacter({
                name: playerNameInput.trim() || "秋招体验生",
                undergradTier: 4,
                undergradSchool: "东南大学",
                masterTier: 4,
                masterSchool: "东南大学",
                isOverseas: false,
              });
              setIsAutumnSandbox(true);
              setSelectedOfferId(null);
              setEnding(null);
              setStats(demoStats);
              setInitialStats(demoStats);
              setSemester(5);
              setRound(4);
              setAutumnCompleted(false);
              setAutumnPassedIds(null);
              setAutumnPoolReveals([]);
              setAutumnRevealDone(false);
              setReceivedOffers(null);
              const initialAutumn = createInitialAutumnState(snap);
              tracker.startGame();
              tracker.track(
                "autumn_enter",
                {
                  is_sandbox: true,
                  internship_count: 0,
                  referral_tokens: initialAutumn.referralTokens,
                },
                { phase: "autumn_recruit", statsSnapshot: snap as unknown as Record<string, unknown> }
              );
              setAutumnState(initialAutumn);
              setPhase("autumn_recruit");
            }}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-[#c9a84c]/30 bg-[#c9a84c]/10 py-2.5 text-[12px] font-medium text-[#e8cf86] transition hover:border-[#c9a84c]/60 hover:bg-[#c9a84c]/18"
          >
            <BriefcaseBusiness size={14} />直接体验 · 研三秋招日程（4周沙盒）
          </button>
          <ResourcePreloadStatus />
          <div className="mt-3 flex flex-col items-center gap-1 text-[11px]" style={{ color: "rgba(180,200,240,0.3)" }}>
             <p>手机与电脑端均可体验；存储可用时，游戏进度会自动保存在本机。</p>
             <p>本游戏纯属虚构，如有雷同，那可真是太巧了。</p>
          </div>
        </div>
      </div>
    );
  }

  // ── 角色生成页
  if (phase === "chargen" && character && stats) {
    return (
      <div
        style={{
          ...pageStyle,
          backgroundImage: 'linear-gradient(90deg, rgba(5,8,20,0.98) 0%, rgba(5,8,20,0.92) 38%, rgba(5,8,20,0.46) 66%, rgba(5,8,20,0.16) 100%), url("./assets/visuals/hero/architecture-career-hero.webp")',
          backgroundSize: "cover",
          backgroundPosition: "center",
          paddingTop: "calc(1.5rem + var(--taptap-top-inset, 0px))",
        }}
        className="relative flex min-h-screen flex-col items-center justify-center overflow-y-auto px-4 py-6 sm:px-6 lg:py-8"
      >
        <div className="relative z-10 w-full max-w-xl lg:mr-[42vw]">
          <p className="mb-3 text-[12px] uppercase tracking-[0.3em]" style={{ color: accent }}>
            角色档案已生成
          </p>
          <h2 className="mb-1 text-3xl sm:text-4xl" style={{ fontFamily: "'Playfair Display', 'Noto Serif SC', serif" }}>
            你的起点
          </h2>
          <p className="mb-5 text-[14px]" style={{ color: textSecondary }}>
            {character.name}，这是属于你的第一份人生底稿。
          </p>

          <div className="mb-4 rounded-2xl p-5 backdrop-blur-md" style={{ background: card, border: "1px solid " + border }}>
            <p className="mb-3 text-[11px] uppercase tracking-widest" style={{ color: textSecondary }}>教育背景</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/5 bg-white/[0.018] p-3">
                <p className="mb-1.5 text-[12px]" style={{ color: textSecondary }}>本科院校</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px]" style={{ color: textPrimary }}>{character.undergradSchool}</span>
                  <span className="rounded px-1.5 py-0.5 text-[10px]" style={{ background: TIER_COLORS[character.undergradTier] + "20", color: TIER_COLORS[character.undergradTier] }}>
                    {TIER_LABELS[character.undergradTier]}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-white/5 bg-white/[0.018] p-3">
                <p className="mb-1.5 text-[12px]" style={{ color: textSecondary }}>硕士院校</p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[15px]" style={{ color: textPrimary }}>{character.masterSchool}</span>
                  {character.isOverseas ? (
                    <span className="rounded px-1.5 py-0.5 text-[10px]" style={{ background: "#4a9eff20", color: "#4a9eff" }}>海外留学</span>
                  ) : (
                    <span className="rounded px-1.5 py-0.5 text-[10px]" style={{ background: TIER_COLORS[character.masterTier] + "20", color: TIER_COLORS[character.masterTier] }}>
                      {TIER_LABELS[character.masterTier]}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mb-4 rounded-2xl p-5 backdrop-blur-md" style={{ background: card, border: "1px solid " + border }}>
            <p className="mb-3 text-[11px] uppercase tracking-widest" style={{ color: textSecondary }}>初始属性</p>
            <div className="grid grid-cols-2 gap-x-6">
              <div>
                {(["arch", "logic", "expression", "english", "structured"] as StatKey[]).map((k) => (
                  <StatBar key={k} statKey={k} value={stats[k]} />
                ))}
              </div>
              <div>
                {(["stress", "network", "money", "selfDoubt", "ageAnxiety"] as StatKey[]).map((k) => (
                  <StatBar key={k} statKey={k} value={stats[k]} />
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <button
              onClick={confirmCharacter}
              disabled={rerollPending}
              className="rounded-xl py-3.5 text-[15px] transition-all hover:opacity-90"
              style={{ background: accent, color: "#070d1c" }}
            >
              就是这个背景，继续 →
            </button>
            <button
              onClick={() => { void rerollBackground(); }}
              disabled={rerollPending || (IS_TAPTAP_BUILD && (!HAS_TAPTAP_AD_UNIT_ID || adWaitSeconds > 0))}
              className="flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-[13px] transition-all hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: "rgba(5,8,20,0.68)", color: textSecondary, border: "1px solid " + border }}
            >
              <RefreshCw size={12} /> {IS_TAPTAP_BUILD ? !HAS_TAPTAP_AD_UNIT_ID ? "激励视频广告位未配置" : rerollPending ? "正在播放广告…" : adWaitSeconds > 0 ? `${adWaitSeconds} 秒后可看广告重生成` : "看完整广告 · 重新生成" : "重新生成"}
            </button>
          </div>
          {IS_TAPTAP_BUILD && (
            <p role="status" className="mt-2 text-[12px]" style={{ color: textSecondary }}>
              {rerollFeedback || (!HAS_TAPTAP_AD_UNIT_ID ? "当前背景可直接继续游戏；配置激励视频广告位后才能重生成。" : "每次重新生成需完整观看 1 条视频；也可直接用当前背景继续。")}
            </p>
          )}
          <AIAssistant gameContext={{ character, stats, mentor, semester, phase, ending }} />
        </div>
      </div>
    );
  }

  // ── 导师选择页
  if (phase === "mentor_choice" && character && stats) {
    return (
      <div
        style={{
          ...pageStyle,
          backgroundImage: 'linear-gradient(90deg, rgba(5,8,20,0.99) 0%, rgba(5,8,20,0.94) 42%, rgba(5,8,20,0.48) 69%, rgba(5,8,20,0.16) 100%), url("./assets/visuals/hero/architecture-career-hero.webp")',
          backgroundSize: "cover",
          backgroundPosition: "center",
          paddingTop: "calc(1.5rem + var(--taptap-top-inset, 0px))",
        }}
        className="relative flex min-h-screen flex-col items-center justify-start overflow-y-auto px-4 py-6 sm:px-5 lg:justify-center lg:py-7"
      >
        <div className="relative z-10 w-full max-w-[680px] lg:mr-[42vw]">
          <div className="mb-4">
            <p className="mb-2 text-[12px] uppercase tracking-[0.3em]" style={{ color: accent }}>选择你的导师</p>
            <h2 className="text-3xl sm:text-4xl" style={{ fontFamily: "'Playfair Display', 'Noto Serif SC', serif" }}>学术道路上的引路人</h2>
            <p className="mt-2 text-[13px]" style={{ color: textSecondary }}>不同导师会改变你的初始能力，也会影响未来三年的生存方式。</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {MENTORS.map((m) => {
              const isSelected = pendingMentor?.id === m.id;
              const rolledName = rolledMentorNames[m.id] ?? m.name;
              return (
              <div
                key={m.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setPendingMentor(m);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setPendingMentor(m);
                  }
                }}
                className="group relative cursor-pointer overflow-hidden rounded-2xl text-left outline-none transition-all duration-300 hover:-translate-y-1 hover:border-[#c9a84c]/55 focus-visible:ring-2 focus-visible:ring-[#c9a84c]/55"
                style={{
                  backgroundColor: card,
                  border: "1px solid " + (isSelected ? "#c9a84c" : border),
                  boxShadow: isSelected ? "0 0 0 2px #c9a84c55, 0 18px 45px rgba(0,0,0,0.28)" : "0 18px 45px rgba(0,0,0,0.28)",
                }}
              >
                <div className="relative h-28 overflow-hidden">
                  <img src={m.image} alt="" className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-[1.025]" />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-[#070c1c]/25 to-[#070c1c]" />
                  {isSelected && (
                    <div className="absolute top-2 right-2 rounded-full bg-[#c9a84c] text-[#070c1c] text-[10px] font-bold px-2 py-0.5">已选中</div>
                  )}
                  <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setResumeMentorId(m.id); }}
                      className="flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-[#c9a84c] hover:text-[#070c1c]"
                      title="查看导师简历"
                    >
                      📄 简历
                    </button>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); setDetailMentorId(m.id); }}
                      className="flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-[#c9a84c] hover:text-[#070c1c]"
                      title="查看导师完整特点与加成"
                    >
                      ⓘ 详情
                    </button>
                  </div>
                </div>
                <div className="p-4">
                  <div className="mb-2.5 flex items-center gap-3">
                  <span className="text-2xl">{m.emoji}</span>
                  <div>
                    <h3 className="text-[17px] font-bold" style={{ color: textPrimary }}>{rolledName}</h3>
                    <p className="text-[11px]" style={{ color: accent }}>{m.title}</p>
                  </div>
                </div>
                <p className="mb-3 min-h-[58px] text-[12px] leading-relaxed" style={{ color: textSecondary }}>{m.description}</p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-white/5 pt-2.5">
                  {Object.entries(m.bonuses).map(([k, v]) => {
                    const key = k as StatKey;
                    const val = Array.isArray(v) ? v[0] : v;
                    return (
                      <div key={k} className="flex items-center justify-between gap-2">
                        <span className="text-[10px]" style={{ color: textSecondary }}>{STAT_META[key]?.label}</span>
                        <span className={"font-mono text-[11px] " + (val > 0 ? "text-green-400" : "text-red-400")}>
                          {val > 0 ? "+" + val : val}
                        </span>
                      </div>
                    );
                  })}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
          {/* 选中后即时确认按钮 */}
          {pendingMentor && (() => {
            const rolledName = rolledMentorNames[pendingMentor.id] ?? pendingMentor.name;
            return (
              <button
                type="button"
                onClick={() => selectMentor(pendingMentor)}
                className="mt-4 w-full rounded-xl py-3.5 text-[15px] font-bold transition-all hover:brightness-110 cursor-pointer"
                style={{ backgroundColor: "#c9a84c", color: "#070c1c", boxShadow: "0 12px 36px rgba(201,168,76,0.35)" }}
              >
                确认选择「{rolledName}」→
              </button>
            );
          })()}
          <AIAssistant gameContext={{ character, stats, mentor, semester, phase, ending }} />
        </div>

        {/* 导师简历弹窗 */}
        <MentorResumeModal
          mentorId={resumeMentorId}
          onClose={() => setResumeMentorId(null)}
          onSelectMentor={(m) => {
            selectMentor(m);
            setResumeMentorId(null);
          }}
          rolledMentorNames={rolledMentorNames}
          inCharacterCreation={true}
          playerMasterSchool={character.masterSchool}
        />
        <MentorDetailModal
          mentorId={detailMentorId}
          onClose={() => setDetailMentorId(null)}
          onSelectMentor={(m) => {
            selectMentor(m);
            setDetailMentorId(null);
          }}
          rolledMentorNames={rolledMentorNames}
          inCharacterCreation={true}
        />
      </div>
    );
  }
  // ── 游戏主界面（event_view / action_choice / action_result）
  if ((phase === "event_view" || phase === "action_choice" || phase === "action_result") && character && stats) {
    return (
      <div
        style={{
          ...pageStyle,
          backgroundImage:
            'linear-gradient(rgba(5, 8, 20, 0.74), rgba(5, 8, 20, 0.82)), url("./assets/visuals/backgrounds/game-dashboard-background.webp")',
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
        className="flex min-h-screen flex-col pb-[calc(4.25rem+env(safe-area-inset-bottom))] lg:flex-row lg:pb-0"
      >
        {/* 开题线一次性提醒（研二下学期论文分 < 30） */}
        {thesisProposalWarning && (
          <div
            role="alert"
            className="fixed left-1/2 z-[120] w-[min(92vw,640px)] -translate-x-1/2 rounded-xl border border-amber-400/40 bg-[#1a1408]/95 px-5 py-3.5 text-[13px] leading-relaxed text-amber-100 shadow-2xl backdrop-blur"
            style={{ top: "calc(1rem + var(--taptap-top-inset, 0px))" }}
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 shrink-0 text-base">⚠</span>
              <p className="flex-1">{thesisProposalWarning}</p>
              <button
                type="button"
                onClick={() => setThesisProposalWarning(null)}
                className="shrink-0 rounded-md px-2 py-0.5 text-[12px] text-amber-300 transition hover:bg-amber-400/15"
                aria-label="关闭提醒"
              >
                知道了
              </button>
            </div>
          </div>
        )}
        {ENABLE_DESKTOP_GAME_SIDEBAR && (
          <DesktopGameSidebar
            active={desktopGameSection}
            onChange={(section) => {
              setDesktopGameSection(section);
              if (section === "computer") setCareerInboxNotificationCount(0);
              if (section === "achievements") setAchievementAlert(false);
            }}
            statusAlert={stats.mentorFavorability < 15 || stats.stress < 20 || stats.selfDoubt > 75 || stats.ageAnxiety > 75}
            resumeUpdated={pastInternships.length > 0}
            computerBadge={computerPendingCount}
            achievementAlert={achievementAlert}
            roundAlert={phase === "event_view" || phase === "action_result" || Boolean(activeCampusEvent)}
            schoolName={character.masterSchool}
            schoolTier={character.isOverseas ? "海外留学" : TIER_LABELS[character.masterTier]}
            onOpenSettings={() => { setLocalSaveFeedback(""); setIsSettingsOpen(true); }}
            tutorialActive={showTutorial && tutorialStep === 0}
          />
        )}
        <LocalSaveSettings
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          slots={localSaveSlots}
          feedback={localSaveFeedback}
          canSave={phase !== "intro"}
          onSave={saveLocalGame}
          onLoad={loadLocalGame}
          onDelete={deleteLocalSave}
          onRestart={resetGame}
        />
        {ENABLE_DESKTOP_GAME_SIDEBAR && (
          <MobileGameShell
            active={desktopGameSection}
            onChange={(section) => {
              setDesktopGameSection(section);
              if (section === "computer") setCareerInboxNotificationCount(0);
              if (section === "achievements") setAchievementAlert(false);
            }}
            onOpenSettings={() => { setLocalSaveFeedback(""); setIsSettingsOpen(true); }}
            semesterLabel={SEMESTER_LABELS[semester]}
            round={round}
            progress={progressPct}
            computerBadge={computerPendingCount}
            achievementAlert={achievementAlert}
            statusAlert={stats.mentorFavorability < 15 || stats.stress < 20 || stats.selfDoubt > 75 || stats.ageAnxiety > 75}
            roundAlert={phase === "event_view" || phase === "action_result" || Boolean(activeCampusEvent)}
          />
        )}
        {careerInboxNotificationCount > 0 && desktopGameSection !== "computer" && (
          <div className="fixed inset-0 z-[235] flex items-center justify-center bg-[#020611]/72 p-5 backdrop-blur-sm">
            <section role="dialog" aria-modal="true" aria-labelledby="career-inbox-title" className="w-full max-w-md overflow-hidden rounded-2xl border border-blue-400/25 bg-[#091321] shadow-[0_28px_90px_rgba(0,0,0,0.62)]">
              <div className="border-b border-white/[0.07] bg-[radial-gradient(circle_at_top_right,rgba(72,126,210,0.18),transparent_55%)] px-6 py-5">
                <div className="flex items-start gap-4">
                  <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-blue-400/25 bg-blue-400/10 text-blue-300">
                    <BriefcaseBusiness size={21} />
                    <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-red-500 px-1 text-center text-[10px] font-bold leading-5 text-white">{careerInboxNotificationCount}</span>
                  </span>
                  <div>
                    <p className="text-[10px] tracking-[0.2em] text-blue-300">APPLICATION UPDATE</p>
                    <h3 id="career-inbox-title" className="mt-1 text-xl font-semibold text-white">求职邮箱有新消息</h3>
                  </div>
                </div>
                <p className="mt-4 text-[13px] leading-6 text-slate-300">电脑传来一声新邮件提示。你正在进行的招聘流程出现了新的进展，邮件标题只显示“Application Update”。</p>
                <p className="mt-2 text-[11px] text-slate-500">打开求职电脑查看邮件，并处理其中需要回复的事项。</p>
              </div>
              <div className="flex items-center justify-end gap-2 px-6 py-4">
                <button type="button" onClick={() => setCareerInboxNotificationCount(0)} className="rounded-lg px-4 py-2 text-[11px] text-slate-400 transition hover:bg-white/5 hover:text-white">稍后处理</button>
                <button type="button" onClick={() => { setCareerInboxNotificationCount(0); setActiveInterviewApplicationId(null); setDesktopGameSection("computer"); }} className="rounded-lg border border-blue-400/25 bg-blue-400/12 px-5 py-2 text-[11px] font-medium text-blue-200 transition hover:bg-blue-400/20">打开求职电脑</button>
              </div>
            </section>
          </div>
        )}
        {/* ── 贴合界面的新手指引 ── */}
        {showTutorial && (
          <GameOnboardingGuide
            step={tutorialStep}
            phase={phase}
            onStepChange={(step) => {
              setTutorialStep(step);
              if (step === 1) setDesktopGameSection("round");
            }}
            onFinish={() => { setShowTutorial(false); setTutorialStep(0); setDesktopGameSection("map"); }}
          />
        )}
        {/* ─── 左侧：属性面板 ─── */}
        <aside
          className={`${ENABLE_DESKTOP_GAME_SIDEBAR ? (desktopGameSection === "status" ? "flex" : "hidden") : "flex"} shrink-0 flex-col border-b p-4 pb-28 lg:self-start lg:border-b-0 lg:border-r lg:p-5 lg:pb-5 ${ENABLE_DESKTOP_GAME_SIDEBAR ? (desktopGameSection === "status" ? "lg:flex lg:min-w-0 lg:flex-1 lg:shrink" : "lg:hidden") : "lg:flex lg:w-64"}`}
          style={{ borderColor: border, background: "rgba(255,255,255,0.01)" }}
        >
          {ENABLE_DESKTOP_GAME_SIDEBAR && desktopGameSection === "status" ? (
            <DetailedStatsPanel
              stats={stats as any}
              character={character}
              mentor={mentor}
              semester={semester}
              round={round}
              totalRound={totalRound}
              phase={phase}
              actionDelta={actionDelta}
              eventDelta={eventDelta}
              lastRoundDelta={lastRoundDelta as any}
              pastInternships={pastInternships}
              onUpdateInternshipDetails={updateInternshipDetails}
              onViewResume={mentor ? () => setResumeMentorId(mentor.id) : undefined}
            />
          ) : (
          <>
          {/* 角色信息 */}
          <div className="mb-5">
            <p className="text-[12px] tracking-widest uppercase mb-2" style={{ color: textSecondary }}>
              角色档案
            </p>
            <p className="text-[14px] mb-0.5" style={{ color: textPrimary }}>{character.masterSchool}</p>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="text-[12px]" style={{ color: textSecondary }}>
                {character.isOverseas ? "海外留学" : TIER_LABELS[character.masterTier]}
              </span>
              {character.isOverseas && (
              <span className="inline-block text-[10px] px-1.5 py-0.5 rounded leading-none" style={{ background: "#4a9eff15", color: accent, border: `1px solid ${border}` }}>
                🌏 海归
              </span>
            )}
            </div>
            {mentor && (
              <div className="py-2 mb-4 pb-4" style={{ borderBottom: `1px solid ${border}` }}>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full flex items-center justify-center text-[20px]" style={{ background: "rgba(255,255,255,0.05)" }}>
                    {mentor.emoji}
                  </div>
                  <div>
                    <p className="text-[11px] leading-none mb-1.5" style={{ color: textSecondary }}>当前导师</p>
                    <p className="text-[14px] font-bold leading-none" style={{ color: textPrimary }}>{mentorDisplayName(mentor)}</p>
                  </div>
                </div>
                <div>
                  <div className="flex justify-between items-end mb-1.5">
                    <span className="text-[12px]" style={{ color: textSecondary }}>好感度</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[14px] font-mono font-bold" style={{ color: accent }}>{stats.mentorFavorability}</span>
                      <DeltaBadge
                        statKey="mentorFavorability"
                        value={(phase === "action_result" ? (actionDelta.mentorFavorability ?? eventDelta.mentorFavorability) : eventDelta.mentorFavorability) ?? 0}
                      />
                    </div>
                  </div>
                  <div className="h-1 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                    <div
                      className="h-full transition-all duration-700"
                      style={{
                        width: `${stats.mentorFavorability}%`,
                        background: stats.mentorFavorability < 20 ? "#ff4d4f" : accent
                      }}
                    />
                  </div>
                  {stats.mentorFavorability < 15 && (
                    <div className="flex items-start gap-1 mt-2 text-[11px] leading-tight text-red-400 animate-pulse">
                      <TriangleAlert size={12} className="shrink-0 mt-0.5" />
                      <span>警告：导师耐心即将耗尽！</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 进度 */}
          <div className="mb-5 pb-5" style={{ borderBottom: `1px solid ${border}` }}>
            <div className="flex justify-between items-center mb-1.5">
              <p className="text-[12px] tracking-widest uppercase" style={{ color: textSecondary }}>进度</p>
              <p className="text-[12px]" style={{ color: textSecondary }}>{totalRound}/24</p>
            </div>
            <div className="h-1 rounded-full mb-2" style={{ background: "rgba(255,255,255,0.07)" }}>
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${progressPct}%`, background: accent }} />
            </div>
            <p className="text-[13px]" style={{ color: textPrimary }}>{SEMESTER_LABELS[semester]}</p>
            <p className="text-[12px]" style={{ color: textSecondary }}>第 {round} 回合</p>
          </div>

          {/* 毕业论文（移动端常驻） */}
          <div className="mb-5 pb-5" style={{ borderBottom: `1px solid ${border}` }}>
            <div className="flex justify-between items-center mb-1.5">
              <p className="text-[12px] tracking-widest uppercase" style={{ color: textSecondary }}>毕业论文</p>
              <div className="flex items-center gap-1.5">
                <span
                  className="text-[14px] font-mono font-bold"
                  style={{ color: calcThesisGrade(stats.thesisScore ?? 0).color }}
                >
                  {stats.thesisScore ?? 0}
                </span>
                <DeltaBadge
                  statKey="thesisScore"
                  value={(phase === "action_result" ? (actionDelta.thesisScore ?? eventDelta.thesisScore) : eventDelta.thesisScore) ?? 0}
                />
              </div>
            </div>
            <div className="h-1 rounded-full mb-1.5 overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${Math.max(0, Math.min(100, stats.thesisScore ?? 0))}%`,
                  background: calcThesisGrade(stats.thesisScore ?? 0).color,
                }}
              />
            </div>
            <div className="flex items-center justify-between">
              <span
                className="text-[11px] font-bold"
                style={{ color: calcThesisGrade(stats.thesisScore ?? 0).color }}
              >
                {calcThesisGrade(stats.thesisScore ?? 0).label}
              </span>
              {(stats.thesisScore ?? 0) < 60 && (
                <span className="text-[10px] text-red-400">未达毕业线</span>
              )}
            </div>
          </div>

          {/* 技能属性 */}
          <div className="mb-3">
            <p className="text-[12px] tracking-widest uppercase mb-3" style={{ color: textSecondary }}>技能</p>
            {(["arch", "logic", "expression", "english", "structured", "stress", "network", "money"] as StatKey[]).map((k) => (
              <StatBar key={k} statKey={k} value={stats[k]} delta={phase === "action_result" ? (actionDelta[k] ?? eventDelta[k]) : eventDelta[k]} />
            ))}
          </div>

          {/* 心理状态 */}
          <div>
            <p className="text-[12px] tracking-widest uppercase mb-3" style={{ color: "rgba(239,83,80,0.6)" }}>
              心理状态
            </p>
            {(["selfDoubt", "ageAnxiety"] as StatKey[]).map((k) => (
              <StatBar key={k} statKey={k} value={stats[k]} delta={phase === "action_result" ? (actionDelta[k] ?? eventDelta[k]) : eventDelta[k]} />
            ))}
          </div>
          </>
          )}
        </aside>

        <main className={`${ENABLE_DESKTOP_GAME_SIDEBAR ? (desktopGameSection === "round" ? "block" : "hidden") : "block"} relative flex-1 overflow-y-auto px-4 pb-28 pt-5 sm:px-6 lg:p-8 ${ENABLE_DESKTOP_GAME_SIDEBAR ? (desktopGameSection === "round" ? "lg:mx-auto lg:block lg:w-full lg:max-w-5xl" : "lg:hidden") : "lg:block"}`}>
          {/* 简历弹窗 */}
          {isResumeOpen && (
            <div className="fixed inset-0 z-[100] flex flex-col p-6" style={{ background: bg }}>
              <div className="taptap-capsule-spacer" aria-hidden="true" />
              <button
                onClick={() => setIsResumeOpen(false)}
                className="absolute right-6 top-4 z-[110] rounded-xl px-4 py-2 text-[14px]"
                style={{ background: accent, color: "#070d1c", top: "calc(1rem + var(--taptap-top-inset, 0px))" }}
              >
                关闭简历 ×
              </button>
              <ResumeView
                character={character}
                stats={stats}
                pastInternships={pastInternships}
                onUpdateInternshipDetails={updateInternshipDetails}
                onClose={() => setIsResumeOpen(false)}
              />
            </div>
          )}

          {/* 页眉 */}
          <div className="mb-6 hidden items-center justify-between lg:flex">
            <div>
              <p className="text-[13px] tracking-widest uppercase" style={{ color: accent }}>
                {SEMESTER_LABELS[semester]}
              </p>
              <p className="text-[15px] mt-0.5" style={{ color: textSecondary }}>
                第 {round} 回合 · 共24回合
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={resetGame}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] transition-all hover:opacity-70"
                style={{ color: textSecondary, border: `1px solid ${border}` }}
              >
                <RefreshCw size={11} /> 重新开始
              </button>
              <button
                type="button"
                onClick={() => { setDesktopGameSection("round"); setTutorialStep(0); setShowTutorial(true); }}
                aria-label="查看新手指引"
                title="查看新手指引"
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-white/[0.05] hover:text-[#dec678]"
                style={{ border: `1px solid ${border}` }}
              >
                <CircleHelp size={14} />
              </button>
            </div>
          </div>

          {/* ── 校园特招弹窗 (覆盖在最上方) ── */}
          {activeCampusEvent && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center px-6" style={{ background: "rgba(0,0,0,0.85)", backdropFilter: "blur(6px)" }}>
              <div className="max-w-md w-full rounded-2xl p-7 shadow-2xl" style={{ background: card, border: `1px solid ${accent}` }}>
                <p className="text-[12px] tracking-widest uppercase mb-3 flex items-center gap-1.5" style={{ color: accent }}>
                  <span>✨</span>
                  <span>特殊机遇 · {activeCampusEvent.companyName}</span>
                </p>

                {!campusEventResult ? (
                  <>
                    <h3 className="text-2xl mb-2.5 font-bold" style={{ color: textPrimary, fontFamily: "'Noto Serif SC', serif" }}>
                      {activeCampusEvent.title}
                    </h3>
                    <p className="text-[14px] leading-relaxed mb-4" style={{ color: "rgba(200,220,255,0.78)" }}>
                      {activeCampusEvent.description}
                    </p>

                    {/* 机遇奖励与挑战提示 */}
                    <div className="mb-6 rounded-xl border border-[#c9a84c]/30 bg-[#c9a84c]/[0.08] p-3.5 text-[12px] leading-relaxed backdrop-blur-sm">
                      <div className="flex items-center gap-1.5 font-semibold text-[#f5d77f] mb-1.5">
                        <Zap size={14} className="text-amber-300" />
                        <span>机遇奖励与通关收益</span>
                      </div>
                      <p className="text-slate-200">
                        挑战通过可直接获得 <strong className="text-[#f5d77f]">{activeCampusEvent.companyName} 直通意向</strong>，使终局秋招录取胜率大幅提升（录取率 <span className="font-mono font-bold text-emerald-400">+{Object.values(activeCampusEvent.successBuff)[0]}%</span>），助你锁定名企 Offer！
                      </p>
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        💡 提示：即使挑战未通过也不会扣除任何属性，无任何负面惩罚。
                      </p>
                    </div>

                    <div className="flex gap-3">
                      <button
                        onClick={() => handleCampusEvent(false)}
                        className="flex-1 py-3 rounded-xl text-[14px] transition-all hover:bg-white/5"
                        style={{ border: `1px solid rgba(255,255,255,0.1)`, color: textSecondary }}
                      >
                        无视并离开
                      </button>
                      <button
                        onClick={() => handleCampusEvent(true)}
                        className="flex-1 py-3 rounded-xl text-[14px] font-semibold transition-all hover:opacity-90 shadow-[0_4px_16px_rgba(201,168,76,0.25)]"
                        style={{ background: accent, color: "#070d1c" }}
                      >
                        尝试挑战
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="text-2xl mb-3 font-bold" style={{ color: campusEventResult.success ? accent : "#f87171", fontFamily: "'Noto Serif SC', serif" }}>
                      {campusEventResult.success ? "🎉 挑战成功！" : "挑战暂未通过"}
                    </h3>
                    <p className="text-[15px] leading-relaxed mb-4" style={{ color: "rgba(220,235,255,0.9)" }}>
                      {campusEventResult.narrative}
                    </p>

                    {campusEventResult.success ? (
                      <div className="mb-5 rounded-xl border border-emerald-400/35 bg-emerald-500/[0.12] p-3 text-[12px] text-emerald-200">
                        ✨ 恭喜！已为你激活 <strong>{activeCampusEvent.companyName}</strong> 秋招录取胜率加成（<strong className="font-mono text-emerald-300">+{Object.values(activeCampusEvent.successBuff)[0]}%</strong>），在研三秋招中可直接选定该名企 Offer！
                      </div>
                    ) : (
                      <div className="mb-5 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-[12px] text-slate-400">
                        本轮交流未打动对方，但个人属性未受任何损失，继续在校园中提升各项能力吧！
                      </div>
                    )}

                    <button
                      onClick={dismissCampusResult}
                      className="w-full py-3 rounded-xl text-[15px] font-semibold transition-all hover:opacity-90"
                      style={{ background: campusEventResult.success ? accent : "rgba(255,255,255,0.1)", color: campusEventResult.success ? "#070d1c" : textSecondary }}
                    >
                      继续
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ── 事件卡片 ── */}
          {(phase === "event_view" || (phase === "action_choice" && displayEvent)) && displayEvent && phase === "event_view" && (
            <div
              className={`mb-6 rounded-2xl p-6 ${showTutorial && tutorialStep === 1 ? "relative z-[221] ring-2 ring-[#dec678]/80 shadow-[0_0_0_8px_rgba(201,168,76,0.08)]" : ""}`}
              style={{
                background: displayEvent.type === "positive" ? "rgba(74,222,128,0.05)" : "rgba(239,83,80,0.05)",
                border: displayEvent.type === "positive" ? "1px solid rgba(74,222,128,0.2)" : "1px solid rgba(239,83,80,0.2)",
              }}
            >
              <div className="mb-3 flex items-center justify-between gap-3">
                <span
                  className="rounded px-2 py-1 text-[12px] uppercase tracking-widest"
                  style={{
                    color: displayEvent.type === "positive" ? "#4ade80" : "#ef5350",
                    background: displayEvent.type === "positive" ? "rgba(74,222,128,0.1)" : "rgba(239,83,80,0.1)",
                  }}
                >
                  随机事件 · 分支叙事
                </span>
                {(displayEvent.id === "e62" || Boolean(ONE_SHOT_EVENT_AUDIO[displayEvent.id])) && <AudioMuteButton />}
              </div>
              <h3 className="mb-3 text-[18px]" style={{ color: textPrimary, fontFamily: "'Noto Serif SC', serif" }}>
                {displayEvent.title}
              </h3>
              <p className="mb-5 text-[15px] leading-relaxed" style={{ color: "rgba(200,220,255,0.7)" }}>
                {displayEvent.description}
              </p>

              {selectedEventBranch ? (
                <div className="border-t pt-5" style={{ borderColor: border }}>
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] uppercase tracking-[0.18em]" style={{ color: textSecondary }}>你的选择</span>
                    <span className="rounded-full border border-[#c9a84c]/25 bg-[#c9a84c]/10 px-2 py-0.5 text-[11px] text-[#dec678]">
                      {selectedEventBranch.tag}
                    </span>
                  </div>
                  <h4 className="mb-3 text-[17px] font-semibold" style={{ color: textPrimary }}>
                    {selectedEventBranch.label}
                  </h4>
                  <p className="mb-5 text-[15px] leading-[1.8]" style={{ color: "rgba(220,235,255,0.84)", fontFamily: "'Noto Serif SC', serif" }}>
                    {selectedEventBranch.resultText}
                  </p>
                  <p className="mb-2 text-[11px] uppercase tracking-[0.18em]" style={{ color: textSecondary }}>实际属性变化</p>
                  <div className="mb-5 flex flex-wrap gap-1.5">
                    {Object.keys(eventDelta).length > 0 ? (
                      (Object.keys(eventDelta) as StatKey[]).map((key) => (
                        <DeltaBadge key={key} statKey={key} value={eventDelta[key]!} />
                      ))
                    ) : (
                      <span className="text-[13px]" style={{ color: textSecondary }}>属性已处于边界，本次没有产生实际数值变化</span>
                    )}
                  </div>
                  {Object.keys(eventNpcDelta).length > 0 && (
                    <>
                      <p className="mb-2 text-[11px] uppercase tracking-[0.18em]" style={{ color: textSecondary }}>NPC 好感变化</p>
                      <div className="mb-5 flex flex-wrap gap-1.5">
                        {Object.entries(eventNpcDelta).map(([npcId, d]) => (
                          <span
                            key={npcId}
                            className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium"
                            style={{
                              borderColor: d >= 0 ? "rgba(244,114,182,0.35)" : "rgba(239,83,80,0.35)",
                              background: d >= 0 ? "rgba(244,114,182,0.10)" : "rgba(239,83,80,0.10)",
                              color: d >= 0 ? "#f9a8d4" : "#ef9a9a",
                            }}
                          >
                            💗 {EVENT_NPC_NAMES[npcId] ?? npcId} 好感 {d > 0 ? `+${d}` : d}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="flex gap-3">
                    <button
                      type="button"
                      onClick={acknowledgeEvent}
                      className="flex-1 rounded-xl px-5 py-2.5 text-[14px] transition-all hover:opacity-90"
                      style={{
                        background: displayEvent.type === "positive" ? "rgba(74,222,128,0.15)" : "rgba(239,83,80,0.15)",
                        color: displayEvent.type === "positive" ? "#4ade80" : "#ef5350",
                        border: displayEvent.type === "positive" ? "1px solid rgba(74,222,128,0.25)" : "1px solid rgba(239,83,80,0.25)",
                      }}
                    >
                      返回地图继续行动
                    </button>
                    <a
                      href="https://v.wjx.cn/vm/YDzWe08.aspx#"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center whitespace-nowrap rounded-xl px-4 py-2.5 text-[13px] transition-all hover:bg-white/5"
                      style={{ color: textSecondary, border: `1px dashed ${textSecondary}` }}
                    >
                      ✍️ 投稿故事
                    </a>
                  </div>
                </div>
              ) : displayEventBranches.length > 0 ? (
                <div>
                  <p className="mb-3 text-[12px] uppercase tracking-[0.18em]" style={{ color: textSecondary }}>
                    你会怎么做？
                  </p>
                  <div className="space-y-3">
                    {displayEventBranches.map((branch) => {
                      const locked = branch.requireStat
                        ? ((stats as Record<string, number | undefined> | null)?.[branch.requireStat.key] ?? 0) < branch.requireStat.min
                        : false;
                      const reqLabel = branch.requireStat
                        ? `${STAT_META[branch.requireStat.key]?.label ?? branch.requireStat.key} ≥ ${branch.requireStat.min}`
                        : null;
                      return (
                        <button
                          key={branch.id}
                          type="button"
                          disabled={locked}
                          onClick={() => chooseEventBranch(branch)}
                          className={
                            locked
                              ? "w-full cursor-not-allowed rounded-xl border border-white/5 bg-white/[0.01] p-4 text-left outline-none opacity-55"
                              : "group w-full rounded-xl border border-white/10 bg-white/[0.025] p-4 text-left outline-none transition-all hover:border-[#c9a84c]/40 hover:bg-[#c9a84c]/[0.06] focus-visible:ring-2 focus-visible:ring-[#c9a84c]/50"
                          }
                        >
                          <span className={`${locked ? "" : "mb-3 "}flex items-center gap-3`}>
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#c9a84c]/25 bg-[#c9a84c]/10 font-mono text-[12px] text-[#dec678]">
                              {branch.id}
                            </span>
                            <span className="text-[15px] font-medium text-slate-100">{branch.label}</span>
                            <span className="ml-auto rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-slate-400 transition-colors group-hover:text-slate-200">
                              {branch.tag}
                            </span>
                          </span>
                          {locked && reqLabel && (
                            <span className="mt-2 block text-[11px] text-slate-500">🔒 需要 {reqLabel} 才可使用</span>
                          )}
                        </button>
                      );
                    })}

                    {isCustomEventActionOpen ? (
                      <div className="rounded-xl border border-[#c9a84c]/35 bg-[#c9a84c]/[0.055] p-4" aria-label="自定义行动">
                        <div className="mb-3 flex items-center gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#c9a84c]/35 bg-[#c9a84c]/15 font-mono text-[12px] text-[#dec678]">D</span>
                          <div>
                            <p className="text-[15px] font-medium text-slate-100">我有自己的做法</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">描述你的行动，之后将由 AI 推演可能的影响</p>
                          </div>
                          <span className="ml-auto rounded-full border border-[#c9a84c]/20 px-2 py-0.5 text-[10px] text-[#cdb768]">自由行动</span>
                        </div>

                        <div className="relative">
                          <textarea
                            value={customEventAction}
                            onChange={(event) => {
                              setCustomEventAction(event.target.value);
                              setCustomEventActionFeedback("");
                            }}
                            maxLength={200}
                            rows={4}
                            autoFocus
                            disabled={isEvaluatingCustomEventAction}
                            placeholder="例如：我会在面试后做一个小型线上项目，并把结果补充发给 HR……"
                            className="w-full resize-none rounded-xl border border-white/10 bg-black/20 px-4 py-3 pb-8 text-[14px] leading-relaxed text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-[#c9a84c]/45 focus:ring-2 focus:ring-[#c9a84c]/10"
                          />
                          <span className="pointer-events-none absolute bottom-2.5 right-3 text-[10px] tabular-nums text-slate-600">
                            {customEventAction.length} / 200
                          </span>
                        </div>

                        {isEvaluatingCustomEventAction && (
                          <div
                            className="mt-3 rounded-xl border border-[#c9a84c]/20 bg-black/20 p-3.5"
                            role="status"
                            aria-live="polite"
                          >
                            <div className="mb-3 flex items-center justify-between gap-3">
                              <span className="flex items-center gap-2 text-[12px] font-medium text-[#dec678]">
                                <RefreshCw size={13} className="animate-spin" />AI 推演进行中
                              </span>
                              <span className="text-[10px] text-slate-600">无需重复提交</span>
                            </div>
                            <div className="space-y-2.5">
                              {[
                                "理解你的行动与当前处境",
                                "评估可行性、风险与代价",
                                "生成结果并计算属性影响",
                              ].map((step, index) => {
                                const activeIndex = Math.min(customEventEvaluationStage, 2);
                                const isDone = index < activeIndex;
                                const isActive = index === activeIndex;
                                return (
                                  <div key={step} className="flex items-center gap-2.5">
                                    <span
                                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] transition-colors ${
                                        isDone
                                          ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
                                          : isActive
                                            ? "border-[#c9a84c]/45 bg-[#c9a84c]/10 text-[#dec678]"
                                            : "border-white/10 text-slate-700"
                                      }`}
                                    >
                                      {isDone ? <Check size={11} /> : isActive ? <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> : index + 1}
                                    </span>
                                    <span className={`text-[11px] transition-colors ${isDone ? "text-slate-500" : isActive ? "text-slate-200" : "text-slate-700"}`}>
                                      {step}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                            {customEventEvaluationStage >= 3 && (
                              <p className="mt-3 border-t border-white/[0.06] pt-2.5 text-[10px] leading-relaxed text-slate-500">
                                {AI_WAITING_QUIPS[waitingQuipTick % AI_WAITING_QUIPS.length]}
                              </p>
                            )}
                          </div>
                        )}

                        {customEventActionFeedback && (
                          <p className="mt-2 rounded-lg border border-[#c9a84c]/15 bg-[#c9a84c]/[0.05] px-3 py-2 text-[12px] leading-relaxed text-[#cdb768]" role="status">
                            {customEventActionFeedback}
                          </p>
                        )}

                        <div className="mt-3 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEvaluatingCustomEventAction) {
                                customEventEvaluationAbortRef.current?.abort();
                                return;
                              }
                              setIsCustomEventActionOpen(false);
                              setCustomEventAction("");
                              setCustomEventActionFeedback("");
                            }}
                            className="rounded-lg px-4 py-2 text-[12px] text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
                          >
                            {isEvaluatingCustomEventAction ? "取消推演" : "取消"}
                          </button>
                          <button
                            type="button"
                            disabled={customEventAction.trim().length < 10 || isEvaluatingCustomEventAction}
                            onClick={submitCustomEventAction}
                            aria-busy={isEvaluatingCustomEventAction}
                            className="flex items-center gap-2 rounded-lg border border-[#c9a84c]/30 bg-[#c9a84c]/15 px-4 py-2 text-[12px] font-medium text-[#dec678] transition hover:bg-[#c9a84c]/20 disabled:cursor-not-allowed disabled:border-white/5 disabled:bg-white/[0.025] disabled:text-slate-600"
                          >
                            {isEvaluatingCustomEventAction ? (
                              <><RefreshCw size={13} className="animate-spin" />命运正在推演……</>
                            ) : (
                              <>推演结果 →</>
                            )}
                          </button>
                        </div>
                        {customEventAction.trim().length > 0 && customEventAction.trim().length < 10 && (
                          <p className="mt-2 text-right text-[10px] text-slate-600">至少输入 10 个字，让 AI 能理解你的行动</p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomEventActionOpen(true);
                          setCustomEventActionFeedback("");
                        }}
                        className="group w-full rounded-xl border border-dashed border-[#c9a84c]/25 bg-[#c9a84c]/[0.025] p-4 text-left outline-none transition-all hover:border-[#c9a84c]/50 hover:bg-[#c9a84c]/[0.07] focus-visible:ring-2 focus-visible:ring-[#c9a84c]/50"
                      >
                        <span className="flex items-center gap-3">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#c9a84c]/25 bg-[#c9a84c]/10 font-mono text-[12px] text-[#dec678]">D</span>
                          <span>
                            <span className="block text-[15px] font-medium text-slate-100">我有自己的做法</span>
                            <span className="mt-1 block text-[11px] text-slate-500">输入你的行动，让 AI 推演可能的结果</span>
                          </span>
                          <span className="ml-auto rounded-full border border-[#c9a84c]/15 px-2 py-0.5 text-[10px] text-[#a9965b] transition-colors group-hover:text-[#dec678]">自由行动</span>
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="mb-5 flex flex-wrap gap-1.5">
                    {(Object.keys(displayEvent.effects) as StatKey[]).map((key) => (
                      <DeltaBadge key={key} statKey={key} value={displayEvent.effects[key]!} />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={acknowledgeEvent}
                    className="w-full rounded-xl px-5 py-2.5 text-[14px] transition-all hover:opacity-90"
                    style={{ color: textSecondary, border: `1px solid ${border}` }}
                  >
                    继续
                  </button>
                </div>
              )}
            </div>
          )}
          {/* ── 已发生事件提醒（action_choice阶段显示） ── */}
          {phase === "action_choice" && displayEvent && (
            <div
              className="rounded-xl px-4 py-3 mb-4 flex items-start gap-2"
              style={{
                background: displayEvent.type === "positive" ? "rgba(74,222,128,0.05)" : "rgba(239,83,80,0.05)",
                border: displayEvent.type === "positive" ? "1px solid rgba(74,222,128,0.12)" : "1px solid rgba(239,83,80,0.12)"
              }}
            >
              <span
                className="text-[12px] px-1.5 py-0.5 rounded mt-0.5 shrink-0"
                style={{
                  background: displayEvent.type === "positive" ? "rgba(74,222,128,0.1)" : "rgba(239,83,80,0.1)",
                  color: displayEvent.type === "positive" ? "#4ade80" : "#ef5350"
                }}
              >
                事件
              </span>
              <p className="text-[14px]" style={{ color: displayEvent.type === "positive" ? "rgba(74,222,128,0.8)" : "rgba(239,83,80,0.8)" }}>
                《{displayEvent.title}》已发生，属性已更新。现在选择本回合行动。
              </p>
            </div>
          )}

          {/* ── 行动选择 ── */}
          {phase === "action_choice" && (
            <div className={showTutorial && tutorialStep === 1 ? "relative z-[221] -m-3 rounded-2xl p-3 ring-2 ring-[#dec678]/80 shadow-[0_0_0_8px_rgba(201,168,76,0.08)]" : ""}>
              <p className="text-[14px] mb-4" style={{ color: textSecondary }}>
                本回合行动（选择一项）：
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ACTIONS.filter(
                  (action) =>
                    (action.id !== "campus" || semester >= 5)
                    && (action.id !== "internship" || totalRound < 24)
                ).map((action) => (
                  <button
                    key={action.id}
                    onClick={() => {
                      chooseAction(action);
                      if (action.id === "internship") setDesktopGameSection("map");
                    }}
                    className="text-left p-4 rounded-xl transition-all duration-200 hover:border-blue-400/40 hover:bg-white/5 group"
                    style={{ background: card, border: `1px solid ${border}` }}
                  >
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <ActionBadgeIcon id={action.id} size={15} containerClass="h-7 w-7" />
                      <span className="text-[15px] font-semibold" style={{ color: textPrimary }}>{action.label}</span>
                    </div>
                    <p className="text-[13px] leading-relaxed mb-2" style={{ color: textSecondary }}>
                      {action.description}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {(Object.keys(action.effects) as StatKey[]).slice(0, 3).map((k) => (
                        <DeltaBadge key={k} statKey={k} value={action.effects[k]!} />
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ── 行动结果 ── */}
          {phase === "action_result" && chosenAction && chosenAction.id !== "internship" && (
            <div className={showTutorial && tutorialStep === 1 ? "relative z-[221] -m-3 rounded-2xl p-3 ring-2 ring-[#dec678]/80 shadow-[0_0_0_8px_rgba(201,168,76,0.08)]" : ""}>
              <div
                className="rounded-2xl p-6 mb-6"
                style={{ background: "rgba(74,158,255,0.05)", border: `1px solid rgba(74,158,255,0.18)` }}
              >
                <div className="flex items-center gap-2.5 mb-3">
                  <ActionBadgeIcon id={chosenAction.id} size={16} containerClass="h-8 w-8" />
                  <span
                    className="text-[12px] font-bold tracking-widest uppercase px-2 py-1 rounded"
                    style={{ color: accent, background: "rgba(74,158,255,0.1)" }}
                  >
                    {chosenAction.label}
                  </span>
                </div>
                <p className="text-[16px] leading-relaxed mb-5" style={{ color: "rgba(220,235,255,0.85)", fontFamily: "'Noto Serif SC', serif" }}>
                  {actionNarrative}
                </p>
                {/* 属性变化 */}
                {Object.keys(actionDelta).length > 0 && (
                  <>
                    <p className="text-[12px] uppercase tracking-widest mb-2" style={{ color: textSecondary }}>属性变化</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(Object.keys(actionDelta) as StatKey[]).map((k) => (
                        <DeltaBadge key={k} statKey={k} value={actionDelta[k]!} />
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* 学期小结（每4回合一次） */}
              {round === 4 && (
                <div
                  className="rounded-xl px-5 py-4 mb-5 text-center"
                  style={{ background: "rgba(255,255,255,0.025)", border: `1px solid ${border}` }}
                >
                  <p className="text-[13px] tracking-widest uppercase mb-1" style={{ color: accent }}>
                    {SEMESTER_LABELS[semester]} 结束
                  </p>
                  {semester < 6 ? (
                    <p className="text-[14px]" style={{ color: textSecondary }}>
                      时间继续向前，{SEMESTER_LABELS[semester + 1 > 6 ? 6 : semester + 1]}即将开始。
                    </p>
                  ) : (
                    <p className="text-[14px]" style={{ color: textSecondary }}>
                      三年已过，你的故事即将揭晓。
                    </p>
                  )}
                </div>
              )}

              <button
                onClick={nextRound}
                className="w-full py-3.5 rounded-xl text-[15px] transition-all hover:opacity-90 flex items-center justify-center gap-2"
                style={{ background: totalRound >= 24 ? "#4a9eff" : `rgba(74,158,255,0.15)`, color: totalRound >= 24 ? "#070d1c" : accent, border: totalRound >= 24 ? "none" : `1px solid rgba(74,158,255,0.3)` }}
              >
                {chosenAction.id === "internship"
                  ? selectedInternshipIds.length > 0
                    ? `提交 ${selectedInternshipIds.length} 份申请，进入下一回合`
                    : "请先选择要投递的岗位"
                  : totalRound >= 24 ? "查看结局 →" : "进入下一回合"}
                {totalRound < 24 && chosenAction.id !== "internship" && <ChevronRight size={14} />}
              </button>
            </div>
          )}
        </main>

        {ENABLE_DESKTOP_GAME_SIDEBAR && desktopGameSection === "map" && (
          <>
            <MobileMapView
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
              notice={
                activeCampusEvent
                  ? { title: "收到一条特殊机遇", description: "前往“本回合”查看邀请并作出决定。" }
                  : phase === "event_view"
                    ? { title: selectedEventBranch ? "事件结果等待确认" : "本回合出现随机事件", description: selectedEventBranch ? "查看结果后即可返回地图选择行动。" : "先处理事件，地图行动随后开放。", urgent: true }
                    : phase === "action_result"
                      ? { title: "本轮行动等待结算", description: "查看行动结果，并确认进入下一回合。" }
                      : null
              }
              onOpenRound={() => setDesktopGameSection("round")}
              actions={ACTIONS}
              onOpenMentorOffice={handleMentorOfficeOpen}
              onOpenPeerModal={() => setIsPeerModalOpen(true)}
              onOpenLuYuchenModal={() => {
                if (!isLuYuchenUnlocked) {
                  setIsLuYuchenUnlocked(true);
                  setIsLuYuchenFirstMeet(true);
                } else {
                  setIsLuYuchenFirstMeet(false);
                }
                setIsLuYuchenModalOpen(true);
              }}
              onSelectCareerCenter={handleCareerCenterSelect}
              onOpenBaiXuModal={() => {
                if (!isBaiXuUnlocked) {
                  setIsBaiXuUnlocked(true);
                  setIsBaiXuFirstMeet(true);
                } else {
                  setIsBaiXuFirstMeet(false);
                }
                setIsBaiXuModalOpen(true);
              }}
              onSelectCafe={handleCafeSelect}
              onOpenJiangHuaiModal={() => {
                if (!isJiangHuaiUnlocked) {
                  setIsJiangHuaiUnlocked(true);
                  setIsJiangHuaiFirstMeet(true);
                } else {
                  setIsJiangHuaiFirstMeet(false);
                }
                setIsJiangHuaiModalOpen(true);
              }}
              onOpenShenQinghuaiModal={() => {
                if (!isShenQinghuaiUnlocked) {
                  setIsShenQinghuaiUnlocked(true);
                  setIsShenQinghuaiFirstMeet(true);
                } else {
                  setIsShenQinghuaiFirstMeet(false);
                }
                setIsShenQinghuaiModalOpen(true);
              }}
              onSelectLibrary={handleLibrarySelect}
              onSelectDorm={handleDormSelect}
              onChooseAction={(actionId) => {
                const action = ACTIONS.find((candidate) => candidate.id === actionId);
                if (!action || phase !== "action_choice") return;
                chooseAction(action);
                if (action.id !== "internship") setDesktopGameSection("round");
              }}
            />
            <DesktopMapPreview
              semesterLabel={SEMESTER_LABELS[semester]}
              semester={semester}
              round={round}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
              roundNotice={
                activeCampusEvent
                  ? { title: "收到一条特殊机遇", description: "前往“本回合”查看邀请并作出决定。" }
                  : phase === "event_view"
                    ? { title: selectedEventBranch ? "事件结果等待确认" : "本回合出现随机事件", description: selectedEventBranch ? "查看结果后即可返回地图选择行动。" : "先处理事件，地图行动随后开放。", urgent: true }
                    : phase === "action_result"
                      ? { title: "本轮行动等待结算", description: "查看行动结果，并确认进入下一回合。" }
                      : null
              }
              onOpenRound={() => setDesktopGameSection("round")}
              actions={ACTIONS}
              onOpenMentorOffice={handleMentorOfficeOpen}
              onOpenPeerModal={() => setIsPeerModalOpen(true)}
              onOpenLuYuchenModal={() => {
                if (!isLuYuchenUnlocked) {
                  setIsLuYuchenUnlocked(true);
                  setIsLuYuchenFirstMeet(true);
                } else {
                  setIsLuYuchenFirstMeet(false);
                }
                setIsLuYuchenModalOpen(true);
              }}
              onSelectCareerCenter={handleCareerCenterSelect}
              onOpenBaiXuModal={() => {
                if (!isBaiXuUnlocked) {
                  setIsBaiXuUnlocked(true);
                  setIsBaiXuFirstMeet(true);
                } else {
                  setIsBaiXuFirstMeet(false);
                }
                setIsBaiXuModalOpen(true);
              }}
              onSelectCafe={handleCafeSelect}
              onOpenJiangHuaiModal={() => {
                if (!isJiangHuaiUnlocked) {
                  setIsJiangHuaiUnlocked(true);
                  setIsJiangHuaiFirstMeet(true);
                } else {
                  setIsJiangHuaiFirstMeet(false);
                }
                setIsJiangHuaiModalOpen(true);
              }}
              onOpenShenQinghuaiModal={() => {
                if (!isShenQinghuaiUnlocked) {
                  setIsShenQinghuaiUnlocked(true);
                  setIsShenQinghuaiFirstMeet(true);
                } else {
                  setIsShenQinghuaiFirstMeet(false);
                }
                setIsShenQinghuaiModalOpen(true);
              }}
              onSelectLibrary={handleLibrarySelect}
              onSelectDorm={handleDormSelect}
              onChooseAction={(actionId) => {
                const action = ACTIONS.find((candidate) => candidate.id === actionId);
                if (!action || phase !== "action_choice") return;
                chooseAction(action);
                if (action.id !== "internship") setDesktopGameSection("round");
              }}
            />
          </>
        )}

        {/* 导师简历弹窗（全局，角色创建与游戏中都可触发） */}
        <MentorResumeModal
          mentorId={resumeMentorId}
          onClose={() => setResumeMentorId(null)}
          onSelectMentor={(m) => {
            selectMentor(m);
            setResumeMentorId(null);
          }}
          rolledMentorNames={rolledMentorNames}
          inCharacterCreation={!mentor}
          playerMasterSchool={character.masterSchool}
        />

        {/* 导师办公室沉浸式面谈（带导师人物立绘与学术请教对话系统） */}
        <MentorOfficeModal
          isOpen={isMentorOfficeOpen}
          onClose={() => setIsMentorOfficeOpen(false)}
          mentor={mentorOfficeMentorProp}
          isFirstMeet={isMentorFirstMeet}
          onCompleteFirstMeet={() => setIsMentorFirstMeet(false)}
          favorability={stats?.mentorFavorability ?? 30}
          money={stats?.money ?? 38}
          stats={{
            arch: stats?.arch ?? 50,
            logic: stats?.logic ?? 50,
            stress: stats?.stress ?? 50,
          }}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
          semester={semester}
          round={round}
          onExecuteOption={(option, rejected) => {
            if (!stats) return;
            // 同步 semester 给送钱限频读取
            if (typeof window !== "undefined") {
              (window as any).__archGameSemester = semester;
            }
            const effectiveDeltas = option.statDeltas ?? {};
            const { newStats, delta } = applyEffects(stats, effectiveDeltas);

            // 行为记忆：记录本次选择（用 gifts 这个已有 ActionId 覆盖所有礼物分支）
            setActionMemory((prev) => {
              const next = recordAction(prev, "gifts");
              return recordMentorBetrayal(next, stats.mentorFavorability, newStats.mentorFavorability);
            });

            // 埋点
            const currentTurnIndex = (semester - 1) * 4 + (round - 1);
            tracker.track("mentor_office_action", {
              action_id: option.id,
              action_category: option.category,
              rejected,
              stats_before: stats,
            }, {
              turnIndex: currentTurnIndex,
              semester,
              round,
              phase: "action_choice",
              statsSnapshot: stats,
            });

            // 应用数值变化（拒收时数值已是 money:0、好感微跌、stress 微升）
            setStats(newStats);
            setActionDelta(delta);

            // 拒收：不消耗本回合行动，不进入 action_result 阶段 —— 玩家可以继续选择其他行动
            if (rejected) {
              // 只埋点记录这次失败的送礼尝试，不切换 phase、不挂 chosenAction
              return;
            }

            // 收下：把剧情文案同步给主界面
            setActionNarrative(option.resultNarrative);

            // 构造一个"虚拟 Action"挂到 chosenAction，让主界面 action_result 阶段识别为本轮已行动
            const stubAction: Action = {
              id: "gifts",
              label: option.label,
              emoji: option.emoji,
              description: option.description,
              effects: effectiveDeltas as Action["effects"],
              narratives: [option.resultNarrative],
            };
            setChosenAction(stubAction);
            setExecutedNpcOptionIds((prev) => [...prev, option.id]);

            // 关键：进入 action_result 阶段，玩家本轮行动被消耗，且主面板会显示属性 delta 反馈
            setPhase("action_result");
            setTimeout(() => {
              checkAndUnlockAchievements({
                stats: newStats,
                executedNpcOptionIds: [...executedNpcOptionIds, option.id],
              });
            }, 0);
          }}
        />

        {/* 同门张一帆工位面谈（带同门人物立绘与互动对话系统） */}
        <PeerVisitModal
          isOpen={isPeerModalOpen}
          onClose={() => setIsPeerModalOpen(false)}
          favorability={peerFavorability}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
          onExecuteOption={(option) => {
            if (!stats) return;
            const effectiveDeltas = option.statDeltas ?? {};
            const { newStats, delta } = applyEffects(stats, effectiveDeltas);
            setStats(newStats);
            setActionDelta(delta);
            setPeerFavorability((prev) => Math.min(100, prev + (option.statDeltas?.favorability ?? 5)));

            const narrationText =
              option.dialogueSequence?.slice().reverse().find((d) => d.speaker === "narration" || d.speaker === "peer")?.content
              || option.description
              || "与张一帆进行了深入交流。";

            setActionNarrative(narrationText);

            const stubAction: Action = {
              id: "peer_interaction",
              label: option.label,
              emoji: option.icon || "☕",
              description: option.description,
              effects: effectiveDeltas as Action["effects"],
              narratives: [narrationText],
            };
            setChosenAction(stubAction);
            setExecutedNpcOptionIds((prev) => [...prev, option.id]);
            setPhase("action_result");
            setDesktopGameSection("round");
            setTimeout(() => {
              checkAndUnlockAchievements({
                stats: newStats,
                executedNpcOptionIds: [...executedNpcOptionIds, option.id],
              });
            }, 0);
          }}
        />

        {/* 同门陆予忱工位面谈（禁欲系 Hot Nerd，带人物立绘与互动对话系统） */}
        <PeerVisitModal
          isOpen={isLuYuchenModalOpen}
          characterId="lu_yuchen"
          isFirstMeet={isLuYuchenFirstMeet}
          onCompleteFirstMeet={() => {
            setIsLuYuchenFirstMeet(false);
          }}
          onClose={() => setIsLuYuchenModalOpen(false)}
          favorability={luYuchenFavorability}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
          onExecuteOption={(option) => {
            if (!stats) return;
            const effectiveDeltas = option.statDeltas ?? {};
            const { newStats, delta } = applyEffects(stats, effectiveDeltas);
            setStats(newStats);
            setActionDelta(delta);
            setLuYuchenFavorability((prev) => Math.min(100, prev + (option.statDeltas?.favorability ?? 5)));

            const narrationText =
              option.dialogueSequence?.slice().reverse().find((d) => d.speaker === "narration" || d.speaker === "peer")?.content
              || option.description
              || "与陆予忱进行了深入交流。";

            setActionNarrative(narrationText);

            const stubAction: Action = {
              id: "peer_interaction",
              label: option.label,
              emoji: option.icon || "☕",
              description: option.description,
              effects: effectiveDeltas as Action["effects"],
              narratives: [narrationText],
            };
            setChosenAction(stubAction);
            setExecutedNpcOptionIds((prev) => [...prev, option.id]);
            setPhase("action_result");
            setDesktopGameSection("round");
            setTimeout(() => {
              checkAndUnlockAchievements({
                stats: newStats,
                executedNpcOptionIds: [...executedNpcOptionIds, option.id],
              });
            }, 0);
          }}
        />

        {/* 学弟白栩咖啡馆面谈（软萌粘人小狗学弟，带人物立绘与互动对话系统） */}
        <PeerVisitModal
          isOpen={isBaiXuModalOpen}
          characterId="bai_xu"
          isFirstMeet={isBaiXuFirstMeet}
          onCompleteFirstMeet={() => {
            setIsBaiXuFirstMeet(false);
          }}
          onClose={() => setIsBaiXuModalOpen(false)}
          favorability={baiXuFavorability}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
          onExecuteOption={(option) => {
            if (!stats) return;
            const effectiveDeltas = option.statDeltas ?? {};
            const { newStats, delta } = applyEffects(stats, effectiveDeltas);
            setStats(newStats);
            setActionDelta(delta);
            setBaiXuFavorability((prev) => Math.min(100, prev + (option.statDeltas?.favorability ?? 5)));

            const narrationText =
              option.dialogueSequence?.slice().reverse().find((d) => d.speaker === "narration" || d.speaker === "peer")?.content
              || option.description
              || "与白栩进行了深入交流。";

            setActionNarrative(narrationText);

            const stubAction: Action = {
              id: "peer_interaction",
              label: option.label,
              emoji: option.icon || "☕",
              description: option.description,
              effects: effectiveDeltas as Action["effects"],
              narratives: [narrationText],
            };
            setChosenAction(stubAction);
            setExecutedNpcOptionIds((prev) => [...prev, option.id]);
            setPhase("action_result");
            setDesktopGameSection("round");
            setTimeout(() => {
              checkAndUnlockAchievements({
                stats: newStats,
                executedNpcOptionIds: [...executedNpcOptionIds, option.id],
              });
            }, 0);
          }}
        />

        {/* 舍友江淮寝室面谈（健气阳光体育生，带人物立绘与互动对话系统） */}
        <PeerVisitModal
          isOpen={isJiangHuaiModalOpen}
          characterId="jiang_huai"
          isFirstMeet={isJiangHuaiFirstMeet}
          onCompleteFirstMeet={() => {
            setIsJiangHuaiFirstMeet(false);
          }}
          onClose={() => setIsJiangHuaiModalOpen(false)}
          favorability={jiangHuaiFavorability}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
          onExecuteOption={(option) => {
            if (!stats) return;
            const effectiveDeltas = option.statDeltas ?? {};
            const { newStats, delta } = applyEffects(stats, effectiveDeltas);
            setStats(newStats);
            setActionDelta(delta);
            setJiangHuaiFavorability((prev) => Math.min(100, prev + (option.statDeltas?.favorability ?? 5)));

            const narrationText =
              option.dialogueSequence?.slice().reverse().find((d) => d.speaker === "narration" || d.speaker === "peer")?.content
              || option.description
              || "与江淮进行了深入交流。";

            setActionNarrative(narrationText);

            const stubAction: Action = {
              id: "peer_interaction",
              label: option.label,
              emoji: option.icon || "☕",
              description: option.description,
              effects: effectiveDeltas as Action["effects"],
              narratives: [narrationText],
            };
            setChosenAction(stubAction);
            setExecutedNpcOptionIds((prev) => [...prev, option.id]);
            setPhase("action_result");
            setDesktopGameSection("round");
            setTimeout(() => {
              checkAndUnlockAchievements({
                stats: newStats,
                executedNpcOptionIds: [...executedNpcOptionIds, option.id],
              });
            }, 0);
          }}
        />

        {/* 图书馆学长 · 沈清淮 拜访与心动弹窗 */}
        <PeerVisitModal
          isOpen={isShenQinghuaiModalOpen}
          characterId="shen_qinghuai"
          isFirstMeet={isShenQinghuaiFirstMeet}
          onCompleteFirstMeet={() => {
            setIsShenQinghuaiFirstMeet(false);
          }}
          onClose={() => setIsShenQinghuaiModalOpen(false)}
          favorability={shenQinghuaiFavorability}
          partners={partners}
          confessedNpcIds={confessedNpcIds}
          onAcceptConfession={handleAcceptConfession}
          onMarkConfessed={handleMarkConfessed}
          canChooseAction={phase === "action_choice"}
          onExecuteOption={(option) => {
            if (!stats) return;
            const effectiveDeltas = option.statDeltas ?? {};
            const { newStats, delta } = applyEffects(stats, effectiveDeltas);
            setStats(newStats);
            setActionDelta(delta);
            setShenQinghuaiFavorability((prev) => Math.min(100, prev + (option.statDeltas?.favorability ?? 5)));

            const narrationText =
              option.dialogueSequence?.slice().reverse().find((d) => d.speaker === "narration" || d.speaker === "peer")?.content
              || option.description
              || "与沈清淮进行了深入交流。";

            setActionNarrative(narrationText);

            const stubAction: Action = {
              id: "peer_interaction",
              label: option.label,
              emoji: option.icon || "📚",
              description: option.description,
              effects: effectiveDeltas as Action["effects"],
              narratives: [narrationText],
            };
            setChosenAction(stubAction);
            setExecutedNpcOptionIds((prev) => [...prev, option.id]);
            setPhase("action_result");
            setDesktopGameSection("round");
            setTimeout(() => {
              checkAndUnlockAchievements({
                stats: newStats,
                executedNpcOptionIds: [...executedNpcOptionIds, option.id],
              });
            }, 0);
          }}
        />

        {/* 月度财务账单弹窗 */}
        <MonthlyBillModal
          settlement={monthlySettlement}
          onClose={() => setMonthlySettlement(null)}
        />

        {desktopGameSection !== "computer" && phase === "action_result" && chosenAction?.id === "internship" && currentOfferedInternships.length > 0 && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center bg-[#020611]/78 p-3 backdrop-blur-md sm:p-6">
            <section role="dialog" aria-modal="true" aria-labelledby="map-internship-title" className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#c9a84c]/30 bg-[#07101d] shadow-[0_30px_100px_rgba(0,0,0,0.68)]">
              <button
                type="button"
                onClick={() => {
                  setSelectedInternshipIds([]);
                  setInternshipChannel("official");
                  setInternshipApplicationFeedback("");
                  setPhase("action_choice");
                }}
                aria-label="关闭投递界面"
                className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-400 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
                style={{ top: "calc(0.75rem + var(--taptap-top-inset, 0px))" }}
              >
                <X size={16} />
              </button>
              <header className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.08] bg-[radial-gradient(circle_at_top_right,rgba(201,168,76,0.12),transparent_58%)] px-4 py-3 sm:px-5">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.22em] text-[#c9a84c]">Career Center · Internship Radar</p>
                  <h3 id="map-internship-title" className="mt-1 text-xl font-semibold text-white">选择本轮要投递的岗位</h3>
                  <p className="mt-1 text-[12px] text-slate-500">最多投递 3 个岗位，筛选进展将在下一回合发送到求职电脑。</p>
                </div>
                <span className="rounded-full border border-white/10 px-3 py-1 text-[12px] text-slate-400">已选 {selectedInternshipIds.length} / 3</span>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                  {currentOfferedInternships.map((option) => {
                    const selected = selectedInternshipIds.includes(option.id);
                    const fit = getInternshipFitInfo(option, stats);
                    const cardLogo = !IS_TAPTAP_BUILD && option.companyId ? COMPANY_LOGOS[option.companyId] : undefined;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => {
                          setInternshipApplicationFeedback("");
                          setSelectedInternshipIds((previous) => {
                            if (previous.includes(option.id)) return previous.filter((id) => id !== option.id);
                            if (previous.length >= 3) {
                              setInternshipApplicationFeedback("一轮最多投递 3 个岗位，先取消一个已选岗位。");
                              return previous;
                            }
                            return [...previous, option.id];
                          });
                        }}
                        className={`rounded-xl border p-3 text-left transition-all ${selected ? "border-[#c9a84c] bg-[#c9a84c]/12 shadow-[0_0_0_1px_rgba(201,168,76,0.14)]" : "border-blue-300/15 bg-[#0a1224] hover:border-blue-300/30 hover:bg-[#0d172b]"}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2 min-w-0">
                            {cardLogo && (
                              <span className="mt-0.5 shrink-0 flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg bg-white p-0.5 shadow-sm">
                                <img src={cardLogo} alt={option.companyName} className="h-full w-full object-contain" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-[12px] text-slate-500">{option.companyName}</p>
                              <p className="mt-0.5 text-[15px] font-medium text-white leading-tight">{option.title}</p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px]" style={{ color: fit.color, borderColor: `${fit.color}55`, background: `${fit.color}12` }}>{fit.label}</span>
                        </div>
                        <p className="mt-1.5 text-[12px] text-[#dec678]">{option.stipend}</p>
                        <p className="mt-1.5 line-clamp-2 text-[12px] leading-4 text-slate-400">{option.description}</p>
                        <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2"><span className="text-[10px] text-slate-600">{fit.reason}</span><span className={`text-[11px] ${selected ? "text-[#dec678]" : "text-slate-600"}`}>{selected ? "已加入投递" : "选择岗位"}</span></div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3.5">
                  <p className="mb-2 text-[11px] uppercase tracking-[0.18em] text-slate-500">选择投递渠道</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {INTERNSHIP_CHANNELS.map((channel) => {
                      const selected = internshipChannel === channel.id;
                      const unlocked = isChannelUnlocked(channel.id, stats);
                      const bonus = getChannelBonus(channel.id, stats);
                      const lockHint = getChannelLockHint(channel.id, stats);
                      const tierLabel = getChannelTierLabel(channel.id, stats);
                      return (
                        <button
                          key={channel.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => unlocked && setInternshipChannel(channel.id)}
                          className={`rounded-xl border px-3 py-2.5 text-left transition-all ${
                            !unlocked
                              ? "cursor-not-allowed border-white/[0.05] bg-white/[0.01] opacity-60"
                              : selected
                                ? "border-blue-400/50 bg-blue-400/10"
                                : "border-white/[0.08] bg-white/[0.02] hover:border-white/15"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`block text-[12px] font-medium ${!unlocked ? "text-slate-500" : selected ? "text-blue-300" : "text-slate-300"}`}>
                              {!unlocked && "🔒 "}
                              {channel.label}
                            </span>
                            {unlocked && bonus > 0 && (
                              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                bonus >= 15 ? "bg-rose-500/20 text-rose-300"
                                : bonus >= 8 ? "bg-amber-500/20 text-amber-300"
                                : "bg-sky-500/15 text-sky-300"
                              }`}>
                                +{bonus}
                              </span>
                            )}
                          </div>
                          {unlocked ? (
                            <>
                              <span className="mt-1 block text-[10px] leading-4 text-slate-600">{channel.description}</span>
                              {tierLabel && <span className="mt-1 block text-[10px] leading-4 text-slate-500">{tierLabel}</span>}
                            </>
                          ) : (
                            <span className="mt-1 block text-[10px] leading-4 text-rose-400/70">{lockHint}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {internshipApplicationFeedback && <p className="mt-3 rounded-lg border border-[#c9a84c]/15 bg-[#c9a84c]/[0.05] px-3 py-2 text-[11px] text-[#cdb768]">{internshipApplicationFeedback}</p>}
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-3 sm:px-5">
                <p className="text-[11px] text-slate-600">提交后本回合结束，招聘进展不会在地图上直接揭晓。</p>
                <button type="button" onClick={nextRound} className="rounded-xl border border-[#c9a84c]/35 bg-[#c9a84c]/15 px-6 py-3 text-[13px] font-semibold text-[#e3cc7d] transition hover:bg-[#c9a84c]/22">
                  {selectedInternshipIds.length > 0 ? `提交 ${selectedInternshipIds.length} 份申请并结束本回合` : "请先选择要投递的岗位"}
                </button>
              </footer>
            </section>
          </div>
        )}
        {ENABLE_DESKTOP_GAME_SIDEBAR && desktopGameSection === "computer" && (
          <DesktopComputerPreview
            interviews={computerInterviews}
            activeInterviewId={activeInterviewApplicationId}
            onSelectInterview={selectInternshipApplication}
            onAttendInterview={attendInternshipInterview}
            onDeclineInterview={declineInternshipInterview}
            onChoosePreparation={chooseInterviewPreparation}
            onAnswer={answerInternshipInterview}
            onAcceptOffer={acceptInternshipOffer}
            onDeclineOffer={declineInternshipOffer}
            onClose={() => { setDesktopGameSection("map"); setActiveInterviewApplicationId(null); }}
            socialState={syncedSocialState}
            socialMessages={socialMessages}
            socialReplyOptions={getActiveReplyOptions(syncedSocialState, activeSocialNpcId)}
            activeNpcId={activeSocialNpcId}
            professorName={mentorDisplayName(mentor)}
            professorFavorability={socialState.bonds.professor?.favorability ?? stats?.mentorFavorability ?? 30}
            socialUnlockContext={{ semester, round, totalRound: (semester - 1) * 4 + round }}
            socialUnreadCount={socialUnreadCount}
            onSocialReply={handleSocialReply}
            onSocialMarkRead={handleSocialMarkRead}
            onSocialSelectNpc={handleSocialSelectNpc}
            onSocialGreeting={handleSocialGreeting}
            professorAvatar={mentorAvatar(mentor)}
          />
        )}
        {ENABLE_DESKTOP_GAME_SIDEBAR && desktopGameSection === "achievements" && (
          <main className="relative flex-1 h-screen overflow-hidden bg-[#070d1a]">
            <AchievementSidebarTab
              newlyUnlockedIds={currentRunUnlockedAchievements}
              onClose={() => setDesktopGameSection("map")}
            />
          </main>
        )}
        {ENABLE_DESKTOP_GAME_SIDEBAR && desktopGameSection !== "status" && desktopGameSection !== "achievements" && (
          <DecisionStatusRail
            stats={stats}
            mentor={mentor}
            semester={semester}
            round={round}
            totalRound={totalRound}
            progressPct={progressPct}
            phase={phase}
            actionDelta={actionDelta}
            eventDelta={eventDelta}
            tutorialActive={showTutorial && tutorialStep === 2}
            onViewResume={mentor ? () => setResumeMentorId(mentor.id) : undefined}
            balance={financeState.balance}
          />
        )}

        <AchievementToast
          achievement={achievementToastQueue[0] ?? null}
          onDismiss={() => setAchievementToastQueue((prev) => prev.slice(1))}
          onViewGallery={() => {
            setAchievementToastQueue((prev) => prev.slice(1));
            setAchievementAlert(false);
            setDesktopGameSection("achievements");
          }}
        />
        <AIAssistant
          gameContext={{
            character,
            stats,
            mentor,
            semester,
            round,
            totalRound,
            phase,
            pastInternships,
            npcFavorabilities: {
              zhang_yifan: peerFavorability,
              lu_yuchen: luYuchenFavorability,
              bai_xu: baiXuFavorability,
              jiang_huai: jiangHuaiFavorability,
              shen_qinghuai: shenQinghuaiFavorability,
            },
            ending,
          }}
          tutorialActive={showTutorial && tutorialStep === 3}
        />
      </div>
    );
  }

  // ── 研三秋招 4周日程模式
  if (phase === "autumn_recruit" && stats && autumnState) {
    const autumnCompanies: AutumnCompanyInfo[] = COMPANIES.map((c) => {
      const meta = COMPANY_OFFER_META[c.id] ?? { salary: "面议", perks: c.description, level: "中厂" };
      return {
        id: c.id,
        name: c.name,
        category: c.category,
        thresholds: c.thresholds as Record<string, number>,
        description: c.description,
        salary: meta.salary,
        perks: meta.perks,
        level: meta.level,
        logo: IS_TAPTAP_BUILD ? undefined : COMPANY_LOGOS[c.id],
      };
    });

    const autumnStatsSnapshot: AutumnStatsSnapshot = {
      arch: stats.arch,
      logic: stats.logic,
      expression: stats.expression,
      english: stats.english,
      structured: stats.structured,
      stress: stats.stress,
      network: stats.network,
      money: stats.money,
      selfDoubt: stats.selfDoubt,
      ageAnxiety: stats.ageAnxiety,
      mentorFavorability: stats.mentorFavorability,
      dataSense: stats.dataSense ?? 40,
      visualTaste: stats.visualTaste ?? 55,
      writingDepth: stats.writingDepth ?? 45,
      codeBasic: stats.codeBasic ?? 30,
      commercial: stats.commercial ?? 40,
      industryResearch: stats.industryResearch ?? 40,
      negotiation: stats.negotiation ?? 40,
      leadership: stats.leadership ?? 40,
      empathy: stats.empathy ?? 50,
      execution: stats.execution ?? 50,
      fastLearning: stats.fastLearning ?? 50,
      alignment: stats.alignment ?? 50,
      reputation: stats.reputation ?? 45,
      health: stats.health ?? 70,
      riskTolerance: stats.riskTolerance ?? 50,
      aestheticTheory: stats.aestheticTheory ?? 55,
      infoChannels: stats.infoChannels ?? 45,
      thesisScore: stats.thesisScore ?? 60,
    };

    return (
      <AutumnRecruitStage
        state={autumnState}
        stats={autumnStatsSnapshot}
        companies={autumnCompanies}
        offerBuffs={offerBuffs}
        internshipCount={pastInternships.length}
        isSandbox={isAutumnSandbox}
        onUpdate={(nextAutumnState, nextAutumnStats) => {
          setAutumnState(nextAutumnState);
          setStats((prev) =>
            prev
              ? {
                  ...prev,
                  stress: nextAutumnStats.stress,
                  selfDoubt: nextAutumnStats.selfDoubt,
                  ageAnxiety: nextAutumnStats.ageAnxiety,
                  mentorFavorability: nextAutumnStats.mentorFavorability,
                  thesisScore: nextAutumnStats.thesisScore,
                  logic: nextAutumnStats.logic,
                  expression: nextAutumnStats.expression,
                }
              : prev
          );
        }}
        onFinishAutumn={(passedCompanyIds, finalAutumnStats) => {
          setStats((prev) =>
            prev
              ? {
                  ...prev,
                  stress: finalAutumnStats.stress,
                  selfDoubt: finalAutumnStats.selfDoubt,
                  ageAnxiety: finalAutumnStats.ageAnxiety,
                  mentorFavorability: finalAutumnStats.mentorFavorability,
                  thesisScore: finalAutumnStats.thesisScore,
                  logic: finalAutumnStats.logic,
                  expression: finalAutumnStats.expression,
                }
              : prev
          );
          // 不在秋招结束时立刻公布 Offer，保留“终面通过/横向泡池”名单与终面表现分，留到结局前统一开奖
          setAutumnPassedIds(passedCompanyIds);
          setAutumnFinalScores(autumnState ? getFinalPassedScoreMap(autumnState) : {});
          setReceivedOffers(null);
          setAutumnPoolReveals([]);
          setAutumnRevealDone(false);
          setAutumnCompleted(true);
          setAutumnState(null);
          // 沙盒直通模式直接去 Offer 揭晓页，正常流程进入研三·下学期带着悬念收尾
          if (isAutumnSandbox || !character) {
            setPhase("offer_choice");
          } else {
            setSemester(6);
            setRound(1);
            setActionMemory((prev) => resetSemesterActions(prev));
            setDesktopGameSection("map");
            setPhase("action_choice");
          }
        }}
        onReturnHome={() => {
          setAutumnState(null);
          setIsAutumnSandbox(false);
          setPhase("intro");
        }}
      />
    );
  }

  // ── offer 选择页（结局前，让玩家选定具体 offer）
  if (phase === "offer_choice" && stats) {
    if (!receivedOffers) {
      if (autumnPassedIds !== null) {
        // 秋招终面横向泡池正式开奖：逐家结算为「正式 OC」「无 HC」「终面后一直没消息」
        const autumnCompanies: AutumnCompanyInfo[] = COMPANIES.map((c) => {
          const meta = COMPANY_OFFER_META[c.id] ?? { salary: "面议", perks: c.description, level: "中厂" };
          return {
            id: c.id,
            name: c.name,
            category: c.category,
            thresholds: c.thresholds as Record<string, number>,
            description: c.description,
            salary: meta.salary,
            perks: meta.perks,
            level: meta.level,
          };
        });
        const snap: AutumnStatsSnapshot = {
          ...(stats as unknown as AutumnStatsSnapshot),
          dataSense: stats.dataSense ?? 40,
          visualTaste: stats.visualTaste ?? 55,
          writingDepth: stats.writingDepth ?? 45,
          codeBasic: stats.codeBasic ?? 30,
          commercial: stats.commercial ?? 40,
          industryResearch: stats.industryResearch ?? 40,
          negotiation: stats.negotiation ?? 40,
          leadership: stats.leadership ?? 40,
          empathy: stats.empathy ?? 50,
          execution: stats.execution ?? 50,
          fastLearning: stats.fastLearning ?? 50,
          alignment: stats.alignment ?? 50,
          reputation: stats.reputation ?? 45,
          health: stats.health ?? 70,
          riskTolerance: stats.riskTolerance ?? 50,
          aestheticTheory: stats.aestheticTheory ?? 55,
          infoChannels: stats.infoChannels ?? 45,
          thesisScore: stats.thesisScore ?? 60,
        };
        const { offeredIds, reveals } = resolveFinalPoolOutcomes(
          autumnPassedIds,
          autumnCompanies,
          snap,
          offerBuffs,
          pastInternships.length,
          Math.random,
          {
            education: character
              ? {
                  undergradTier: character.undergradTier,
                  masterTier: character.masterTier,
                  isOverseas: character.isOverseas,
                }
              : null,
            internships: pastInternships.map((i) => ({
              id: i.id,
              companyId: i.companyId,
              companyName: i.companyName,
            })),
            finalScoreDeltas: autumnFinalScores,
          }
        );
        const offeredCompanies = offeredIds
          .map((id) => COMPANIES.find((c) => c.id === id))
          .filter((c): c is Company => Boolean(c));
        setAutumnPoolReveals(reveals);
        setReceivedOffers(offeredCompanies);
      } else {
        // 兼容旧存档：沿用原判定
        setReceivedOffers(checkQualifiedCompanies(stats, offerBuffs, pastInternships));
      }
      return null;
    }

    const qualified = receivedOffers;

    // 秋招终面横向开奖仪式动画（未拆封前先展示悬念封缄动画，揭晓薪资与 OC/无HC/没消息）
    if (autumnPoolReveals.length > 0 && !autumnRevealDone) {
      return (
        <AutumnRevealSequence
          reveals={autumnPoolReveals}
          isSandbox={isAutumnSandbox}
          onComplete={() => setAutumnRevealDone(true)}
        />
      );
    }


    const handleConfirmOffer = () => {
      // 增加提示逻辑：如果用户有 offer 但未选择，弹窗或阻止
      if (qualified.length > 0 && !selectedOfferId) {
        // 这里简单做一个 window.confirm 或者直接 toast 提示
        // 考虑到 UI 风格，我们可以在按钮上方显示红字提示，或者直接用 window.confirm
        if (!window.confirm("你目前拥有 Offer 但未选择任何一项，继续将导致【无 Offer 结局】。确定要放弃所有机会吗？")) {
          return;
        }
      }
      const finalEnding = calculateEndingWithOffer(stats, selectedOfferId);
      // === 埋点 ending_reach（正常结局，走 offer 选择）===
      const selectedCompany = selectedOfferId ? COMPANIES.find((c) => c.id === selectedOfferId) : null;
      const selectedReveal = selectedOfferId
        ? autumnPoolReveals.find((r) => r.companyId === selectedOfferId && r.outcome === "offered") ?? null
        : null;
      tracker.track("ending_reach", {
        ending_id: finalEnding.id,
        ending_title: finalEnding.title,
        is_early_ending: false,
        early_trigger_reason: null,
        ending_turn_index: 23,
        is_autumn_sandbox: isAutumnSandbox,
        final_stats: stats,
        offer_name: selectedCompany?.name ?? null,
        offer_id: selectedOfferId,
        offer_category: selectedCompany?.category ?? null,
        offer_level: selectedOfferId ? COMPANY_OFFER_META[selectedOfferId]?.level ?? null : null,
        offer_salary_tier: selectedReveal?.salaryTier ?? null,
        offer_annual_wan: selectedReveal?.annualTotalWan ?? null,
        offer_salary_display:
          selectedReveal?.salary ??
          (selectedOfferId ? COMPANY_OFFER_META[selectedOfferId]?.salary ?? null : null),
        offer_count_total: qualified.length,
        internship_count: internshipApplications.length,
      }, {
        phase: "offer_choice",
        statsSnapshot: stats,
      });
      setEnding(finalEnding);
      setPhase("ending");
      setTimeout(() => {
        checkAndUnlockAchievements({
          ending: finalEnding,
          selectedOfferId,
          receivedOffers: qualified,
        });
      }, 0);
    };

    const offerPageStyle: CSSProperties = {
      ...pageStyle,
      backgroundImage:
        'linear-gradient(rgba(5, 8, 20, 0.74), rgba(5, 8, 20, 0.82)), url("./assets/visuals/backgrounds/game-dashboard-background.webp")',
      backgroundSize: "cover",
      backgroundPosition: "center",
      backgroundRepeat: "no-repeat",
    };

    return (
      <div style={offerPageStyle} className="min-h-screen px-5 py-10 sm:px-8 lg:py-14">
        <div className="mx-auto w-full max-w-6xl">
          <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="mb-3 text-[12px] uppercase tracking-[0.34em]" style={{ color: accent }}>三年结束 · OFFER SELECTION</p>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl" style={{ color: textPrimary }}>选择你的下一站</h1>
              <p className="mt-3 max-w-2xl text-[14px] leading-relaxed" style={{ color: textSecondary }}>
                秋招结果已经揭晓。薪资之外，公司赛道、成长方式和工作节奏同样会改变你的结局。
              </p>
            </div>
            <div className="flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: "rgba(201,168,76,0.07)", border: `1px solid ${border}` }}>
              <BriefcaseBusiness size={20} style={{ color: accent }} />
              <div>
                <p className="text-[11px] uppercase tracking-[0.18em]" style={{ color: textSecondary }}>正式意向书</p>
                <p className="mt-0.5 text-[17px] font-semibold" style={{ color: textPrimary }}>{qualified.length} 份 Offer</p>
              </div>
            </div>
          </div>

          {qualified.length === 0 ? (
            <div className="rounded-3xl px-8 py-14 text-center" style={{ background: card, border: `1px solid ${border}` }}>
              <BriefcaseBusiness size={34} className="mx-auto mb-4 opacity-40" />
              <p className="text-lg" style={{ color: textPrimary }}>本轮没有收到正式 Offer</p>
              <p className="mx-auto mt-3 max-w-xl text-[14px] leading-relaxed" style={{ color: textSecondary }}>
                激烈的竞争让你暂时进入了人才库，但这并不代表故事结束。继续查看属于你的结局。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {qualified.map((c) => {
                const meta = COMPANY_OFFER_META[c.id] ?? { salary: "面议", perks: c.description, level: "中厂" as const };
                const dynReveal = autumnPoolReveals.find((r) => r.companyId === c.id && r.outcome === "offered");
                const displaySalary = dynReveal?.salary ?? meta.salary;
                const tierLabel =
                  dynReveal?.salaryTier === "ssp"
                    ? "👑 SSP"
                    : dynReveal?.salaryTier === "sp"
                    ? "⭐ SP"
                    : dynReveal
                    ? "白菜价"
                    : null;
                const selected = selectedOfferId === c.id;
                const companyAccent = OFFER_CATEGORY_ACCENTS[c.category] ?? accent;
                const logo = IS_TAPTAP_BUILD ? undefined : COMPANY_LOGOS[c.id];
                const perkItems = (dynReveal?.salaryTags && dynReveal.salaryTags.length > 0
                  ? dynReveal.salaryTags
                  : meta.perks.split("·").map((item) => item.trim()).filter(Boolean));
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedOfferId(selected ? null : c.id)}
                    aria-pressed={selected}
                    className="group relative overflow-hidden rounded-xl text-left transition-all duration-200 hover:-translate-y-1"
                    style={{
                      background: selected ? "rgba(201,168,76,0.12)" : "rgba(9,14,30,0.96)",
                      border: selected ? `1px solid ${accent}` : `1px solid ${border}`,
                      boxShadow: selected ? "0 14px 38px rgba(0,0,0,0.34), 0 0 0 1px rgba(201,168,76,0.2)" : "0 9px 24px rgba(0,0,0,0.18)",
                    }}
                  >
                    <span className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-white p-5">
                      <span className="absolute left-3 top-3 z-10 max-w-[70%] truncate rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-sm" style={{ background: "rgba(7,12,27,0.82)", color: companyAccent }}>{c.category}</span>
                      {tierLabel && (
                        <span
                          className="absolute bottom-3 left-3 z-10 rounded-full px-2.5 py-0.5 text-[10px] font-bold shadow-sm"
                          style={{
                            background: dynReveal?.salaryTier === "ssp" ? "#c9a84c" : dynReveal?.salaryTier === "sp" ? "#7c3aed" : "rgba(7,12,27,0.82)",
                            color: dynReveal?.salaryTier === "ssp" ? "#070d1c" : "#ffffff",
                          }}
                        >
                          {tierLabel}
                        </span>
                      )}
                      {selected && <span className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-full bg-[#c9a84c] px-2.5 py-1 text-[10px] font-semibold text-[#07101d] shadow-md"><CheckCircle2 size={12} />已选择</span>}
                      {logo ? (
                        <img src={logo} alt={c.name + "公司图标"} className="h-full w-full scale-105 object-contain transition-transform duration-200 group-hover:scale-110" />
                      ) : (
                        <span className="flex h-24 w-24 items-center justify-center rounded-3xl text-4xl font-bold" style={{ background: `${companyAccent}18`, color: companyAccent }}>{c.name.slice(0, 1)}</span>
                      )}
                    </span>

                    <span className="block p-4">
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate text-[17px] font-semibold" style={{ color: textPrimary }}>{c.name}</span>
                          <span className="mt-1 block truncate text-[11px]" style={{ color: textSecondary }}>{getOfferRole(c.category)}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-[15px] font-semibold" style={{ color: accent }}>{displaySalary}</span>
                          {dynReveal?.extraPackage && (
                            <span className="mt-0.5 block text-[10px] font-medium text-emerald-300">{dynReveal.extraPackage}</span>
                          )}
                        </span>
                      </span>
                      <span className="mt-3 block truncate text-[11px]" style={{ color: textSecondary }}>{c.description}</span>
                      <span className="mt-3 flex flex-wrap gap-1.5 overflow-hidden">
                        {perkItems.slice(0, 3).map((perk) => <span key={perk} className="shrink-0 rounded-md border border-white/[0.07] bg-white/[0.035] px-2 py-1 text-[9px]" style={{ color: textSecondary }}>{perk}</span>)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-8 rounded-2xl p-4 sm:flex sm:items-center sm:justify-between sm:gap-6" style={{ background: "rgba(9,14,30,0.9)", border: `1px solid ${selectedOfferId ? "rgba(201,168,76,0.45)" : border}` }}>
            <div className="mb-4 sm:mb-0">
              {selectedOfferId && qualified.length > 0 ? (
                <><p className="text-[11px] uppercase tracking-[0.18em]" style={{ color: textSecondary }}>当前选择</p><p className="mt-1 text-[16px] font-semibold" style={{ color: accent }}>{qualified.find((c) => c.id === selectedOfferId)?.name} · {getOfferRole(qualified.find((c) => c.id === selectedOfferId)?.category ?? "")}</p></>
              ) : qualified.length > 0 ? (
                <><p className="flex items-center gap-2 text-[14px] text-red-400"><TriangleAlert size={16} />尚未选择 Offer</p><p className="mt-1 text-[12px]" style={{ color: textSecondary }}>直接继续将视为放弃全部机会。</p></>
              ) : (
                <p className="text-[14px]" style={{ color: textSecondary }}>准备查看最终结局。</p>
              )}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => {
                  setIsAutumnSandbox(false);
                  setPhase("intro");
                }}
                className="w-full shrink-0 rounded-xl border border-white/15 px-5 py-3.5 text-[14px] text-slate-300 transition hover:bg-white/10 hover:text-white sm:w-auto"
              >
                返回主页
              </button>
              <button
                type="button"
                onClick={handleConfirmOffer}
                className="w-full shrink-0 rounded-xl px-7 py-3.5 text-[14px] font-semibold transition-all hover:opacity-90 sm:w-auto"
                style={{ background: (!selectedOfferId && qualified.length > 0) ? "rgba(255,255,255,0.1)" : accent, color: (!selectedOfferId && qualified.length > 0) ? textSecondary : "#070d1c" }}
              >
                {(!selectedOfferId && qualified.length > 0) ? "放弃 Offer 并查看结局" : "确认选择，查看结局 →"}
              </button>
            </div>
          </div>

          <AIAssistant gameContext={{ character, stats, mentor, semester, phase, ending }} />
        </div>
      </div>
    );
  }
  // ── 结局页
  if (phase === "ending" && stats) {
    const finalEnding = ending || ENDINGS[0]; // 回退到第一个结局以防万一
    const qualified = receivedOffers || [];
    const selectedCompany = qualified.find((company) => company.id === selectedOfferId);
    const endingBackground = selectedCompany && !IS_TAPTAP_BUILD
      ? COMPANY_ENDING_BACKGROUNDS[selectedCompany.id] ?? ENDING_BACKGROUNDS[finalEnding.id]
      : ENDING_BACKGROUNDS[finalEnding.id];
    const endingPageStyle: CSSProperties = endingBackground ? {
      ...pageStyle,
      backgroundImage: `linear-gradient(180deg, rgba(3,6,16,0.20) 0%, rgba(3,6,16,0.42) 48%, rgba(3,6,16,0.78) 100%), url("${endingBackground}")`,
      backgroundSize: "cover",
      backgroundPosition: "center top",
      backgroundRepeat: "no-repeat",
      backgroundAttachment: "fixed",
    } : pageStyle;
    const shareName = character?.name?.trim() || "未命名同学";
    const shareNameSlotWidth = Math.min(280, Math.max(90, Array.from(shareName).length * 9 + 20));
    const shareText = `${shareName}在《我是一个“建”人》中达成结局「${finalEnding.title}」${selectedCompany ? `，即将入职${selectedCompany.name}` : ""}${finalScore ? `，综合得分 ${finalScore.total}/1000（${finalScore.grade}）` : ""}。`;
    const endingCountMap = new Map(globalDistribution?.endings.map((item) => [item.title, item.count]) ?? []);
    const knownEndingTitles = new Set(ENDINGS.map((item) => item.title));
    const endingDistributionRows = [
      ...ENDINGS.map((item) => ({ title: item.title, count: endingCountMap.get(item.title) ?? 0, color: item.color })),
      ...(globalDistribution?.endings ?? [])
        .filter((item) => !knownEndingTitles.has(item.title))
        .map((item) => ({ title: item.title, count: item.count, color: "#94a3b8" })),
    ].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
    const offerCountMap = new Map(globalDistribution?.offers.map((item) => [item.name, item.count]) ?? []);
    const knownOfferNames = new Set(COMPANIES.map((company) => company.name));
    const offerLevelOrder = ["大厂", "游戏", "中厂", "咨询", "投行", "车企", "外企", "小厂", "传统", "其他"];
    const offerLevelAccents: Record<string, string> = {
      大厂: "#5b8cff", 游戏: "#a855f7", 外企: "#72c7d8", 咨询: "#c9a84c", 投行: "#d8bd69", 车企: "#70c998",
      中厂: "#a78bfa", 小厂: "#f59e5b", 传统: "#94a3b8", 其他: "#64748b",
    };
    const totalOfferCount = (globalDistribution?.offers ?? []).reduce((sum, item) => sum + item.count, 0);
    const offerLevelRows = offerLevelOrder.map((level) => {
      const knownCompanies = COMPANIES
        .filter((company) => (COMPANY_OFFER_META[company.id]?.level ?? "其他") === level)
        .map((company) => ({ name: company.name, count: offerCountMap.get(company.name) ?? 0 }));
      const unknownCompanies = level === "其他"
        ? (globalDistribution?.offers ?? []).filter((item) => !knownOfferNames.has(item.name))
        : [];
      const companies = [...knownCompanies, ...unknownCompanies]
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      return {
        level,
        color: offerLevelAccents[level],
        count: companies.reduce((sum, company) => sum + company.count, 0),
        companies,
      };
    }).filter((item) => item.count > 0);

    const toggleGlobalDistribution = () => {
      const nextOpen = !isDistributionOpen;
      setIsDistributionOpen(nextOpen);
      if (nextOpen && !globalDistribution && !distributionLoading) void loadGlobalDistribution();
    };

    const toggleOfferLevel = (level: string) => {
      setExpandedOfferLevels((previous) => {
        const next = new Set(previous);
        if (next.has(level)) next.delete(level);
        else next.add(level);
        return next;
      });
    };

    const handleShareEnding = async () => {
      const exportNode = endingExportRef.current;
      if (!exportNode || isExportingEnding) return;

      setIsExportingEnding(true);
      setShareFeedback("正在生成结局长图…");

      try {
        exportNode.querySelectorAll<HTMLButtonElement>("[data-cancel-internship-edit]").forEach((button) => button.click());
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        await document.fonts.ready;

        const { toPng } = await import("html-to-image");
        const currentExportNode = endingExportRef.current;
        if (!currentExportNode) throw new Error("结局内容暂时不可用");

        const exportStyle: Partial<CSSStyleDeclaration> = endingBackground ? {
          backgroundColor: "#050814",
          backgroundImage: `linear-gradient(180deg, rgba(3,6,16,0.20) 0%, rgba(3,6,16,0.42) 48%, rgba(3,6,16,0.78) 100%), url("${endingBackground}")`,
          backgroundSize: "cover",
          backgroundPosition: "center top",
          backgroundRepeat: "no-repeat",
        } : {
          background: bg,
        };

        const exportImages = Array.from(currentExportNode.querySelectorAll("img"));
        await Promise.all(exportImages.map((image) => (
          image.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                image.addEventListener("load", () => resolve(), { once: true });
                image.addEventListener("error", () => resolve(), { once: true });
              })
        )));

        const exportPadding = 32;
        const exportWidth = currentExportNode.scrollWidth + exportPadding * 2;
        const exportHeight = currentExportNode.scrollHeight + exportPadding * 2;
        const exportNodeBounds = currentExportNode.getBoundingClientRect();
        const exportNameSlots = Array.from(
          currentExportNode.querySelectorAll<HTMLElement>("[data-export-name-slot]"),
        ).map((slot) => {
          const bounds = slot.getBoundingClientRect();
          return {
            kind: slot.dataset.exportNameSlot === "header" ? "header" : "record",
            left: bounds.left - exportNodeBounds.left + exportPadding,
            top: bounds.top - exportNodeBounds.top + exportPadding,
            width: bounds.width,
            height: bounds.height,
          };
        });
        const capturedDataUrl = await toPng(currentExportNode, {
          cacheBust: true,
          pixelRatio: 2,
          width: exportWidth,
          height: exportHeight,
          backgroundColor: "#050814",
          skipFonts: true,
          filter: (node) => !(node instanceof HTMLElement && node.dataset.exportHidden === "true"),
          style: {
            ...exportStyle,
            boxSizing: "border-box",
            width: `${exportWidth}px`,
            height: `${exportHeight}px`,
            maxWidth: "none",
            margin: "0",
            padding: `${exportPadding}px`,
          },
        });

        // 姓名不进入 DOM 截图，避免浏览器隐私层对用户输入区域打码；
        // 截图完成后再直接绘制到最终 PNG 像素上。
        const capturedImage = new Image();
        await new Promise<void>((resolve, reject) => {
          capturedImage.addEventListener("load", () => resolve(), { once: true });
          capturedImage.addEventListener("error", () => reject(new Error("结局底图加载失败")), { once: true });
          capturedImage.src = capturedDataUrl;
        });
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = capturedImage.naturalWidth;
        exportCanvas.height = capturedImage.naturalHeight;
        const exportContext = exportCanvas.getContext("2d");
        if (!exportContext) throw new Error("无法创建结局图片画布");
        exportContext.drawImage(capturedImage, 0, 0);
        const exportScale = capturedImage.naturalWidth / exportWidth;
        exportContext.fillStyle = textPrimary;
        exportContext.textAlign = "center";
        exportContext.textBaseline = "middle";
        exportNameSlots.forEach((slot) => {
          const fontSize = slot.kind === "header" ? 14 : 24;
          const fontWeight = slot.kind === "header" ? 600 : 700;
          exportContext.font = `${fontWeight} ${fontSize * exportScale}px Arial, "Microsoft YaHei", sans-serif`;
          exportContext.fillText(
            shareName,
            (slot.left + slot.width / 2) * exportScale,
            (slot.top + slot.height / 2) * exportScale,
            slot.width * exportScale,
          );
        });
        const dataUrl = exportCanvas.toDataURL("image/png");
        const imageBlob = await (await fetch(dataUrl)).blob();
        const fileName = `${finalEnding.title}-结局长图.png`;
        const imageFile = new File([imageBlob], fileName, { type: "image/png" });

        const shouldUseNativeShare = window.matchMedia("(pointer: coarse)").matches;
        if (
          shouldUseNativeShare &&
          typeof navigator.share === "function" &&
          typeof navigator.canShare === "function" &&
          navigator.canShare({ files: [imageFile] })
        ) {
          await navigator.share({
            title: "我是一个“建”人｜我的结局",
            text: shareText,
            files: [imageFile],
          });
          setShareFeedback("结局长图已分享");
          return;
        }

        const downloadLink = document.createElement("a");
        downloadLink.href = dataUrl;
        downloadLink.download = fileName;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        setShareFeedback("结局长图已下载，可以直接发送给朋友");
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          setShareFeedback("已取消分享，长图未发送");
          return;
        }
        console.error("生成结局长图失败", error);
        setShareFeedback("长图生成失败，请稍后重试");
      } finally {
        setIsExportingEnding(false);
      }
    };


    return (
      <div style={endingPageStyle} className="flex flex-col items-center min-h-screen px-6 py-16">
        <LocalSaveSettings
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          slots={localSaveSlots}
          feedback={localSaveFeedback}
          canSave={phase !== "intro"}
          onSave={saveLocalGame}
          onLoad={loadLocalGame}
          onDelete={deleteLocalSave}
          onRestart={resetGame}
        />
        <div className="max-w-2xl w-full">
          {isResumeOpen && character && (
            <ResumeView
              character={character}
              stats={stats}
              pastInternships={pastInternships}
              onUpdateInternshipDetails={updateInternshipDetails}
              onClose={() => setIsResumeOpen(false)}
            />
          )}
          <div ref={endingExportRef} data-ending-export="true">
          <div
            className="mb-4 text-[13px] uppercase tracking-[0.3em]"
            style={{ color: textSecondary, fontFamily: "Arial, 'Microsoft YaHei', sans-serif" }}
          >
            三年结束 · {isExportingEnding ? (
              <span
                data-export-name-slot="header"
                aria-hidden="true"
                className="mx-1 inline-block h-5 align-middle"
                style={{ width: `${shareNameSlotWidth}px` }}
              />
            ) : (
              <span style={{ color: textPrimary, fontWeight: 600 }}>{shareName}</span>
            )} 的最终结局
          </div>

          {/* 结局卡 */}
          <div
            className="rounded-2xl p-8 mb-8"
            style={{ background: `linear-gradient(145deg, ${finalEnding.color}12, rgba(5,8,20,0.86))`, border: `1px solid ${finalEnding.color}38`, backdropFilter: "blur(16px)", boxShadow: "0 22px 70px rgba(0,0,0,0.28)" }}
          >
            <div
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg mb-4 text-[12px] tracking-widest uppercase"
              style={{ background: `${finalEnding.color}15`, color: finalEnding.color }}
            >
              <BookOpen size={11} /> 你的结局
            </div>
            <h1
              className="text-4xl mb-2"
              style={{ color: finalEnding.color, fontFamily: "'Playfair Display', 'Noto Serif SC', serif" }}
            >
              {finalEnding.title}
            </h1>
            <p className="text-[15px] mb-6" style={{ color: textSecondary }}>
              {finalEnding.subtitle}
            </p>
            
            {/* 动态显示获得的 Offer 公司名称 */}
            {selectedOfferId && qualified.find(c => c.id === selectedOfferId) && (
              <div className="mb-6 p-4 rounded-xl flex items-center gap-3" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
                <span className="text-[24px]">🎉</span>
                <div>
                  <p className="text-[12px] opacity-60 mb-0.5">即将入职</p>
                  <p className="text-[18px] font-bold text-white font-serif">
                    {qualified.find(c => c.id === selectedOfferId)?.name}
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-3">
              {finalEnding.description.split("\n\n").map((p, i) => (
                <p key={i} className="text-[15px] leading-relaxed" style={{ color: "rgba(210,225,255,0.8)", fontFamily: "'Noto Serif SC', serif" }}>
                  {p}
                </p>
              ))}
            </div>

            {/* 全服统计 */}
            {globalEndingStats && globalEndingStats.total > 0 && (
               <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-[12px]" style={{ color: textSecondary }}>
                 <span>全服达成次数：{globalEndingStats.sameEndingCount}</span>
                 <span>全服占比：{((globalEndingStats.sameEndingCount / globalEndingStats.total) * 100).toFixed(1)}%</span>
               </div>
            )}
          </div>

          {finalScore && (
            <section
              className="mb-8 overflow-hidden rounded-2xl"
              style={{ background: "linear-gradient(145deg, rgba(201,168,76,0.12), rgba(5,8,20,0.9))", border: "1px solid rgba(201,168,76,0.32)", boxShadow: "0 20px 60px rgba(0,0,0,0.24)" }}
            >
              <div className="grid gap-6 p-6 sm:grid-cols-[0.85fr_1.15fr] sm:p-7">
                <div className="flex flex-col justify-between">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.24em] text-[#c9a84c]">FINAL SCORE · 综合评分</p>
                    <div className="mt-4 flex items-end gap-3">
                      <span className="text-6xl font-semibold leading-none text-white">{finalScore.total}</span>
                      <span className="pb-1 text-[14px] text-slate-500">/ 1000</span>
                    </div>
                    <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#c9a84c]/25 bg-[#c9a84c]/10 px-3 py-1.5">
                      <span className="text-[15px] font-bold text-[#f0d67d]">{finalScore.grade}</span>
                      <span className="text-[12px] text-slate-300">· {finalScore.title}</span>
                    </div>
                  </div>
                  <div className="mt-6 text-[12px] leading-6 text-slate-400">
                    {playerRanking ? (
                      <>
                        <p>全服排名 <span className="font-semibold text-slate-100">第 {playerRanking.rank.toLocaleString()} / {playerRanking.totalPlayers.toLocaleString()}</span></p>
                        <p>超过 <span className="font-semibold text-[#dec678]">{playerRanking.percentile.toFixed(1)}%</span> 的玩家</p>
                        {playerRanking.routeRank && <p>路线排名 <span className="text-slate-200">第 {playerRanking.routeRank.toLocaleString()}</span></p>}
                      </>
                    ) : rankingPending ? (
                      <p className="flex items-center gap-2"><RefreshCw size={12} className="animate-spin" />正在核验成绩与计算排名…</p>
                    ) : (
                      <p>本地评分已完成；全服排名将在排行榜服务连接后显示。</p>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {([
                    ["职业结果", finalScore.breakdown.career, 320, "Offer价值与岗位匹配"],
                    ["能力成长", finalScore.breakdown.ability, 260, "最终能力与三年成长"],
                    ["毕业论文", finalScore.breakdown.thesis, 180, "论文分段评价"],
                    ["生存状态", finalScore.breakdown.survival, 140, "身心、导师与资源"],
                    ["生涯经历", finalScore.breakdown.experience, 100, "实习、成就与完成度"],
                  ] as const).map(([label, value, max, description]) => (
                    <div key={label} className="rounded-xl border border-white/[0.06] bg-black/15 px-3.5 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0"><span className="text-[13px] font-medium text-slate-200">{label}</span><span className="ml-2 hidden text-[10px] text-slate-600 sm:inline">{description}</span></div>
                        <span className="shrink-0 font-mono text-[13px] text-[#e3cb7e]">{Math.round(value)} / {max}</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <div className="h-full rounded-full bg-gradient-to-r from-[#8f742e] to-[#e0c66e]" style={{ width: `${Math.min(100, value / max * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                  {finalScore.breakdown.earlyEndingMultiplier < 1 && (
                    <p className="rounded-lg border border-amber-400/15 bg-amber-400/[0.06] px-3 py-2 text-[11px] text-amber-200/75">
                      提前结局折算：基础 {Math.round(finalScore.breakdown.rawTotal)} 分 × {finalScore.breakdown.earlyEndingMultiplier.toFixed(2)}
                    </p>
                  )}
                </div>
              </div>
              <div className="border-t border-white/[0.06] px-6 py-3 text-[9px] uppercase tracking-[0.18em] text-slate-600">
                SCORE V{finalScore.scoreVersion} · {finalScore.seasonId}
              </div>
            </section>
          )}

          {/* ── 荣誉徽章墙 · 中大院发疯勋章展柜 ── */}
          <BadgeWallShowcase
            currentRunUnlockedIds={currentRunUnlockedAchievements}
            isExporting={isExportingEnding}
          />

          {/* ── 生涯履历（整合了属性、教育、实习） ── */}
          <div className="rounded-2xl p-6 mb-8" style={{ background: card, border: `1px solid ${border}` }}>
            <p className="text-[13px] tracking-[0.2em] uppercase mb-2 text-center" style={{ color: accent }}>
              GRADUATE RECORD · 生涯履历
            </p>
            <div
              className="mb-6 flex min-h-9 items-center justify-center text-center text-[24px] font-semibold"
              style={{ color: textPrimary, fontFamily: "Arial, 'Microsoft YaHei', sans-serif" }}
            >
              {isExportingEnding ? (
                <span
                  data-export-name-slot="record"
                  aria-hidden="true"
                  className="inline-block h-9"
                  style={{ width: `${shareNameSlotWidth * 2}px`, maxWidth: "100%" }}
                />
              ) : (
                shareName
              )}
            </div>

            {/* 1. 教育背景 */}
            <div className="mb-8 pb-8 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              <p className="text-[12px] tracking-widest uppercase mb-4" style={{ color: textSecondary }}>教育背景</p>
              <div className="flex flex-col sm:flex-row gap-8">
                <div>
                  <p className="text-[13px] mb-1.5" style={{ color: textSecondary }}>本科</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[16px] leading-tight">{character?.undergradSchool ?? "东南大学"}</span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded leading-none shrink-0" style={{ background: `${TIER_COLORS[character?.undergradTier ?? 4]}20`, color: TIER_COLORS[character?.undergradTier ?? 4] }}>
                      {TIER_LABELS[character?.undergradTier ?? 4]}
                    </span>
                  </div>
                </div>
                <div>
                  <p className="text-[13px] mb-1.5" style={{ color: textSecondary }}>硕士</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[16px] leading-tight">{character?.masterSchool ?? "东南大学"}</span>
                    {character?.isOverseas ? (
                      <span className="text-[11px] px-1.5 py-0.5 rounded leading-none shrink-0" style={{ background: "#4a9eff20", color: "#4a9eff" }}>海外留学</span>
                    ) : (
                      <span className="text-[11px] px-1.5 py-0.5 rounded leading-none shrink-0" style={{ background: `${TIER_COLORS[character?.masterTier ?? 4]}20`, color: TIER_COLORS[character?.masterTier ?? 4] }}>
                        {TIER_LABELS[character?.masterTier ?? 4]}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. 毕业论文估分（独立卡片） */}
            <div className="mb-8 pb-8 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              <p className="text-[12px] tracking-widest uppercase mb-4" style={{ color: textSecondary }}>毕业论文</p>
              {(() => {
                const ts = stats.thesisScore ?? 0;
                const tg = calcThesisGrade(ts);
                return (
                  <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                    <div>
                      <p className="text-[11px] mb-1" style={{ color: textSecondary }}>盲审评分</p>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[36px] font-bold leading-none" style={{ color: tg.color, fontFamily: "'Noto Serif SC', serif" }}>{ts}</span>
                        <span className="text-[14px]" style={{ color: textSecondary }}>/100</span>
                      </div>
                    </div>
                    <div className="flex-1 min-w-[180px]">
                      <div className="flex items-baseline justify-between mb-1.5">
                        <span className="text-[14px] font-semibold" style={{ color: tg.color }}>{tg.label}</span>
                        <span className="text-[11px]" style={{ color: tg.canGraduate ? "#52c41a" : "#f5222d" }}>
                          {tg.canGraduate ? "✓ 达到毕业要求" : "✗ 未达毕业线"}
                        </span>
                      </div>
                      <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.06)" }}>
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, ts)}%`, background: tg.color }} />
                      </div>
                      <p className="text-[11px] mt-2 leading-relaxed" style={{ color: textSecondary }}>{tg.description}</p>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 3. 最终属性 —— 完整 24 项分组（紧凑行式，横向分栏） */}
            <div className="mb-8 pb-8 border-b" style={{ borderColor: "rgba(255,255,255,0.05)" }}>
              <p className="text-[12px] tracking-widest uppercase mb-4" style={{ color: textSecondary }}>最终属性</p>
              {([
                { title: "核心能力", keys: ["arch", "logic", "expression", "english", "structured", "stress", "network", "money", "selfDoubt", "ageAnxiety", "mentorFavorability"] as StatKey[] },
                { title: "扩展硬技能", keys: ["dataSense", "codeBasic", "visualTaste", "writingDepth", "aestheticTheory", "commercial", "industryResearch"] as StatKey[] },
                { title: "扩展软实力", keys: ["negotiation", "leadership", "empathy", "execution", "fastLearning", "alignment"] as StatKey[] },
                { title: "状态与资源", keys: ["health", "riskTolerance", "reputation", "infoChannels"] as StatKey[] },
              ]).map((group) => (
                <div key={group.title} className="mb-4 last:mb-0">
                  <p className="text-[11px] mb-1.5 font-medium" style={{ color: textSecondary }}>{group.title}</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 divide-y divide-white/[.05] text-[12px]">
                    {group.keys.map((k) => {
                      const meta = STAT_META[k];
                      const raw = stats[k] as number;
                      const display = meta.yuanScale ? formatYuan(raw) : Math.round(raw).toString();
                      // 四档配色：负向属性反向计算
                      const normalized = meta.positive ? raw : 100 - raw;
                      const gradeColor = normalized >= 80 ? "#16a34a"
                        : normalized >= 60 ? "#84cc16"
                        : normalized >= 30 ? "#facc15"
                        : "#ef4444";
                      const gradeLabel = normalized >= 80 ? "卓越"
                        : normalized >= 60 ? "良好"
                        : normalized >= 30 ? "待提升"
                        : "风险";
                      const gradeDesc = normalized >= 80 ? "行业顶尖水平"
                        : normalized >= 60 ? "稳健进阶阶段"
                        : normalized >= 30 ? "蓄力成长期，仍需打磨"
                        : "亟需加强，存在明显短板";
                      return (
                        <div
                          key={k}
                          className="group relative py-1.5 px-1 -mx-1 transition-colors hover:bg-white/[.03] rounded"
                        >
                          <div className="flex justify-between items-baseline gap-2 mb-0.5">
                            <span className="text-slate-400 truncate text-[13px]">{meta.label}</span>
                            <span
                              className="font-mono font-bold text-[14px] shrink-0 cursor-default transition-transform group-hover:scale-110 origin-right duration-150"
                              style={{ color: gradeColor, display: "inline-block" }}
                            >
                              {display}
                            </span>
                          </div>
                          {/* 迷你横向柱状图 —— 纯装饰，不参与任何逻辑 */}
                          <div className="h-[3px] rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.05)" }}>
                            <div
                              className="h-full rounded-full transition-all duration-500 ease-out"
                              style={{
                                width: `${Math.min(100, Math.max(0, normalized))}%`,
                                background: gradeColor,
                                opacity: 0.85,
                              }}
                            />
                          </div>
                          {/* 纯装饰性悬浮卡 —— 不影响任何逻辑 */}
                          <div
                            className="pointer-events-none absolute right-0 top-full z-10 mt-1 w-max max-w-[200px] translate-y-1 rounded-md border border-white/10 bg-[#0a0f1f]/95 px-2.5 py-1.5 text-left opacity-0 shadow-xl backdrop-blur transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100"
                          >
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <span className="h-1.5 w-1.5 rounded-full" style={{ background: gradeColor }} />
                              <span className="text-[11px] font-semibold" style={{ color: gradeColor }}>{gradeLabel}</span>
                            </div>
                            <p className="text-[10px] leading-snug text-slate-400">{gradeDesc}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* 4. 实习经历 */}
            <div>
              <p className="text-[12px] tracking-widest uppercase mb-4" style={{ color: textSecondary }}>实习经历</p>
              {pastInternships.length === 0 ? (
                <div className="py-4 text-center rounded-lg" style={{ background: "rgba(255,255,255,0.02)" }}>
                  <p className="text-[13px] opacity-50">无实习经历</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {[...pastInternships].reverse().map((internship, idx) => (
                    <div key={`${internship.id}-${idx}`} className="flex flex-col gap-2">
                      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-1">
                        <div>
                          <h4 className="text-[15px] text-white font-medium">{internship.companyName}</h4>
                          <p className="text-[13px]" style={{ color: textSecondary }}>{internship.title}</p>
                        </div>
                        <span className="text-[12px] tabular-nums mt-1 sm:mt-0" style={{ color: accent }}>
                          {internship.stipend.split(' · ')[0]}
                        </span>
                      </div>
                      <EditableInternshipDetails internship={internship} onSave={updateInternshipDetails} />

                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {isExportingEnding && (
            <div
              className="mt-8 flex items-center justify-between gap-6 rounded-2xl p-6"
              style={{ background: "rgba(5,8,20,0.9)", border: "1px solid rgba(201,168,76,0.32)" }}
            >
              <div className="min-w-0">
                <p className="text-[11px] tracking-[0.24em]" style={{ color: accent }}>ARCH CAREER SIMULATOR</p>
                <p className="mt-2 text-[22px] font-semibold" style={{ color: textPrimary, fontFamily: "'Noto Serif SC', serif" }}>扫码开启你的建筑转行人生</p>
                <p className="mt-2 text-[13px] leading-relaxed" style={{ color: textSecondary }}>进入《我是一个“建”人》，看看三年后的你会走向哪一种结局。</p>
              </div>
              <div className="shrink-0 rounded-xl bg-white p-2">
                <img src="./assets/visuals/share/game-qr.webp" alt="游戏二维码" className="h-28 w-28" />
              </div>
            </div>
          )}
          </div>

          <section
            data-export-hidden="true"
            className="mb-8 overflow-hidden rounded-2xl"
            style={{ background: "rgba(5,10,24,0.92)", border: `1px solid ${border}`, backdropFilter: "blur(14px)" }}
          >
            <button
              type="button"
              onClick={toggleGlobalDistribution}
              aria-expanded={isDistributionOpen}
              aria-controls="global-ending-distribution"
              className="flex w-full items-center gap-4 p-5 text-left outline-none transition-colors hover:bg-white/[0.035] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9a84c]/50"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#c9a84c]/20 bg-[#c9a84c]/10 text-[#dec678]">
                <TrendingUp size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold text-slate-100">查看全部结局与 Offer 分布</span>
                <span className="mt-1 block text-[11px] text-slate-500">基于全服已提交的通关记录 · 不会进入分享图</span>
              </span>
              <ChevronDown className={`shrink-0 text-slate-500 transition-transform duration-200 ${isDistributionOpen ? "rotate-180" : ""}`} size={18} />
            </button>

            {isDistributionOpen && (
              <div id="global-ending-distribution" className="border-t border-white/10 p-5">
                {distributionLoading && (
                  <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-slate-400">
                    <RefreshCw size={15} className="animate-spin" />正在读取全服统计…
                  </div>
                )}
                {distributionError && !distributionLoading && (
                  <div className="rounded-xl border border-red-400/15 bg-red-400/[0.06] p-4 text-center">
                    <p className="text-[13px] text-red-300">{distributionError}</p>
                    <button type="button" onClick={() => { setGlobalDistribution(null); void loadGlobalDistribution(); }} className="mt-3 rounded-lg border border-red-300/20 px-3 py-1.5 text-[12px] text-red-200 hover:bg-red-300/10">重新加载</button>
                  </div>
                )}
                {globalDistribution && !distributionLoading && (
                  <div className="space-y-8">
                    <div>
                      <div className="mb-4 flex items-end justify-between gap-4">
                        <div><p className="text-[11px] uppercase tracking-[0.2em] text-[#c9a84c]">ENDING ATLAS</p><h3 className="mt-1 text-[17px] font-semibold text-slate-100">全部结局达成占比</h3></div>
                        <span className="text-[11px] tabular-nums text-slate-500">{globalDistribution.total} 次通关</span>
                      </div>
                      <div className="space-y-3">
                        {endingDistributionRows.map((item) => {
                          const percentage = globalDistribution.total > 0 ? item.count / globalDistribution.total * 100 : 0;
                          const current = item.title === finalEnding.title;
                          return (
                            <div key={item.title} className={`rounded-lg px-3 py-2.5 ${current ? "bg-white/[0.055] ring-1 ring-inset ring-white/10" : ""}`}>
                              <div className="mb-1.5 flex items-center gap-2 text-[12px]">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
                                <span className={current ? "font-semibold text-slate-100" : "text-slate-300"}>{item.title}</span>
                                {current && <span className="rounded bg-[#c9a84c]/10 px-1.5 py-0.5 text-[9px] text-[#dec678]">你的结局</span>}
                                <span className="ml-auto tabular-nums text-slate-500">{item.count} 次 · {percentage.toFixed(1)}%</span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(percentage > 0 ? 0.8 : 0, percentage)}%`, background: item.color }} /></div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="border-t border-white/10 pt-7">
                      <div className="mb-4 flex items-end justify-between gap-4">
                        <div><p className="text-[11px] uppercase tracking-[0.2em] text-[#c9a84c]">OFFER DESTINATIONS</p><h3 className="mt-1 text-[17px] font-semibold text-slate-100">Offer 类别与公司占比</h3></div>
                        <span className="text-[11px] tabular-nums text-slate-500">{totalOfferCount} 份 Offer</span>
                      </div>
                      {totalOfferCount > 0 ? (
                        <div className="grid items-start gap-3 xl:grid-cols-2">
                          {offerLevelRows.map((group) => {
                            const levelOpen = expandedOfferLevels.has(group.level);
                            const categoryPercentage = group.count / totalOfferCount * 100;
                            return (
                              <div key={group.level} className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.02]">
                                <button type="button" onClick={() => toggleOfferLevel(group.level)} aria-expanded={levelOpen} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.035]">
                                  <span className="h-2 w-2 rounded-full" style={{ background: group.color }} />
                                  <span className="text-[13px] font-medium text-slate-200">{group.level}</span>
                                  <span className="ml-auto text-[11px] tabular-nums text-slate-500">{group.count} 份 · {categoryPercentage.toFixed(1)}% 的 Offer</span>
                                  <ChevronDown size={14} className={`text-slate-600 transition-transform ${levelOpen ? "rotate-180" : ""}`} />
                                </button>
                                {levelOpen && (
                                  <div className="space-y-2 border-t border-white/[0.07] px-4 py-3">
                                    {group.companies.map((company) => {
                                      const withinCategory = group.count > 0 ? company.count / group.count * 100 : 0;
                                      const overall = globalDistribution.total > 0 ? company.count / globalDistribution.total * 100 : 0;
                                      return (
                                        <div key={company.name} className="border-b border-white/[0.045] pb-2.5 text-[11px] last:border-0 last:pb-0">
                                          <div className="mb-1.5 flex min-w-0 items-center gap-3">
                                            <span className={`min-w-0 flex-1 truncate ${company.name === selectedCompany?.name ? "font-semibold text-[#dec678]" : "text-slate-400"}`} title={company.name}>
                                              {company.name}
                                            </span>
                                            <span className="shrink-0 tabular-nums text-slate-500">{company.count} 份</span>
                                          </div>
                                          <div className="flex min-w-0 items-center gap-3">
                                            <div className="h-1.5 min-w-12 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                                              <div className="h-full rounded-full" style={{ width: `${withinCategory}%`, background: group.color }} />
                                            </div>
                                            <span className="shrink-0 whitespace-nowrap tabular-nums text-slate-500">
                                              类内 {withinCategory.toFixed(1)}% · 全服 {overall.toFixed(1)}%
                                            </span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[13px] text-slate-500">尚无 Offer 去向数据</p>
                      )}
                    </div>
                    <p className="text-[10px] leading-relaxed text-slate-600">占比按已提交的通关记录计算；公司“类内占比”以该类别全部 Offer 为分母，“全服占比”以全部通关次数为分母。</p>
                  </div>
                )}
              </div>
            )}
          </section>

          <section
            data-export-hidden="true"
            className="mb-8 overflow-hidden rounded-2xl"
            style={{ background: "rgba(5,10,24,0.92)", border: `1px solid ${border}`, backdropFilter: "blur(14px)" }}
          >
            <button
              type="button"
              onClick={() => setIsLeaderboardOpen((open) => !open)}
              aria-expanded={isLeaderboardOpen}
              className="flex w-full items-center gap-4 p-5 text-left outline-none transition-colors hover:bg-white/[0.035]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#c9a84c]/20 bg-[#c9a84c]/10 text-[#dec678]">🏆</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold text-slate-100">全服排行榜</span>
                <span className="mt-1 block text-[11px] text-slate-500">每位玩家每赛季仅保留最高分 · 服务端重算</span>
              </span>
              <ChevronDown size={18} className={`text-slate-500 transition-transform ${isLeaderboardOpen ? "rotate-180" : ""}`} />
            </button>
            {isLeaderboardOpen && (
              <div className="border-t border-white/10 p-5">
                <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl bg-white/[0.025] p-1.5">
                  {([
                    ["overall", "综合总榜"],
                    ["route", selectedOfferId ? `${COMPANY_OFFER_META[selectedOfferId]?.level ?? "当前"}路线` : "路线榜"],
                    ["growth", "逆袭榜"],
                  ] as const).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setLeaderboardBoard(id)} disabled={id === "route" && !selectedOfferId} className={`rounded-lg px-2 py-2 text-[11px] transition ${leaderboardBoard === id ? "bg-[#c9a84c]/15 text-[#e2ca7a]" : "text-slate-500 hover:text-slate-300 disabled:opacity-35"}`}>{label}</button>
                  ))}
                </div>
                {leaderboardLoading ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-[13px] text-slate-400"><RefreshCw size={15} className="animate-spin" />正在计算榜单…</div>
                ) : leaderboardError ? (
                  <div className="rounded-xl border border-amber-400/15 bg-amber-400/[0.05] p-4 text-center text-[12px] text-amber-100/70">{leaderboardError}</div>
                ) : leaderboardRows.length === 0 ? (
                  <p className="py-8 text-center text-[13px] text-slate-500">本赛季还没有有效成绩</p>
                ) : (
                  <div>
                    <div className="mb-2 flex justify-between px-3 text-[10px] uppercase tracking-[0.15em] text-slate-600"><span>{leaderboardTotal.toLocaleString()} 位有效玩家</span><span>{leaderboardBoard === "growth" ? "成长分" : "综合分"}</span></div>
                    <div className="max-h-[520px] space-y-1.5 overflow-y-auto pr-1">
                      {leaderboardRows.map((row) => (
                        <div key={`${row.rank}-${row.displayName}`} className="grid grid-cols-[42px_1fr_auto] items-center gap-3 rounded-xl border border-white/[0.055] bg-white/[0.022] px-3 py-3">
                          <span className={`font-mono text-[13px] ${row.rank <= 3 ? "font-bold text-[#dec678]" : "text-slate-600"}`}>#{row.rank}</span>
                          <span className="min-w-0"><span className="flex items-center gap-2 truncate text-[13px] text-slate-200">{row.displayName}{row.isEstimated && <span className="shrink-0 rounded bg-slate-500/10 px-1.5 py-0.5 text-[8px] text-slate-500">历史估算</span>}</span><span className="mt-0.5 block truncate text-[10px] text-slate-600">{row.offerName || row.endingTitle || "未公开去向"}</span></span>
                          <span className="font-mono text-[14px] font-semibold text-slate-100">{Math.round(leaderboardBoard === "growth" ? row.boardScore : row.score)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <div className="mb-8">
            <button
              type="button"
              onClick={handleShareEnding}
              disabled={isExportingEnding}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-4 text-[15px] font-semibold transition-all hover:-translate-y-0.5 hover:opacity-95 disabled:cursor-wait disabled:opacity-70"
              style={{ background: finalEnding.color, color: "#07101d", boxShadow: `0 12px 30px ${finalEnding.color}20` }}
            >
              {isExportingEnding ? <RefreshCw size={17} className="animate-spin" /> : <Share2 size={17} />}
              {isExportingEnding ? "正在生成结局长图…" : "导出并分享结局长图"}
            </button>
            {shareFeedback && <p className="mt-2 text-center text-[12px]" style={{ color: textSecondary }} aria-live="polite">{shareFeedback}</p>}
          </div>

          {/* 删除了最终选 offer 的环节，因为在之前已经选过了 */}

          <button
            onClick={resetGame}
            className="w-full py-4 rounded-xl text-[15px] transition-all hover:opacity-90 flex items-center justify-center gap-2"
            style={{ background: "rgba(74,158,255,0.12)", color: accent, border: `1px solid rgba(74,158,255,0.25)` }}
          >
            <RefreshCw size={15} /> 重新开始
          </button>

          <a
            href="https://v.wjx.cn/vm/OMZxZN6.aspx#"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full mt-4 py-3 rounded-xl text-[14px] transition-all hover:opacity-80 flex items-center justify-center gap-2"
            style={{ background: "transparent", color: textSecondary, border: `1px dashed ${textSecondary}` }}
          >
            📝 填写反馈问卷，帮助我们优化游戏
          </a>
          <AIAssistant gameContext={{ character, stats, mentor, semester, phase, ending }} />
        </div>
      </div>
    );
  }

  return null;
}
