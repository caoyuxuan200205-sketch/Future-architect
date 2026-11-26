import { parse } from "@babel/parser";
import { fictionalizeText } from "./taptap-fictional-names.mjs";

/** Replace display literals only; never rewrite identifiers, import paths or asset URLs. */
export function fictionalizeSource(code, filename = "source.tsx") {
  const ast = parse(code, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const edits = [];
  const seen = new WeakSet();
  function visit(node) {
    if (!node || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    if (node.type === "StringLiteral" || node.type === "DirectiveLiteral") {
      const original = node.value;
      if (typeof original === "string" && !/[\\/]assets[\\/]|^https?:\/\/|\.(?:webp|png|jpg|mp3|wav)$/i.test(original)) {
        const next = fictionalizeText(original);
        if (next !== original) edits.push({ start: node.start, end: node.end, text: JSON.stringify(next) });
      }
    } else if (node.type === "TemplateElement") {
      const original = node.value.raw;
      const next = fictionalizeText(original);
      if (next !== original) edits.push({ start: node.start, end: node.end, text: next });
    } else if (node.type === "JSXText") {
      const original = node.value;
      const next = fictionalizeText(original);
      if (next !== original) edits.push({ start: node.start, end: node.end, text: next });
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach((child) => { if (child?.type) visit(child); });
      else if (value?.type) visit(value);
    }
  }
  visit(ast.program);
  edits.sort((left, right) => right.start - left.start);
  for (const { start, end, text } of edits) code = code.slice(0, start) + text + code.slice(end);
  return { code, count: edits.length, filename };
}

export function tapTapFictionalNamesPlugin() {
  return {
    name: "taptap-fictional-names",
    enforce: "pre",
    transform(code, id) {
      const normalizedId = id.split("?")[0].replaceAll("\\", "/");
      if (!/\/src\/.*\.[jt]sx?$/.test(normalizedId)) return null;
      const result = fictionalizeSource(code, normalizedId);
      return result.count ? { code: result.code, map: null } : null;
    },
  };
}
