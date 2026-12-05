import { Wand2, Upload, FolderOpen, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useLocale } from "@/contexts/LocaleContext";

interface ChatEmptyStateProps {
  /** 对话创建简历（引导用户说经历，AI 从零生成） */
  onCreateResume: () => void;
  /** 导入已有简历（打开 AI 智能导入：PDF / Word / 文本） */
  onImportResume: () => void;
  /** 选择已有简历（打开简历选择面板） */
  onSelectExisting: () => void;
  /** 居中展示的输入框（参考 Manus：开屏时输入框在正中，标题在上、引导在下） */
  composerSlot?: ReactNode;
}

interface PrimaryAction {
  icon: LucideIcon;
  title: string;
  desc: string;
  onClick: () => void;
}

/**
 * Agent 对话页空态：欢迎语 + 三个主入口（创建 / 导入 / 选择已有）+ 居中输入框。
 * 三条上手路径平等呈现，让用户自己选，而非默认塞一份占位简历。
 * 图标统一暖墨强调色（Color Consistency Lock）。
 */
export default function ChatEmptyState({
  onCreateResume,
  onImportResume,
  onSelectExisting,
  composerSlot,
}: ChatEmptyStateProps) {
  const { t } = useLocale();
  const primaryActions: PrimaryAction[] = [
    {
      icon: Wand2,
      title: t("chat.empty.createTitle"),
      desc: t("chat.empty.createDesc"),
      onClick: onCreateResume,
    },
    {
      icon: Upload,
      title: t("chat.empty.importTitle"),
      desc: t("chat.empty.importDesc"),
      onClick: onImportResume,
    },
    {
      icon: FolderOpen,
      title: t("chat.empty.selectTitle"),
      desc: t("chat.empty.selectDesc"),
      onClick: onSelectExisting,
    },
  ];

  return (
    <div className="w-full max-w-3xl mx-auto px-4 transition-all duration-500 ease-in-out flex-1 flex flex-col justify-center">
      <div className="text-center mb-6">
        <h1 className="font-serifcn text-[2.6rem] leading-tight text-chat-ink dark:text-white tracking-tight">
          {t("chat.empty.headline")}
        </h1>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        {primaryActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.title}
              type="button"
              onClick={action.onClick}
              className="group flex items-start gap-3 rounded-xl border border-hairline bg-chat-surface p-4 text-left shadow-elev-xs transition-all hover:border-paper-300 hover:shadow-elev-sm neo:rounded-none neo:border-2 neo:border-black neo:shadow-[3px_3px_0px_0px_#000000] neo:hover:shadow-[1px_1px_0px_0px_#000000] neo:hover:translate-x-[2px] neo:hover:translate-y-[2px]"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-hairline bg-chat-accent/10 text-chat-accent neo:rounded-none neo:border-black">
                <Icon className="size-[18px]" strokeWidth={2} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-chat-ink">
                  {action.title}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-chat-ink-muted">
                  {action.desc}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {composerSlot && <div className="mb-5">{composerSlot}</div>}
    </div>
  );
}
