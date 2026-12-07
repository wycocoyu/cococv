import { useId, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { TurnResumeChangesCard } from "./TurnResumeChangesCard";
import { ReportPaperArtifactCard } from "./ReportPaperArtifactCard";
import { getReportDocument } from "@/utils/reportArtifact";

import DiagnosisToolCards from "@/components/agent-chat/DiagnosisToolCards";
import {
  StructuredCards,
  type StructuredEventData,
} from "@/components/agent-chat/StructuredCardRegistry";
import type { ConversationRunState } from "@/agent-presentation/model";
import { isResumeDiagnosisStructuredData } from "@/types/resumeDiagnosis";
import SearchCard from "@/components/chat/SearchCard";
import SearchSummary from "@/components/chat/SearchSummary";
import ResumeEditDiffCard from "@/components/chat/ResumeEditDiffCard";
import ResumeCard from "@/components/chat/ResumeCard";
import { ResumeGeneratedCard } from "@/components/agent-chat/ResumeGeneratedCard";
import {
  ApplyAllPatchesBar,
  ResumeDiffCard,
} from "@/components/agent-chat/ResumeDiffCard";
import {
  type PendingPatch,
  useOptionalResumeContext,
} from "@/contexts/ResumeContext";
import { formatResumeDiffPreview } from "@/utils/resumePatch";
import type { ResumeData } from "@/pages/Workspace/v2/types";

import type { ConversationAction } from "./ConversationTurnView";
import type { AskQuestionContextValue } from "./AskQuestionContext";

const MIGRATING_LEGACY_KINDS = new Set([
  "legacy_placeholder",
  "resume_reference",
]);

const PATCH_STATUS_LABELS = {
  pending: "待确认",
  applied: "已应用",
  rejected: "已拒绝",
  superseded: "已跳过",
  undone: "已撤销",
};
const PATCH_STATUSES = new Set(Object.keys(PATCH_STATUS_LABELS));

function toPendingPatch(
  payload: Record<string, unknown>,
): PendingPatch | null {
  if (typeof payload.patch_id !== "string" || !payload.patch_id) return null;
  return {
    patch_id: payload.patch_id,
    message_id:
      typeof payload.message_id === "string" ? payload.message_id : "current",
    paths: Array.isArray(payload.paths)
      ? payload.paths.filter((path): path is string => typeof path === "string")
      : [],
    before:
      payload.before && typeof payload.before === "object"
        ? (payload.before as Record<string, unknown>)
        : {},
    after:
      payload.after && typeof payload.after === "object"
        ? (payload.after as Record<string, unknown>)
        : {},
    summary: typeof payload.summary === "string" ? payload.summary : "简历修改建议",
    operation:
      payload.operation === "add" ||
      payload.operation === "update" ||
      payload.operation === "delete" ||
      payload.operation === "set"
        ? payload.operation
        : "set",
    status:
      typeof payload.status === "string" && PATCH_STATUSES.has(payload.status)
        ? (payload.status as PendingPatch["status"])
        : "pending",
  };
}

function CompactArtifactEntry({
  title,
  badge,
  summary,
  icon,
  onOpen,
  children,
}: {
  title: string;
  badge: string;
  summary?: string;
  icon: ReactNode;
  onOpen(): void;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const previewId = useId();

  return (
    <section aria-label={title} className="my-2 min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-700/80 dark:bg-slate-900">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50/70 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">{badge}</span>
          </div>
          {summary && <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400" title={summary}>{summary}</p>}
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={onOpen}
              className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              查看产物 <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={previewId}
              onClick={() => setExpanded((value) => !value)}
              className="rounded-lg px-2 py-1.5 text-xs text-slate-500 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-slate-400 dark:hover:text-slate-100"
            >
              {expanded ? "收起" : "展开"}
            </button>
          </div>
        </div>
      </div>
      <div id={previewId} hidden={!expanded}>{expanded && children}</div>
    </section>
  );
}

interface ConversationArtifactStackProps {
  artifacts: ConversationRunState["artifacts"];
  onAction(action: ConversationAction): void;
  askQuestionHandler?: AskQuestionContextValue;
  preferWorkspaceArtifacts?: boolean;
  compactArtifacts?: boolean;
  className?: string;
}

export default function ConversationArtifactStack({
  artifacts,
  onAction,
  askQuestionHandler,
  preferWorkspaceArtifacts = false,
  compactArtifacts = false,
  className = "",
}: ConversationArtifactStackProps) {
  const resumeContext = useOptionalResumeContext();
  const useWorkspaceArtifacts = preferWorkspaceArtifacts || compactArtifacts;
  const [dismissedArtifactIds, setDismissedArtifactIds] = useState<Set<string>>(
    () => new Set(),
  );
  const diagnosisItems = artifacts.flatMap((artifact) =>
    isResumeDiagnosisStructuredData(artifact.payload)
      ? [{ artifactId: artifact.artifactId, data: artifact.payload }]
      : [],
  );
  const searchItems = artifacts.flatMap((artifact) => {
    if (!new Set(["search", "search_result"]).has(artifact.kind)) return [];
    const payload = artifact.payload;
    if (
      typeof payload.query !== "string" ||
      !Array.isArray(payload.results)
    ) {
      return [];
    }
    return [{
      artifactId: artifact.artifactId,
      data: {
        ...payload, query: payload.query, results: payload.results,
        total_results: payload.total_results, metadata: payload.metadata,
      },
    }];
  });
  const editDiffItems = artifacts.flatMap((artifact) => {
    if (artifact.kind !== "resume_edit_diff") return [];
    const before = formatResumeDiffPreview(artifact.payload.before);
    const after = formatResumeDiffPreview(artifact.payload.after);
    return before || after ? [{ before, after }] : [];
  });
  const patchArtifacts = artifacts.flatMap((artifact) => {
    if (artifact.kind !== "resume_patch") return [];
    const fallback = toPendingPatch(artifact.payload);
    if (!fallback) return [];
    const current = resumeContext?.pendingPatches.find(
      (patch) => patch.patch_id === fallback.patch_id,
    );
    return [{ artifactId: artifact.artifactId, patch: current ?? fallback }];
  });
  const patchItems = Array.from(
    new Map(patchArtifacts.map(({ patch }) => [patch.patch_id, patch])).values(),
  );
  const resumeReferences = artifacts.flatMap((artifact) => {
    if (artifact.kind !== "resume_reference") return [];
    const resume =
      artifact.payload.resume && typeof artifact.payload.resume === "object"
        ? (artifact.payload.resume as Record<string, unknown>)
        : artifact.payload;
    const id = typeof resume.id === "string" ? resume.id : "";
    const name =
      typeof resume.name === "string" && resume.name.trim()
        ? resume.name.trim()
        : "已加载简历";
    return id ? [{ id, name, payload: artifact.payload }] : [];
  });
  const generatedResumes = artifacts.flatMap((artifact) => {
    if (
      artifact.kind !== "resume_generated" ||
      dismissedArtifactIds.has(artifact.artifactId) ||
      !artifact.payload.resume ||
      typeof artifact.payload.resume !== "object"
    ) {
      return [];
    }
    return [
      {
        artifactId: artifact.artifactId,
        resume: artifact.payload.resume as ResumeData,
        summary:
          typeof artifact.payload.summary === "string"
            ? artifact.payload.summary
            : "已生成简历",
      },
    ];
  });
  const structuredArtifacts = artifacts.flatMap((artifact) => {
    if (
      artifact.kind === "resume_diagnosis" ||
      artifact.kind === "resume_generated" ||
      (useWorkspaceArtifacts && ["resume_patch", "resume_edit_diff", "search", "search_result"].includes(artifact.kind)) ||
      MIGRATING_LEGACY_KINDS.has(artifact.kind)
    ) {
      return [];
    }
    const payload = artifact.payload;
    const type =
      typeof payload.type === "string" && payload.type.trim()
        ? payload.type
        : artifact.kind;
    return [{ artifactId: artifact.artifactId, data: { ...payload, type } as StructuredEventData }];
  });
  const reportItems = useWorkspaceArtifacts ? artifacts.flatMap((artifact) => {
    const kind: "diagnosis" | "suggestions" | null = artifact.kind === "resume_diagnosis" ? "diagnosis"
      : artifact.kind === "resume_suggestions" ? "suggestions" : null;
    return kind ? [{ artifactId: artifact.artifactId, kind, ...getReportDocument(artifact.payload, kind) }] : [];
  }) : [];
  const appliedPatchIds = patchItems.filter((patch) => patch.status === "applied").map((patch) => patch.patch_id);
  const canUndoTurn = resumeContext?.canUndoPatches(appliedPatchIds);
  const structuredItems = structuredArtifacts
    .filter((item) => !useWorkspaceArtifacts || item.data.type !== "resume_suggestions")
    .map((item) => item.data);

  if (
    diagnosisItems.length === 0 &&
    reportItems.length === 0 &&
    searchItems.length === 0 &&
    editDiffItems.length === 0 &&
    patchItems.length === 0 &&
    resumeReferences.length === 0 &&
    generatedResumes.length === 0 &&
    structuredItems.length === 0
  ) {
    return null;
  }
  return (
    <div className={className}>
      {reportItems.length > 0 && (
        <div className="my-2 flex flex-wrap gap-3">
          {reportItems.map((item) => (
            <ReportPaperArtifactCard
              key={item.artifactId}
              title={item.title}
              previewLines={item.previewLines}
              onOpen={() => onAction({ type: "artifact.open", tab: item.kind, artifactId: item.artifactId })}
            />
          ))}
        </div>
      )}
      {!useWorkspaceArtifacts && diagnosisItems.length > 0 && (
        <DiagnosisToolCards
          items={diagnosisItems.map((item) => item.data)}
          className="mb-4 mt-2"
          onActionClick={(message, action) =>
            onAction({ type: "send_message", message, action })
          }
        />
      )}
      {searchItems.map(({ artifactId, data: item }) => {
        const metadata =
          item.metadata && typeof item.metadata === "object"
            ? (item.metadata as Record<string, unknown>)
            : {};
        const totalResults =
          typeof item.total_results === "number"
            ? item.total_results
            : item.results.length;
        const searchTime =
          typeof metadata.search_time === "string" ||
          typeof metadata.search_time === "number"
            ? String(metadata.search_time)
            : undefined;
        if (useWorkspaceArtifacts) {
          return (
            <CompactArtifactEntry
              key={artifactId}
              title="搜索结果"
              badge={`${totalResults} 个结果`}
              summary={item.query}
              icon={<Search className="size-5" aria-hidden="true" />}
              onOpen={() => onAction({ type: "artifact.open", tab: "search", artifactId })}
            >
              <SearchSummary query={item.query} results={item.results} searchTime={searchTime} />
            </CompactArtifactEntry>
          );
        }
        return (
          <div key={artifactId} className="my-4">
            <SearchCard
              query={item.query}
              totalResults={totalResults}
              searchTime={searchTime}
              onOpen={() => onAction({ type: "search.open", data: item })}
            />
            <SearchSummary
              query={item.query}
              results={item.results}
              searchTime={searchTime}
            />
          </div>
        );
      })}
      {(!useWorkspaceArtifacts || patchArtifacts.length === 0) && editDiffItems.map((item, index) => (
        <ResumeEditDiffCard
          key={`resume-edit-diff-${index}`}
          before={item.before || ""}
          after={item.after || ""}
        />
      ))}
      {useWorkspaceArtifacts && patchItems.length > 0 && (
        <TurnResumeChangesCard
          patches={patchItems}
          onReview={() => onAction({ type: "artifact.open", tab: "diff", artifactId: patchArtifacts[0].artifactId })}
          onSelectPatch={(patchId) => onAction({ type: "artifact.open", tab: "diff", artifactId: patchArtifacts.find((item) => item.patch.patch_id === patchId)!.artifactId })}
          onUndoTurn={canUndoTurn ? () => resumeContext!.undoPatches(appliedPatchIds) : undefined}
        />
      )}
      {!useWorkspaceArtifacts && resumeContext && patchItems.length > 0 && (
        <div className="mb-4 space-y-2">
          <ApplyAllPatchesBar patches={patchItems} />
          {patchItems.map((patch) => (
            <ResumeDiffCard
              key={patch.patch_id}
              patch={patch}
              defaultCollapsed={
                patchItems.filter((item) => item.status === "pending").length >= 2
              }
            />
          ))}
        </div>
      )}
      {resumeReferences.map((resume) => (
        <div key={`resume-reference-${resume.id}`} className="my-4">
          <ResumeCard
            resumeId={resume.id}
            title={resume.name}
            subtitle="已加载简历"
            onClick={() =>
              onAction({ type: "resume.open", data: resume.payload })
            }
            onChangeResume={() => onAction({ type: "resume.selector.open" })}
          />
        </div>
      ))}
      {(resumeContext || useWorkspaceArtifacts) &&
        generatedResumes.map((item) => (
          <ResumeGeneratedCard
            key={item.artifactId}
            resume={item.resume}
            summary={item.summary}
            onOpenArtifact={useWorkspaceArtifacts
              ? () => onAction({ type: "artifact.open", tab: "resume", artifactId: item.artifactId })
              : undefined}
            // 工作台模式下产物卡片是历史记录的一部分，不给「×」以免用户把生成的简历卡片从对话里永久藏掉
            onDismiss={useWorkspaceArtifacts
              ? undefined
              : () =>
                setDismissedArtifactIds((previous) => {
                  const next = new Set(previous);
                  next.add(item.artifactId);
                  return next;
                })
            }
          />
        ))}
      {structuredItems.length > 0 && (
        <StructuredCards
          items={structuredItems}
          className="mb-4 mt-2"
          askQuestionHandler={askQuestionHandler}
          onAction={(message, action) => onAction({ type: "send_message", message, action })}
        />
      )}
    </div>
  );
}
