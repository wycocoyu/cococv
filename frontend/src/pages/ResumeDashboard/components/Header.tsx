import React, { useState, useRef, useEffect } from "react";
import { motion } from "framer-motion";
import { Button } from "./ui/button";
import UserMenu from "@/components/UserMenu";
import { Plus, Upload, Trash2, Sparkles, Download } from "./Icons";
import { Palette } from "lucide-react";
import SkinPickerModal from "@/pages/Workspace/v2/components/SkinPickerModal";
import { cn } from "@/lib/utils";
import { useLocale } from "@/contexts/LocaleContext";

interface HeaderProps {
  onImport: () => void;
  onCreate: () => void;
  /** AI 智能导入回调 */
  onAIImport?: () => void;
  /** 选中的简历数量（用于批量删除） */
  selectedCount?: number;
  /** 批量删除回调 */
  onBatchDelete?: () => void;
  /** 批量下载选中简历回调（全选时即下载全部） */
  onBatchDownload?: () => void;
  /** 批量下载进度文案（非空表示下载中） */
  downloadProgress?: string | null;
  /** 简历总数 */
  totalCount?: number;
  /** 当前页可选择的简历数 */
  selectableCount?: number;
  /** 是否处于多选模式 */
  isMultiSelectMode?: boolean;
  /** 切换多选模式 */
  onToggleMultiSelectMode?: () => void;
  /** 退出多选模式 */
  onExitMultiSelectMode?: () => void;
  /** 全选当前列表 */
  onSelectAll?: () => void;
  /** 取消全选 */
  onClearSelection?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onImport,
  onCreate,
  onAIImport,
  selectedCount = 0,
  onBatchDelete,
  onBatchDownload,
  downloadProgress = null,
  totalCount = 0,
  selectableCount = 0,
  isMultiSelectMode = false,
  onToggleMultiSelectMode,
  onExitMultiSelectMode,
  onSelectAll,
  onClearSelection,
}) => {
  const allSelected = selectableCount > 0 && selectedCount === selectableCount;
  const { t } = useLocale();

  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [skinPickerOpen, setSkinPickerOpen] = useState(false);
  const importMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        importMenuRef.current &&
        !importMenuRef.current.contains(event.target as Node)
      ) {
        setImportMenuOpen(false);
      }
    };
    if (importMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () =>
        document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [importMenuOpen]);

  return (
    <div className="resume-dashboard-header relative z-30 flex shrink-0 flex-col justify-between gap-4 border-b border-hairline px-0 lg:flex-row lg:items-start neo:border-black neo:bg-[#F6F3EC]">
      {/* 左侧标题区：复刻自 /builder/dashboard */}
      <div>
        <h1 className="font-serifcn text-3xl font-bold leading-none tracking-tight text-ink md:text-4xl neo:font-black neo:text-slate-800">
          {t('dash.title')}
        </h1>
        <p className="mt-2.5 max-w-md text-sm font-medium tracking-normal text-ink-500 neo:font-mono neo:text-[#3367D6]">
          {t('dash.subtitle', { n: totalCount })}
        </p>
      </div>

      {/* 右侧操作区：原 Header 的全部交互按钮（多选/导入/新建/账户）保留 */}
      <div className="flex items-center flex-wrap gap-3 lg:justify-end">
        {/* 多选模式按钮 */}
        {totalCount > 0 && onToggleMultiSelectMode && (
          <Button
            onClick={onToggleMultiSelectMode}
            variant={isMultiSelectMode ? "default" : "outline"}
            className={`h-11 px-5 ${
              isMultiSelectMode
                ? "bg-brand text-white hover:bg-brand-deep"
                : ""
            }`}
          >
            {isMultiSelectMode ? t('dash.exitMultiSelect') : t('dash.multiSelect')}
          </Button>
        )}

        {/* 多选模式下：全选 / 取消全选 */}
        {isMultiSelectMode &&
          totalCount > 0 &&
          onSelectAll &&
          onClearSelection && (
            <Button
              onClick={allSelected ? onClearSelection : onSelectAll}
              variant="outline"
              className="h-11 px-5"
            >
              {allSelected ? t('dash.clearSelection') : t('dash.selectAll')}
            </Button>
          )}

        {/* 批量下载（多选模式，选中后出现；全选时即「下载全部」） */}
        {selectedCount > 0 && onBatchDownload && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <Button
              onClick={onBatchDownload}
              disabled={Boolean(downloadProgress)}
              variant="outline"
              className="h-11 px-5"
            >
              <Download className="mr-2 h-4 w-4" />
              {downloadProgress || (allSelected ? t('dash.downloadPage') : t('dash.download'))}
            </Button>
          </motion.div>
        )}

        {/* 批量删除 */}
        {selectedCount > 0 && onBatchDelete && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <Button
              onClick={onBatchDelete}
              variant="destructive"
              className="h-11 px-5"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              {t('common.delete')}
            </Button>
          </motion.div>
        )}


        <div className="mx-1 hidden h-8 w-px bg-hairline sm:block neo:bg-black" />

        <Button
          type="button"
          onClick={() => setSkinPickerOpen(true)}
          variant="outline"
          title={t('nav.skinTitle')}
          aria-label={t('nav.skin')}
          className="h-11 px-5"
        >
          <Palette className="mr-2 h-4 w-4 text-ink-500 neo:text-[#4285F4]" />
          {t('dash.skin')}
        </Button>

        <SkinPickerModal
          open={skinPickerOpen}
          onPicked={() => setSkinPickerOpen(false)}
          onClose={() => setSkinPickerOpen(false)}
        />

        {/* 统一导入下拉：AI 智能上传 / JSON 导入 */}
        <div className="relative" ref={importMenuRef}>
            <button
              onClick={() => setImportMenuOpen((v) => !v)}
              className={cn(
                "flex h-11 items-center gap-2 rounded-xl border border-hairline bg-paper-50 px-5 text-sm font-medium text-ink",
                "transition-[border-color,background-color] duration-150 hover:border-paper-300 hover:bg-paper-50",
                "neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:font-mono neo:uppercase neo:tracking-wide neo:text-black neo:shadow-[2px_2px_0px_0px_#000000]",
                "neo:hover:bg-[#E5E5E0] neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none",
                "neo:active:translate-x-[2px] neo:active:translate-y-[2px]"
              )}
            >
              <Upload className="h-4 w-4 text-ink-500 neo:text-[#4285F4]" />
              {t('dash.import')}
            </button>

            {importMenuOpen && (
              <div className="absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-hairline bg-paper-50 shadow-elev-lg neo:rounded-none neo:border-black neo:bg-[#F0F0E8] neo:shadow-[4px_4px_0px_0px_#000000]">
                {onAIImport && (
                  <button
                    onClick={() => {
                      setImportMenuOpen(false);
                      onAIImport();
                    }}
                    className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-ink transition-colors hover:bg-paper-100 neo:font-mono neo:uppercase neo:tracking-wide neo:text-black neo:hover:bg-[#E5E5E0]"
                  >
                    <Sparkles className="h-4 w-4 text-ink-500 neo:text-black" />
                    {t('dash.importAI')}
                  </button>
                )}
                {onImport && (
                  <button
                    onClick={() => {
                      setImportMenuOpen(false);
                      onImport();
                    }}
                    className="flex w-full items-center gap-2 border-t border-hairline px-4 py-3 text-left text-sm text-ink transition-colors hover:bg-paper-100 neo:border-black neo:font-mono neo:uppercase neo:tracking-wide neo:text-black neo:hover:bg-[#E5E5E0]"
                  >
                    <Upload className="h-4 w-4 text-ink-500 neo:text-[#4285F4]" />
                    {t('dash.importJSON')}
                  </button>
                )}
              </div>
            )}
        </div>

        {/* 创建按钮 */}
        <Button
          onClick={onCreate}
          className="h-11 px-6"
        >
          <Plus className="mr-2 h-5 w-5 stroke-[3px]" />
          {t('dash.newResume')}
        </Button>

        <div className="ml-2 border-l border-hairline pl-2 neo:border-black">
          <UserMenu />
        </div>
      </div>
    </div>
  );
};
