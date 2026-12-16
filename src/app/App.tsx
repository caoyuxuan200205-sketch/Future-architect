import React, { Component, lazy, Suspense, type ReactNode } from "react";
import { pickLoadingQuip } from "./loadingQuips";
import { StorageNotice } from "./components/StorageNotice";
import { notifyZaohuaLoaded } from "./services/zaohuaPlatform";

const GamePage = lazy(() => import("./components/GamePage").then((module) => ({ default: module.GamePage })));

function GameLoadingScreen() {
  const [loadingQuip] = React.useState(pickLoadingQuip);
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#050815] px-6 text-slate-100">
      <div className="w-full max-w-sm text-center">
        <p className="font-mono text-[11px] tracking-[0.3em] text-[#c9a84c]">SEU ARCHITECTURE CAREER</p>
        <h1 className="mt-3 font-serif text-2xl font-bold">正在整理你的建筑生涯档案</h1>
        <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-2/5 animate-pulse rounded-full bg-gradient-to-r from-[#9b7b2f] to-[#dec678]" />
        </div>
        <p className="mt-3 text-xs text-slate-500">{loadingQuip}</p>
        {slow && <div className="mt-6 text-sm text-amber-200" role="status">
          <p>加载时间较长，请检查网络。你可以继续等待，或重新加载。</p>
          <button className="mt-3 underline" onClick={() => window.location.reload()}>重新加载</button>
        </div>}
      </div>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#070c18] px-6 text-slate-100">
          <div className="max-w-lg w-full rounded-2xl border border-red-500/30 bg-[#120a12]/90 p-6 shadow-2xl backdrop-blur-xl">
            <div className="flex items-center gap-3 text-red-400">
              <span className="text-3xl">⚠️</span>
              <div>
                <h2 className="text-xl font-bold">程序加载遇到了一点小波折</h2>
                <p className="text-xs text-slate-400">请检查网络后重试。重试不会主动删除已保存的存档。</p>
              </div>
            </div>
            {this.state.error && (
              <div className="mt-4 rounded-xl border border-white/10 bg-black/50 p-3 font-mono text-xs text-red-300 overflow-x-auto max-h-40">
                {this.state.error.toString()}
              </div>
            )}
            <details className="mt-3 break-all text-xs text-slate-400">
              <summary>查看诊断信息（可截图反馈）</summary>
              <p>阶段：游戏模块加载或渲染 · 版本：H5-v3</p>
              <p>{navigator.userAgent}</p>
              <p>入口协议：{window.location.protocol}</p>
            </details>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="flex-1 rounded-xl bg-[#c9a84c] py-2.5 text-xs font-bold text-[#070d1a] transition hover:bg-[#dec678]"
              >
                刷新页面重试
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** 与 GamePage 同处 Suspense 内，游戏模块真正渲染后才上报加载完成。 */
function PlatformLoadedSignal() {
  React.useEffect(() => {
    notifyZaohuaLoaded();
  }, []);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <StorageNotice />
      <Suspense fallback={<GameLoadingScreen />}>
        <PlatformLoadedSignal />
        <GamePage />
      </Suspense>
    </ErrorBoundary>
  );
}
