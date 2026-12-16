import React, { useEffect, useRef, useState } from "react";
import { Award, ChevronRight, Ghost, Lock, Snowflake, Sparkles } from "lucide-react";
import type { AutumnPoolRevealItem } from "../autumn/autumnTypes";
import { tracker } from "../services/tracker";

interface AutumnRevealSequenceProps {
  reveals: AutumnPoolRevealItem[];
  isSandbox?: boolean;
  onComplete: () => void;
}

type CardPhase = "sealed" | "unsealing" | "revealed";

export function AutumnRevealSequence({ reveals, isSandbox = false, onComplete }: AutumnRevealSequenceProps) {
  const [phases, setPhases] = useState<Record<string, CardPhase>>(() =>
    Object.fromEntries(reveals.map((r) => [r.companyId, "sealed"]))
  );
  const [isAutoRevealing, setIsAutoRevealing] = useState(false);
  const timersRef = useRef<number[]>([]);
  const mountedAtRef = useRef<number>(Date.now());
  const usedAutoRevealRef = useRef<boolean>(false);
  const usedSkipAllRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const revealSingle = (companyId: string) => {
    setPhases((prev) => {
      if (prev[companyId] !== "sealed") return prev;
      return { ...prev, [companyId]: "unsealing" };
    });
    const t = window.setTimeout(() => {
      setPhases((prev) => ({ ...prev, [companyId]: "revealed" }));
    }, 620);
    timersRef.current.push(t);
  };

  const handleAutoRevealAll = () => {
    if (isAutoRevealing) return;
    usedAutoRevealRef.current = true;
    setIsAutoRevealing(true);
    const remaining = reveals.filter((r) => phases[r.companyId] === "sealed");
    remaining.forEach((item, idx) => {
      const t = window.setTimeout(() => {
        revealSingle(item.companyId);
      }, idx * 780);
      timersRef.current.push(t);
    });
  };

  const handleSkipAll = () => {
    usedSkipAllRef.current = true;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setPhases(Object.fromEntries(reveals.map((r) => [r.companyId, "revealed"])));
    setIsAutoRevealing(false);
  };

  const handleFinishReveal = () => {
    const offeredItems = reveals.filter((r) => r.outcome === "offered");
    const annuals = offeredItems
      .map((r) => r.annualTotalWan)
      .filter((n): n is number => typeof n === "number");
    tracker.track(
      "autumn_reveal_complete",
      {
        is_sandbox: isSandbox,
        pooled_count: reveals.length,
        offered_count: offeredItems.length,
        no_hc_count: reveals.filter((r) => r.outcome === "no_hc").length,
        ghosted_count: reveals.filter((r) => r.outcome === "ghosted").length,
        ssp_count: offeredItems.filter((r) => r.salaryTier === "ssp").length,
        sp_count: offeredItems.filter((r) => r.salaryTier === "sp").length,
        normal_count: offeredItems.filter((r) => !r.salaryTier || r.salaryTier === "normal").length,
        max_annual_wan: annuals.length > 0 ? Math.max(...annuals) : null,
        used_auto_reveal: usedAutoRevealRef.current,
        used_skip_all: usedSkipAllRef.current,
        duration_ms: Date.now() - mountedAtRef.current,
      },
      { phase: "offer_choice" }
    );
    onComplete();
  };

  const revealedCount = reveals.filter((r) => phases[r.companyId] === "revealed").length;
  const allRevealed = revealedCount === reveals.length;
  const offeredCount = reveals.filter(
    (r) => phases[r.companyId] === "revealed" && r.outcome === "offered"
  ).length;
  const noHcCount = reveals.filter(
    (r) => phases[r.companyId] === "revealed" && r.outcome === "no_hc"
  ).length;
  const ghostedCount = reveals.filter(
    (r) => phases[r.companyId] === "revealed" && r.outcome === "ghosted"
  ).length;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#050814] px-5 py-10 text-slate-100 sm:px-8 lg:py-14">
      <style>{`
        @keyframes shimmerSweep {
          0% { transform: translateX(-120%) skewX(-18deg); }
          100% { transform: translateX(220%) skewX(-18deg); }
        }
        @keyframes unsealPulse {
          0% { transform: scale(1); box-shadow: 0 0 0 rgba(201,168,76,0); }
          50% { transform: scale(1.028); box-shadow: 0 0 38px rgba(201,168,76,0.42); }
          100% { transform: scale(1); box-shadow: 0 0 18px rgba(201,168,76,0.18); }
        }
        @keyframes revealPop {
          0% { opacity: 0; transform: translateY(8px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        .reveal-shimmer::after {
          content: "";
          position: absolute;
          inset: 0;
          width: 45%;
          background: linear-gradient(90deg, transparent, rgba(245, 223, 156, 0.24), transparent);
          animation: shimmerSweep 1.1s ease-in-out infinite;
        }
        .reveal-unsealing {
          animation: unsealPulse 0.62s ease-in-out;
        }
        .reveal-pop {
          animation: revealPop 0.45s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `}</style>

      {/* 背景氛围光晕 */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(circle at 20% 15%, rgba(201,168,76,0.15), transparent 48%), radial-gradient(circle at 82% 85%, rgba(56,189,248,0.1), transparent 50%)",
        }}
      />

      <div className="relative z-10 mx-auto max-w-5xl">
        {/* 顶部仪式标题 */}
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-[#c9a84c]">
              AUTUMN RECRUITMENT · FINAL OC REVEAL
            </p>
            <h1 className="mt-2.5 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              漫长横向结束 · 拆封你的秋招结果
            </h1>
            <p className="mt-2.5 max-w-2xl text-[14px] leading-relaxed text-slate-400">
              你在秋招中共有 <b className="text-slate-100">{reveals.length}</b> 家公司通过了终面。
              点击信封逐一揭晓谁真正发来了正式 OC 与薪资包，谁因无 HC 冻结，谁在终面后杳无音信。
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {!allRevealed && (
              <>
                <button
                  type="button"
                  onClick={handleAutoRevealAll}
                  disabled={isAutoRevealing}
                  className="flex items-center gap-1.5 rounded-xl bg-[#c9a84c] px-4 py-2.5 text-[13px] font-bold text-[#070c18] shadow-[0_8px_28px_rgba(201,168,76,0.3)] transition hover:bg-[#dec678] disabled:opacity-60"
                >
                  <Sparkles size={15} />
                  {isAutoRevealing ? "正在逐一拆封…" : "一键逐张开奖"}
                </button>
                <button
                  type="button"
                  onClick={handleSkipAll}
                  className="rounded-xl border border-white/15 px-3.5 py-2.5 text-[12px] text-slate-400 transition hover:bg-white/10 hover:text-slate-200"
                >
                  全部揭晓
                </button>
              </>
            )}
          </div>
        </div>

        {/* 实时开奖进度条 */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#080f22]/85 px-4 py-3 text-[12px]">
          <div className="flex items-center gap-4">
            <span className="text-slate-400">
              拆封进度：<b className="text-white">{revealedCount} / {reveals.length}</b>
            </span>
            <span className="text-emerald-300">
              正式 OC <b>{offeredCount}</b>
            </span>
            <span className="text-rose-300">
              暂无 HC <b>{noHcCount}</b>
            </span>
            <span className="text-slate-400">
              一直没消息 <b>{ghostedCount}</b>
            </span>
          </div>
          {!allRevealed && (
            <span className="text-[11px] text-[#c9a84c]/90">
              点击任意金色封缄卡片即可拆封
            </span>
          )}
        </div>

        {/* 卡片阵列 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reveals.map((item) => {
            const cardPhase = phases[item.companyId] ?? "sealed";

            if (cardPhase === "sealed" || cardPhase === "unsealing") {
              const unsealing = cardPhase === "unsealing";
              return (
                <button
                  key={item.companyId}
                  type="button"
                  disabled={unsealing}
                  onClick={() => revealSingle(item.companyId)}
                  className={`group relative flex min-h-[196px] flex-col justify-between overflow-hidden rounded-2xl border p-5 text-left transition-all duration-300 ${
                    unsealing
                      ? "reveal-shimmer reveal-unsealing border-[#f0d588] bg-gradient-to-br from-[#211b0c] via-[#0c1428] to-[#080e1d]"
                      : "border-[#c9a84c]/35 bg-gradient-to-br from-[#0d152b] to-[#070b18] hover:-translate-y-1 hover:border-[#c9a84c]/80 hover:shadow-[0_14px_34px_rgba(201,168,76,0.18)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c9a84c]/80">
                        {item.category}
                      </span>
                      <h3 className="mt-1 text-[19px] font-bold text-white">{item.companyName}</h3>
                    </div>
                    <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#c9a84c]/40 bg-[#c9a84c]/12 text-[#f0d588]">
                      <Lock size={15} />
                    </div>
                  </div>

                  <div className="my-4 border-t border-dashed border-[#c9a84c]/25 pt-3">
                    <p className="text-[12px] text-slate-400">
                      {unsealing ? "正在同步 HR 最终审批状态…" : "终面已通过 · 横向结果已封缄"}
                    </p>
                    <p className="mt-1 font-mono text-[13px] tracking-widest text-[#c9a84c]/70">
                      薪资待遇：████████
                    </p>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">FINAL DECISION</span>
                    <span className="font-semibold text-[#f0d588] group-hover:translate-x-0.5 transition">
                      {unsealing ? "拆封中…" : "点击拆封 →"}
                    </span>
                  </div>
                </button>
              );
            }

            // 已揭晓态
            if (item.outcome === "offered") {
              const tierLabel =
                item.salaryTier === "ssp"
                  ? "👑 SSP"
                  : item.salaryTier === "sp"
                  ? "⭐ SP"
                  : "白菜价";
              const tierBadgeClass =
                item.salaryTier === "ssp"
                  ? "bg-gradient-to-r from-[#f5df9c] to-[#c9a84c] text-[#070c18]"
                  : item.salaryTier === "sp"
                  ? "bg-violet-500 text-white"
                  : "bg-sky-500/25 text-sky-200 border border-sky-400/40";
              return (
                <div
                  key={item.companyId}
                  className="reveal-pop relative flex min-h-[212px] flex-col justify-between overflow-hidden rounded-2xl border-2 border-[#c9a84c] bg-gradient-to-br from-[#231b09] via-[#10182e] to-[#080d1c] p-5 shadow-[0_16px_42px_rgba(201,168,76,0.22)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f0d588]">
                        {item.category}
                      </span>
                      <h3 className="mt-1 text-[19px] font-bold text-white">{item.companyName}</h3>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${tierBadgeClass}`}>
                        {tierLabel}
                      </span>
                      <span className="flex items-center gap-1 rounded-full bg-[#c9a84c] px-2 py-0.5 text-[10px] font-bold text-[#070c18]">
                        <Award size={11} /> OC
                      </span>
                    </div>
                  </div>

                  <div className="my-3 rounded-xl border border-[#c9a84c]/40 bg-[#c9a84c]/12 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-[0.18em] text-[#f0d588]/85">
                        揭晓动态薪资包
                      </p>
                      {item.annualTotalWan && (
                        <span className="text-[11px] font-semibold text-[#f5df9c]">
                          约 {item.annualTotalWan}w / 年
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[21px] font-bold tracking-tight text-[#fff1c2]">
                      {item.salary}
                    </p>
                    {item.extraPackage && (
                      <p className="mt-0.5 text-[12px] font-medium text-emerald-300">
                        {item.extraPackage}
                      </p>
                    )}
                  </div>

                  {item.salaryTags && item.salaryTags.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {item.salaryTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md border border-white/12 bg-white/[0.06] px-2 py-0.5 text-[10px] text-slate-200"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <p className="text-[12px] leading-relaxed text-emerald-200/90">{item.reason}</p>
                </div>
              );
            }

            if (item.outcome === "no_hc") {
              return (
                <div
                  key={item.companyId}
                  className="reveal-pop flex min-h-[196px] flex-col justify-between rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-950/35 to-[#090d1a] p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase tracking-[0.2em] text-rose-300/70">
                        {item.category}
                      </span>
                      <h3 className="mt-1 text-[18px] font-bold text-slate-200">{item.companyName}</h3>
                    </div>
                    <span className="flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-500/18 px-2.5 py-1 text-[11px] font-semibold text-rose-200">
                      <Snowflake size={12} /> 暂无 HC
                    </span>
                  </div>

                  <div className="my-3 rounded-xl border border-white/6 bg-black/25 px-3.5 py-2.5 text-[12px] text-rose-200/80">
                    编制状态：业务线 HC 已冻结
                  </div>

                  <p className="text-[12px] leading-relaxed text-slate-400">{item.reason}</p>
                </div>
              );
            }

            return (
              <div
                key={item.companyId}
                className="reveal-pop flex min-h-[196px] flex-col justify-between rounded-2xl border border-white/10 bg-[#080c18]/90 p-5 opacity-85"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500">
                      {item.category}
                    </span>
                    <h3 className="mt-1 text-[18px] font-bold text-slate-300">{item.companyName}</h3>
                  </div>
                  <span className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-400">
                    <Ghost size={12} /> 一直没消息
                  </span>
                </div>

                <div className="my-3 rounded-xl border border-white/5 bg-black/20 px-3.5 py-2.5 text-[12px] text-slate-500">
                  官网状态：流程已结束（未发 OC）
                </div>

                <p className="text-[12px] leading-relaxed text-slate-500">{item.reason}</p>
              </div>
            );
          })}
        </div>

        {/* 全部拆封后的底部行动栏 */}
        {allRevealed && (
          <div className="reveal-pop mt-8 flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#c9a84c]/55 bg-gradient-to-r from-[#c9a84c]/16 via-[#0d152b] to-[#0a1020] p-5 sm:flex-row">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#c9a84c]">
                REVEAL COMPLETE
              </p>
              <h2 className="mt-1 text-[18px] font-bold text-white">
                {offeredCount > 0
                  ? `尘埃落定：你最终收获了 ${offeredCount} 份正式 Offer！`
                  : "所有终面横向结果已揭晓，本轮暂未收获正式 Offer。"}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleFinishReveal}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#c9a84c] px-6 py-3 text-[14px] font-bold text-[#070c18] shadow-[0_8px_28px_rgba(201,168,76,0.35)] transition hover:bg-[#dec678]"
            >
              {offeredCount > 0 ? "前往挑选你的最终 Offer" : "查看毕业去向与结局"}
              <ChevronRight size={17} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
