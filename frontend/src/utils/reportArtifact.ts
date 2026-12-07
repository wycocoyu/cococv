function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function lines(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

function cleanPreviewLine(line: string): string {
  return line
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, "")
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/\*\*|__|~~|`|\*/g, "")
    .trim();
}

export function getReportDocument(
  payload: Record<string, unknown>,
  kind: "diagnosis" | "suggestions",
): { title: string; markdown: string; previewLines: string[] } {
  const root = record(payload);
  const envelope = record(root.payload);
  const nested = record(envelope.payload);
  const sources = [nested, envelope, root].flatMap((source) =>
    kind === "diagnosis" ? [record(source.details), source] : [source, record(source.details)],
  );
  const findText = (key: string) => sources.map((source) => text(source[key])).find(Boolean) || "";
  const title = findText("report_title") || (kind === "diagnosis" ? "简历诊断报告" : "修改建议清单");
  const providedMarkdown = sources.map((source) => source.report_markdown)
    .find((value): value is string => typeof value === "string" && value.trim().length > 0) || "";
  const providedPreview = sources.map((source) => lines(source.preview_lines)).find((value) => value.length > 0);
  const fallback = [`# ${title}`];
  let legacyPreview: string[] = [];

  if (!providedMarkdown && kind === "diagnosis") {
    const evaluation = findText("overall_evaluation");
    if (evaluation) fallback.push("## 整体评价", evaluation);
    const strengths = sources.map((source) => lines(source.strengths)).find((value) => value.length > 0) || [];
    if (strengths.length) fallback.push("## 优势", strengths.map((value) => `- ${value}`).join("\n"));
    for (const [key, label] of [["must_fix", "必须修改"], ["should_fix", "建议修改"], ["optional", "可选优化"]]) {
      const issues = sources.map((source) => lines(record(source.issues)[key])).find((value) => value.length > 0) || [];
      if (issues.length) fallback.push(`## ${label}`, issues.map((value) => `- ${value}`).join("\n"));
    }
    legacyPreview = [evaluation, ...strengths].filter(Boolean);
  } else if (!providedMarkdown) {
    const suggestions = sources.find((source) => Array.isArray(source.suggestions))?.suggestions as unknown[] | undefined;
    for (const [index, value] of (suggestions || []).entries()) {
      const suggestion = record(value);
      const heading = text(suggestion.title) || `建议 ${index + 1}`;
      const fields = [
        ["original", "原文"], ["recommendation", "修改建议"],
        ["proposed", "建议改写"], ["evidence", "判断依据"],
      ].flatMap(([key, label]) => text(suggestion[key]) ? [`- **${label}**：${text(suggestion[key])}`] : []);
      const facts = lines(suggestion.requires_facts);
      if (facts.length) fields.push(`- **需补充真实细节**：${facts.join("、")}`);
      if (!text(suggestion.title) && fields.length === 0) continue;
      fallback.push(`## ${index + 1}. ${heading}`, fields.join("\n"));
      legacyPreview.push(heading);
    }
  }
  if (fallback.length === 1) fallback.push("暂无报告正文。");
  const markdown = providedMarkdown || fallback.join("\n\n");
  const previewSource = providedPreview || (providedMarkdown ? markdown.split(/\r?\n/) : legacyPreview.length ? legacyPreview : markdown.split(/\r?\n/));
  const previewLines = previewSource
    .filter((line) => !/^\s*(?:`{3,}|~{3,}|[-*_]{3,}\s*$)/.test(line))
    .map(cleanPreviewLine)
    .filter(Boolean)
    .slice(0, 4);
  return { title, markdown, previewLines };
}
