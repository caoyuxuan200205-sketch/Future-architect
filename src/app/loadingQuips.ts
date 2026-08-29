export const LOADING_QUIPS = [
  "正在计算你还能抢救到什么程度……",
  "正在征求 AI 意见。AI 表示整体很好，就是整体不行。",
  "正在加载资源，AI 正在加载情绪。",
  "正在深度求索你的方案到底说的是哪个星球的语言。",
] as const;

export function pickLoadingQuip(): string {
  return LOADING_QUIPS[Math.floor(Math.random() * LOADING_QUIPS.length)];
}
