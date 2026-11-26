import { safeStorage } from "../../lib/safeStorage";
import React, { useState, useRef, useEffect } from "react";
import { X, Send, Bot, User, Loader2, Settings, Key, Monitor, MapPinned, BookOpenCheck, BriefcaseBusiness } from "lucide-react";
import { searchKnowledge, localSearch } from "../../lib/knowledgeBase";
import { askAssistantStream, ChatMessage, DEFAULT_MODELSCOPE_MODEL, DEFAULT_MODELSCOPE_BASE_URL } from "../../lib/llm";
import { ENABLE_DESKTOP_GAME_SIDEBAR } from "../gameUiFlags";
import { pickLoadingQuip } from "../loadingQuips";
import { fictionalizeTapTapData } from "../services/taptapDisplay";

interface LocalChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
  retrievedSources?: any[];
  /** 仅内部流式占位使用，不渲染 */
  __streamId?: number;
}

interface AIAssistantProps {
  gameContext: any; // 传入当前的属性、进度等状态
  tutorialActive?: boolean;
}

export function AIAssistant({ gameContext, tutorialActive = false }: AIAssistantProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"game" | "real">("game");
  const [gameMessages, setGameMessages] = useState<LocalChatMessage[]>([
    { role: "assistant", content: "哈喽！我是大轩，你的转行领路人。游戏攻略这块，有什么不懂的游戏机制或者选错的加点，尽管问我。" }
  ]);
  const [realMessages, setRealMessages] = useState<LocalChatMessage[]>([
    { role: "assistant", content: "这里是现实转行讨论区。想聊聊真实的建筑狗转行方向、想挑选个靠谱的现实研究生导师，还是准备跳槽转大厂？直接向我提问吧！" }
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingText, setLoadingText] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [utilityNotice, setUtilityNotice] = useState<"computer" | "map" | null>(null);
  const [qwenKeyInput, setQwenKeyInput] = useState(() => safeStorage.getItem("qwen_api_key") || "");
  const [qwenModelInput, setQwenModelInput] = useState(() => safeStorage.getItem("qwen_model") || "");
  const [qwenBaseUrlInput, setQwenBaseUrlInput] = useState(() => safeStorage.getItem("qwen_base_url") || "");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 电脑端拉伸大小逻辑
  const [width, setWidth] = useState(460); // 默认电脑端宽度 460px
  const [height, setHeight] = useState(660); // 默认电脑端高度 660px
  const [isMobile, setIsMobile] = useState(true);
  const resizeRef = useRef<{ active: boolean; dir: "w" | "h" | "both"; startX: number; startY: number; startW: number; startH: number } | null>(null);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 1024);
    };
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  useEffect(() => {
    if (!utilityNotice) return;
    const timer = window.setTimeout(() => setUtilityNotice(null), 2200);
    return () => window.clearTimeout(timer);
  }, [utilityNotice]);
  const handleMouseDown = (e: React.MouseEvent, dir: "w" | "h" | "both") => {
    e.preventDefault();
    resizeRef.current = {
      active: true,
      dir,
      startX: e.clientX,
      startY: e.clientY,
      startW: width,
      startH: height,
    };
    document.body.style.cursor = dir === "w" ? "ew-resize" : dir === "h" ? "ns-resize" : "nwse-resize";
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!resizeRef.current || !resizeRef.current.active) return;
    const { dir, startX, startY, startW, startH } = resizeRef.current;
    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;

    if (dir === "w" || dir === "both") {
      const newWidth = Math.max(340, Math.min(window.innerWidth * 0.9, startW - deltaX));
      setWidth(newWidth);
    }
    if (dir === "h" || dir === "both") {
      const newHeight = Math.max(450, Math.min(window.innerHeight * 0.9, startH - deltaY));
      setHeight(newHeight);
    }
  };

  const handleMouseUp = () => {
    if (resizeRef.current) {
      resizeRef.current.active = false;
    }
    document.body.style.cursor = "";
    document.removeEventListener("mousemove", handleMouseMove);
    document.removeEventListener("mouseup", handleMouseUp);
  };

  useEffect(() => {
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  // 自动滚动到最新消息
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [gameMessages, realMessages, activeTab, isOpen]);

  useEffect(() => {
    if (!isOpen || !isMobile) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobile, isOpen]);

  const renderMarkdown = (text: string) => {
    // 1. 转义 HTML 字符，防止 XSS
    let html = text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // 2. 解析 Markdown 表格 (| 列1 | 列2 |)
    const parseTables = (str: string) => {
      const lines = str.split("\n");
      const output: string[] = [];
      let i = 0;

      while (i < lines.length) {
        const line = lines[i].trim();
        if (line.startsWith("|") && line.endsWith("|") && line.length > 2) {
          const tableLines: string[] = [];
          while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
            tableLines.push(lines[i].trim());
            i++;
          }

          if (tableLines.length >= 2) {
            const headerCells = tableLines[0]
              .split("|")
              .slice(1, -1)
              .map((c) => c.trim());

            let dataStartIndex = 1;
            // 检查第二行是否为分隔线行，如 |:---|:---| 或 |---|---|
            if (tableLines.length > 1 && /^\|(?:\s*:?-+:?\s*\|)+$/.test(tableLines[1])) {
              dataStartIndex = 2;
            }

            let tableHtml = `<div class="my-3 overflow-x-auto rounded-xl border border-[#c9a84c]/25 bg-black/40 shadow-lg scrollbar-thin">` +
              `<table class="min-w-full text-left text-[12px] border-collapse">` +
              `<thead class="bg-white/[0.08] text-[#f5d77f] font-semibold border-b border-white/10">` +
              `<tr>${headerCells.map((h) => `<th class="px-3 py-2 whitespace-nowrap">${h}</th>`).join("")}</tr>` +
              `</thead>` +
              `<tbody class="divide-y divide-white/[0.06] text-slate-200">`;

            for (let d = dataStartIndex; d < tableLines.length; d++) {
              const cells = tableLines[d]
                .split("|")
                .slice(1, -1)
                .map((c) => c.trim());
              tableHtml += `<tr class="hover:bg-white/[0.04] transition-colors">` +
                cells.map((c) => `<td class="px-3 py-2 leading-relaxed">${c}</td>`).join("") +
                `</tr>`;
            }

            tableHtml += `</tbody></table></div>`;
            output.push(tableHtml);
          } else {
            output.push(...tableLines);
          }
        } else {
          output.push(lines[i]);
          i++;
        }
      }

      return output.join("\n");
    };

    html = parseTables(html);

    // 3. 加粗 **bold**
    html = html.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");

    // 4. 行内代码 `code`
    html = html.replace(/`(.*?)`/g, "<code class='bg-[#13141a] px-1 py-0.5 rounded text-red-400 font-mono text-[11px]'>$1</code>");

    // 5. 标题 (## 和 ###)
    html = html.replace(/^(#{1,6})\s+(.*)$/gm, (match, hashes, content) => {
      const level = hashes.length;
      const classes = level === 1 
        ? "text-base font-bold text-blue-400 mt-2 mb-1" 
        : level === 2 
          ? "text-sm font-bold text-blue-400 mt-2 mb-1" 
          : "text-[13px] font-semibold text-blue-400 mt-1.5 mb-0.5";
      return `<div class="${classes}">${content}</div>`;
    });

    // 6. 引用块 > quote
    html = html.replace(/^\>\s+(.*)$/gm, "<blockquote class='border-l-2 border-blue-500 pl-2 text-gray-400 italic my-1'>$1</blockquote>");

    // 7. 无序列表 (支持 •, -, *)
    html = html.replace(/^[•\-\*]\s*(.*)$/gm, "<li class='list-disc list-inside ml-2 text-gray-300'>$1</li>");

    // 8. 换行与段落
    html = html.replace(/\n\n/g, "<div class='h-2'></div>");
    html = html.replace(/\n/g, "<br />");

    return <div dangerouslySetInnerHTML={{ __html: html }} className="leading-relaxed" />;
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading) return;

    const userQuery = input.trim();
    setInput("");

    const currentMessages = activeTab === "game" ? gameMessages : realMessages;
    const setMessages = activeTab === "game" ? setGameMessages : setRealMessages;

    const newMessages: LocalChatMessage[] = [...currentMessages, { role: "user", content: userQuery }];
    setMessages(newMessages);
    setIsLoading(true);

    // 用于流式过程中累积更新助手消息
    const assistantPlaceholderId = Date.now();
    let streamingText = "";
    const updateStreamingAssistant = (text: string) => {
      streamingText = text;
      setMessages(prev => {
        // 找到占位助手消息并替换
        const idx = prev.findIndex(m => m.__streamId === assistantPlaceholderId);
        if (idx < 0) return [...prev, { role: "assistant", content: text, __streamId: assistantPlaceholderId }];
        const next = prev.slice();
        next[idx] = { ...next[idx], content: text };
        return next;
      });
    };

    try {
      let retrievedChunks = [];
      if (activeTab === "game") {
        setLoadingText("🔍 正在检索游戏攻略知识库...");
        retrievedChunks = localSearch(userQuery, 10);
      } else {
        setLoadingText("🔍 正在云端向量库检索避坑经验...");
        retrievedChunks = await searchKnowledge(userQuery, 10);
        setLoadingText("🔍 已检索到相关案例，正在准备提问...");
      }
      retrievedChunks = fictionalizeTapTapData(retrievedChunks);

      // 2. 截取最近的几条历史记录传给大模型，避免上下文过长
      const chatHistoryForLLM = newMessages.slice(-5).map(m => ({
        role: m.role as "system" | "user" | "assistant",
        content: m.content
      }));

      // 3. 请求大模型（流式）—— 区分深度思考阶段与正式输出阶段
      setLoadingText(`🧠 ${pickLoadingQuip()}`);
      const abortController = new AbortController();
      let hasStartedReasoning = false;
      const response = await askAssistantStream(
        userQuery,
        retrievedChunks,
        gameContext,
        chatHistoryForLLM,
        activeTab,
        (_token, fullText) => {
          if (streamingText === "") setLoadingText("✍️ 大轩正在输出...");
          updateStreamingAssistant(fictionalizeTapTapData(fullText));
        },
        abortController.signal,
        () => {
          if (!hasStartedReasoning && streamingText === "") {
            hasStartedReasoning = true;
            setLoadingText("🧠 大轩正在深度思考推演...");
          }
        },
      );

      // 流式结束后，把占位消息转成正式消息（清除 __streamId），并附加 retrievedSources
      setMessages(prev => prev.map(m =>
        m.__streamId === assistantPlaceholderId
          ? { role: "assistant" as const, content: fictionalizeTapTapData(response || streamingText), retrievedSources: retrievedChunks }
          : m
      ));
    } catch (error: any) {
      const detail = typeof error?.message === "string" && error.message.trim()
        ? error.message.trim()
        : "啊这...学长脑子突然短路了，稍后再试一下吧。";
      const errText = `⚠️ ${detail}`;
      setMessages(prev => {
        const idx = prev.findIndex(m => m.__streamId === assistantPlaceholderId);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = { role: "assistant" as const, content: errText };
          return next;
        }
        return [...prev, { role: "assistant" as const, content: errText }];
      });
    } finally {
      setIsLoading(false);
      setLoadingText("");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSaveSettings = () => {
    const trimmedKey = qwenKeyInput.trim();
    const trimmedModel = qwenModelInput.trim();
    const trimmedBaseUrl = qwenBaseUrlInput.trim();

    if (trimmedKey) safeStorage.setItem("qwen_api_key", trimmedKey);
    else safeStorage.removeItem("qwen_api_key");

    if (trimmedModel) safeStorage.setItem("qwen_model", trimmedModel);
    else safeStorage.removeItem("qwen_model");

    if (trimmedBaseUrl) safeStorage.setItem("qwen_base_url", trimmedBaseUrl);
    else safeStorage.removeItem("qwen_base_url");

    setShowSettings(false);

    const setMessages = activeTab === "game" ? setGameMessages : setRealMessages;
    setMessages(prev => [...prev, { role: "system", content: "已更新魔搭 ModelScope 配置，快问我问题试试吧！" }]);
  };

  const handleResetSettings = () => {
    safeStorage.removeItem("qwen_api_key");
    safeStorage.removeItem("qwen_model");
    safeStorage.removeItem("qwen_base_url");
    setQwenKeyInput("");
    setQwenModelInput("");
    setQwenBaseUrlInput("");
    setShowSettings(false);

    const setMessages = activeTab === "game" ? setGameMessages : setRealMessages;
    setMessages(prev => [...prev, { role: "system", content: `已清除浏览器本地旧缓存，恢复默认配置（默认模型：${DEFAULT_MODELSCOPE_MODEL}）。` }]);
  };

  const currentMessages = activeTab === "game" ? gameMessages : realMessages;
  const showUtilityEntrances = ["event_view", "action_choice", "action_result"].includes(gameContext?.phase);

  return (
    <>
      {/* 悬浮入口 */}
      {!isOpen && (
        <div className={`fixed right-4 flex items-end gap-2.5 lg:bottom-6 lg:right-6 ${showUtilityEntrances && ENABLE_DESKTOP_GAME_SIDEBAR ? "bottom-[calc(4.75rem+env(safe-area-inset-bottom))]" : "bottom-4"} ${tutorialActive ? "z-[221] rounded-full ring-2 ring-[#dec678]/80 shadow-[0_0_0_8px_rgba(201,168,76,0.08)]" : "z-50"}`}>
          {utilityNotice && (
            <div className="absolute bottom-[calc(100%+12px)] right-0 whitespace-nowrap rounded-lg border border-white/10 bg-[#0b1020]/95 px-3 py-2 text-xs text-slate-200 shadow-xl backdrop-blur-md">
              {utilityNotice === "computer" ? "电脑功能正在规划中" : "地图功能正在规划中"}
            </div>
          )}

          {showUtilityEntrances && !ENABLE_DESKTOP_GAME_SIDEBAR && (
            <>
              <button
                type="button"
                onClick={() => setUtilityNotice("computer")}
                className={`${ENABLE_DESKTOP_GAME_SIDEBAR ? "flex lg:hidden" : "flex"} group relative h-12 w-12 items-center justify-center rounded-full border border-[#c9a84c]/45 bg-[#0b1020]/90 text-[#d8bd69] shadow-lg backdrop-blur-md transition-all hover:-translate-y-1 hover:border-[#c9a84c]/80 hover:bg-[#171a22]`}
                aria-label="电脑（功能开发中）"
                title="电脑（功能开发中）"
              >
                <Monitor size={21} strokeWidth={1.8} />
                <span className="pointer-events-none absolute bottom-full mb-2 rounded bg-black/80 px-2 py-1 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">电脑</span>
              </button>
              <button
                type="button"
                onClick={() => setUtilityNotice("map")}
                className={`${ENABLE_DESKTOP_GAME_SIDEBAR ? "flex lg:hidden" : "flex"} group relative h-12 w-12 items-center justify-center rounded-full border border-blue-400/40 bg-[#0b1020]/90 text-blue-300 shadow-lg backdrop-blur-md transition-all hover:-translate-y-1 hover:border-blue-300/75 hover:bg-[#111a2b]`}
                aria-label="地图（功能开发中）"
                title="地图（功能开发中）"
              >
                <MapPinned size={21} strokeWidth={1.8} />
                <span className="pointer-events-none absolute bottom-full mb-2 rounded bg-black/80 px-2 py-1 text-[10px] text-white opacity-0 transition-opacity group-hover:opacity-100">地图</span>
              </button>
            </>
          )}

          <button
            onClick={() => setIsOpen(true)}
            className="group relative flex h-14 w-14 items-center justify-center rounded-full border border-blue-300/35 bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 text-white shadow-[0_12px_32px_rgba(37,99,235,0.42)] transition-all duration-300 hover:-translate-y-1 hover:scale-105 hover:shadow-[0_16px_38px_rgba(37,99,235,0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070c17]"
            title="召唤大轩 (AI攻略助手)"
            aria-label="召唤大轩，AI 助手在线"
          >
            <span className="absolute inset-1 rounded-full border border-white/10 transition-transform duration-500 group-hover:rotate-6" />
            <Bot size={27} strokeWidth={1.9} className="relative z-10 transition-transform duration-300 group-hover:scale-110" />
            <span className="absolute right-0 top-0 flex h-3.5 w-3.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-55" />
              <span className="relative inline-flex h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
            </span>
          </button>
        </div>
      )}

      {/* 聊天窗口 */}
      {isOpen && (
        <div 
          className="fixed inset-0 z-[90] flex h-[100dvh] w-full flex-col overflow-hidden border-0 bg-[#1a1c23] font-sans shadow-2xl lg:inset-auto lg:bottom-6 lg:right-6 lg:h-auto lg:max-h-[90vh] lg:w-auto lg:rounded-2xl lg:border lg:border-gray-700"
          style={isMobile ? undefined : { width: `${width}px`, height: `${height}px`, maxWidth: "90vw" }}
        >
          {/* 电脑端拉伸大小手柄 */}
          {!isMobile && (
            <>
              {/* 左边缘拉伸 */}
              <div 
                className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-blue-500/20 z-50 transition-colors" 
                onMouseDown={e => handleMouseDown(e, "w")}
              />
              {/* 上边缘拉伸 */}
              <div 
                className="absolute top-0 left-0 right-0 h-1.5 cursor-ns-resize hover:bg-blue-500/20 z-50 transition-colors" 
                onMouseDown={e => handleMouseDown(e, "h")}
              />
              {/* 左上角对角线拉伸 */}
              <div 
                className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize hover:bg-blue-500/30 z-50 transition-colors" 
                onMouseDown={e => handleMouseDown(e, "both")}
              />
            </>
          )}
          {/* Header（TapTap 移动端先让出容器胶囊区） */}
          <div className="taptap-capsule-spacer max-lg:block hidden" aria-hidden="true" />
          <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-blue-900 to-indigo-900 border-b border-gray-700">
            <div className="flex items-center gap-2">
              <div className="bg-blue-500 p-1.5 rounded-full text-white">
                <Bot size={18} />
              </div>
              <div>
                <h3 className="text-white font-medium text-sm font-semibold">大轩 AI 军师</h3>
                <p className="text-blue-200 text-[10px] opacity-80">{activeTab === "game" ? "游戏攻略助手" : "真实人生顾问"}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button 
                onClick={() => setShowSettings(!showSettings)}
                className={`transition-colors p-1.5 rounded ${showSettings ? "bg-blue-800 text-white" : "text-blue-300 hover:text-white hover:bg-white/10"}`}
                title="设置 API Key"
              >
                <Settings size={16} />
              </button>
              <button 
                onClick={() => setIsOpen(false)}
                className="text-gray-300 hover:text-white transition-colors p-1.5 rounded hover:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Tab Selector */}
          <div className="flex border-b border-gray-750 bg-gray-900/60 font-sans text-xs shrink-0 select-none">
            <button
              onClick={() => setActiveTab("game")}
              className={`flex flex-1 items-center justify-center gap-2 py-2 font-medium transition-colors ${
                activeTab === "game"
                  ? "text-blue-400 border-b-2 border-blue-500 bg-[#1a1c23]/40 font-semibold"
                  : "text-gray-400 hover:text-gray-200"
              }`}
            >
              <BookOpenCheck size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>游戏攻略</span>
            </button>
            <button
              onClick={() => setActiveTab("real")}
              className={`flex flex-1 items-center justify-center gap-2 py-2 font-medium transition-colors ${
                activeTab === "real"
                  ? "text-blue-400 border-b-2 border-blue-500 bg-[#1a1c23]/40 font-semibold"
                  : "text-gray-400 hover:text-gray-200"
              }`}
            >
              <BriefcaseBusiness size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>现实避坑</span>
            </button>
          </div>

          {/* Settings Overlay */}
          {showSettings && (
            <div className="absolute inset-0 top-[60px] bg-[#1a1c23]/95 backdrop-blur-sm z-10 p-5 flex flex-col font-sans overflow-y-auto scrollbar-thin">
              <div className="flex items-center gap-2 mb-4 text-blue-400">
                <Key size={18} />
                <h4 className="font-medium text-sm">配置魔搭 ModelScope 大模型</h4>
              </div>
              <p className="text-[10px] text-gray-400 mb-4 leading-relaxed">
                大轩军师与随机事件 AI 共用魔搭社区推理接口。只需填写已完成邮箱验证的 ms- 令牌，模型和 Base URL 留空即可使用默认推荐值。若曾保存过旧版失效配置，可点“恢复默认”一键清理。
              </p>
              
              <div className="space-y-3 flex-1 text-left">
                {/* Qwen Key */}
                <div>
                  <label className="block text-[10px] text-gray-300 mb-1">魔搭 ModelScope API Key</label>
                  <input 
                    type="password"
                    value={qwenKeyInput}
                    onChange={e => setQwenKeyInput(e.target.value)}
                    placeholder="输入 ms-xxx API Key（留空使用项目默认）"
                    className="w-full bg-[#13141a] text-gray-200 text-xs rounded-lg py-2 px-3 border border-gray-700 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                {/* Qwen Model */}
                <div>
                  <label className="block text-[10px] text-gray-300 mb-1">魔搭 Model ID（可选）</label>
                  <input 
                    type="text"
                    value={qwenModelInput}
                    onChange={e => setQwenModelInput(e.target.value)}
                    placeholder={`默认 ${DEFAULT_MODELSCOPE_MODEL}`}
                    className="w-full bg-[#13141a] text-gray-200 text-xs rounded-lg py-2 px-3 border border-gray-700 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
                {/* Qwen Base URL */}
                <div>
                  <label className="block text-[10px] text-gray-300 mb-1">魔搭 Base URL（可选）</label>
                  <input 
                    type="text"
                    value={qwenBaseUrlInput}
                    onChange={e => setQwenBaseUrlInput(e.target.value)}
                    placeholder={DEFAULT_MODELSCOPE_BASE_URL}
                    className="w-full bg-[#13141a] text-gray-200 text-xs rounded-lg py-2 px-3 border border-gray-700 focus:outline-none focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>
              
              <div className="mt-4 pt-2 flex gap-2.5">
                <button 
                  onClick={() => setShowSettings(false)}
                  className="py-2 px-3 rounded-lg text-xs bg-gray-700 text-gray-200 hover:bg-gray-600 transition-colors"
                >
                  取消
                </button>
                <button 
                  onClick={handleResetSettings}
                  className="py-2 px-3 rounded-lg text-xs border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 transition-colors"
                >
                  恢复默认
                </button>
                <button 
                  onClick={handleSaveSettings}
                  className="flex-1 py-2 rounded-lg text-xs bg-blue-600 text-white hover:bg-blue-500 transition-colors"
                >
                  保存配置
                </button>
              </div>
            </div>
          )}

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-transparent">
            {currentMessages.map((msg, idx) => (
              <div key={idx} className={`flex gap-3 ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                <div className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${msg.role === "user" ? "bg-gray-700" : "bg-blue-600"}`}>
                  {msg.role === "user" ? <User size={16} className="text-gray-300" /> : <Bot size={16} className="text-white" />}
                </div>
                <div className="max-w-[75%] flex flex-col gap-1">
                  <div className={`rounded-2xl px-4 py-2 text-sm ${
                    msg.role === "user" 
                      ? "bg-gray-700 text-gray-100 rounded-tr-sm" 
                      : "bg-blue-900/40 border border-blue-800/50 text-gray-200 rounded-tl-sm"
                  }`}>
                    {renderMarkdown(msg.content)}
                  </div>

                  {/* Collapsible references panel */}
                  {msg.role === "assistant" && msg.retrievedSources && msg.retrievedSources.length > 0 && (
                    <details className="text-[10px] border border-gray-700 bg-gray-900/40 rounded-lg overflow-hidden transition-all duration-200 mt-1 max-w-full">
                      <summary className="cursor-pointer py-1 px-2 bg-gray-800/60 hover:bg-gray-800 text-blue-400 font-medium select-none flex items-center justify-between">
                        <span>📚 查阅了 {msg.retrievedSources.length} 篇参考资料</span>
                        <span className="text-[9px] text-gray-500 hover:text-gray-400">点击展开</span>
                      </summary>
                      <div className="p-2 space-y-1.5 max-h-32 overflow-y-auto text-gray-300 border-t border-gray-800 leading-relaxed scrollbar-thin">
                        {msg.retrievedSources.map((source, sIdx) => (
                          <div key={sIdx} className="bg-[#13141a]/60 p-1.5 rounded border border-gray-800/40 text-[10px]">
                            <div className="font-semibold text-blue-300 mb-0.5 flex items-center justify-between gap-2">
                              <span className="truncate">{source.title || "参考片段"}</span>
                              {source.similarity !== undefined && (
                                <span className="shrink-0 text-[8px] bg-blue-900/40 text-blue-400 px-1 py-0.2 rounded font-mono">
                                  匹配度: {(source.similarity * 100).toFixed(1)}%
                                </span>
                              )}
                            </div>
                            <p className="text-gray-450 leading-relaxed">{source.content.replace(/^【.*?】\n/, '')}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex gap-3">
                <div className="shrink-0 w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center">
                  <Bot size={16} className="text-white" />
                </div>
                <div className="bg-blue-900/40 border border-blue-800/50 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-2">
                  <Loader2 size={16} className="text-blue-400 animate-spin" />
                  <span className="text-xs text-gray-400">{loadingText}</span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <div className="mobile-safe-bottom border-t border-gray-700 bg-gray-800/50 p-3">
            <div className="relative flex items-center">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="问问这个机制啥意思..."
                className="w-full rounded-full border border-gray-700 bg-[#13141a] py-3 pl-4 pr-12 text-base text-gray-200 transition-colors focus:border-blue-500 focus:outline-none lg:text-sm"
                disabled={isLoading}
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || isLoading}
                className="absolute right-2 p-1.5 bg-blue-600 text-white rounded-full disabled:bg-gray-600 disabled:text-gray-400 transition-colors hover:bg-blue-500"
              >
                <Send size={16} className="ml-0.5" />
              </button>
            </div>
            <div className="text-center mt-2">
              <p className="text-[10px] text-gray-500">AI 学长可能胡说八道，仅供参考</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
