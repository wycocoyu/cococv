import { useMemo } from "react";
import { CheckCircle2, CircleX, LoaderCircle } from "lucide-react";
import ThoughtProcess from "@/components/chat/ThoughtProcess";
import { useLocale } from "@/contexts/LocaleContext";
import type { AgentProcessNode } from "@/types/chat";
import type { PresentedProcessNode } from "@/agent-presentation/ConversationPresentation";

interface AgentProcessTimelineProps {
  nodes: AgentProcessNode[];
  isProcessing?: boolean;
  className?: string;
  onLatestThoughtPresented?: () => void;
  presentationNodes?: PresentedProcessNode[];
  onProcessSegmentPresented?: (nodeId: string) => void;
}

type ToolProcessNode = Extract<AgentProcessNode, { kind: "tool" }>;

function ToolProcessCard({
  node,
}: {
  node: ToolProcessNode;
}) {
  const { t } = useLocale();
  const isRunning = node.status === "running";
  const isError = node.status === "error";
  const progress = isRunning ? node.progress : undefined;
  const summary = progress?.summary || node.summary || progress?.label;
  const StatusIcon = isRunning ? LoaderCircle : isError ? CircleX : CheckCircle2;
  return (
    <div
      data-tool-call-id={node.toolCallId}
      className="flex items-start gap-2 py-1 text-sm"
    >
      <StatusIcon
        aria-hidden="true"
        className={`mt-0.5 size-4 shrink-0 ${
          isRunning
            ? "animate-spin text-chat-ink-muted"
            : isError
              ? "text-rose-500"
              : "text-emerald-600"
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className="truncate font-medium text-chat-ink dark:text-slate-100"
            title={node.label}
          >
            {node.label}
          </span>
          <span className="shrink-0 text-[11px] text-chat-ink-muted">
            {isRunning
              ? t("chat.process.running")
              : isError
                ? t("chat.process.failed")
                : t("chat.process.success")}
          </span>
        </div>
        {summary && (
          <p
            className="truncate text-xs leading-relaxed text-chat-ink-muted"
            title={summary}
          >
            {summary}
          </p>
        )}
      </div>
    </div>
  );
}

export default function AgentProcessTimeline({
  nodes,
  isProcessing = false,
  className = "",
  onLatestThoughtPresented,
  presentationNodes,
  onProcessSegmentPresented,
}: AgentProcessTimelineProps) {
  const visibleNodes = useMemo(
    () => nodes.filter(
      (node) => node.kind !== "thought" || node.content.trim().length > 0,
    ),
    [nodes],
  );
  const latestThoughtIndex = useMemo(() => {
    for (let index = visibleNodes.length - 1; index >= 0; index -= 1) {
      if (visibleNodes[index].kind === "thought") return index;
    }
    return -1;
  }, [visibleNodes]);
  const presentationById = useMemo(
    () => new Map(presentationNodes?.map((node) => [node.id, node])),
    [presentationNodes],
  );
  const presentationManaged = presentationNodes !== undefined;

  if (visibleNodes.length === 0) return null;

  return (
    <div className={`space-y-2 ${className}`}>
      {visibleNodes.map((node, index) => {
        if (node.kind === "thought") {
          const presentationNode = presentationById.get(node.id);
          const isActive = presentationManaged
            ? presentationNode?.presentationStatus === "typing" ||
              presentationNode?.presentationStatus === "draining"
            : isProcessing && index === latestThoughtIndex;
          const drain = presentationManaged
            ? presentationNode?.presentationStatus === "draining"
            : false;
          return (
            <ThoughtProcess
              key={node.id}
              content={node.content}
              isStreaming={isActive}
              isLatest={isActive}
              defaultExpanded={isActive}
              className="mb-0"
              animateText={isActive}
              drain={drain}
              onDrainComplete={() => {
                onProcessSegmentPresented?.(node.id);
              }}
              onPresented={
                isActive
                  ? () => {
                      onProcessSegmentPresented?.(node.id);
                      onLatestThoughtPresented?.();
                    }
                  : undefined
              }
            />
          );
        }

        const presentationNode = presentationById.get(node.id);
        if (
          presentationManaged &&
          presentationNode?.presentationStatus === "hidden"
        ) {
          return null;
        }

        return (
          <ToolProcessCard
            key={node.id}
            node={node}
          />
        );
      })}
    </div>
  );
}
