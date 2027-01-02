import type * as React from "react";
import { Plus, X } from "lucide-react";

import { ToothPositionField } from "@/components/tooth-chart/tooth-chart";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { ToothEntry } from "@/lib/medical-records/record-types";
import { PhraseTextarea } from "./phrase-textarea";

export function ToothEntriesField<T extends ToothEntry>({
  value,
  onValueChange,
  renderDetail,
  phraseField,
  label,
}: {
  value: T[];
  onValueChange: (v: T[]) => void;
  /** 这个字段的词条；不传就是普通文本框 */
  phraseField?: string;
  /** 文本框下方的附加输入 */
  renderDetail?: (
    entry: T,
    update: (patch: Partial<T>) => void,
    index: number,
  ) => React.ReactNode;
  label?: React.ReactNode;
}) {
  const entries = value.length ? value : [{ teeth: "", text: "" } as T];

  function update(index: number, patch: Partial<T>) {
    onValueChange(
      entries.map((e, i) => (i === index ? { ...e, ...patch } : e)),
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex w-full items-center justify-between gap-2">
        {label}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            onValueChange([...entries, { teeth: "", text: "" } as T])
          }
        >
          <Plus className="size-3.5" />
          添加牙位
        </Button>
      </div>
      {entries.map((entry, index) => (
        <div
          key={index}
          className="flex flex-col gap-2 md:grid md:grid-cols-[10rem_minmax(0,1fr)_auto] md:items-stretch"
        >
          <div className="flex flex-col gap-2 rounded-2xl bg-input/50 md:contents">
            <div className="flex w-full items-center md:col-start-1 md:row-span-2 md:row-start-1 md:w-40 md:shrink-0">
              <ToothPositionField
                large
                className="min-w-0 flex-1 bg-transparent hover:bg-transparent aria-expanded:bg-transparent md:w-40 md:bg-input/50 md:hover:bg-input/50 md:aria-expanded:bg-input/50 dark:bg-transparent dark:hover:bg-transparent md:dark:bg-input/50 md:dark:hover:bg-input/50"
                value={entry.teeth}
                onValueChange={(teeth) =>
                  update(index, { teeth } as Partial<T>)
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 md:hidden"
                disabled={entries.length === 1}
                onClick={() =>
                  onValueChange(entries.filter((_, i) => i !== index))
                }
              >
                <X />
              </Button>
            </div>
            <div className="md:col-start-2 md:row-start-1">
              <PhraseTextarea
                field={phraseField}
                closeOnInsert
                className="bg-transparent md:bg-input/50"
                value={entry.text}
                onChange={(text) => update(index, { text } as Partial<T>)}
              />
            </div>
          </div>
          {renderDetail ? (
            <div className="md:col-start-2 md:row-start-2">
              {renderDetail(entry, (patch) => update(index, patch), index)}
            </div>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden self-center md:col-start-3 md:row-span-2 md:row-start-1 md:inline-flex"
            disabled={entries.length === 1}
            onClick={() => onValueChange(entries.filter((_, i) => i !== index))}
          >
            <X />
          </Button>
        </div>
      ))}
    </div>
  );
}

export function ToothEntriesView({
  entries,
  renderExtra,
  renderBelow,
  renderDetail,
  hideGroupTeeth,
  hideText,
  highlightRows,
}: {
  entries: ToothEntry[];
  renderExtra?: (index: number) => React.ReactNode;
  renderDetail?: (index: number) => React.ReactNode;
  renderBelow?: (index: number) => React.ReactNode;
  /** 治疗计划只显示明细牙位 */
  hideGroupTeeth?: boolean;
  /** 治疗计划组已用明细报价展示时，隐藏组级项目名拼接 */
  hideText?: boolean;
  /** 处置行加浅色背景，便于与上下字段区分 */
  highlightRows?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2",
        highlightRows && "-mx-2 rounded-xl bg-muted/50 px-2 py-1.5",
      )}
    >
      {entries.map((entry, index) => (
        <div key={index} className="flex flex-col gap-2">
          <div className="flex min-h-10 flex-col gap-2 md:flex-row md:items-center">
            {hideGroupTeeth ? null : (
              <div className="flex w-40 shrink-0 items-center justify-center self-center">
                {entry.teeth ? (
                  <ToothPositionField
                    large
                    readOnly
                    value={entry.teeth}
                    onValueChange={() => {}}
                  />
                ) : null}
              </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {hideText ? null : (
                <span className="whitespace-pre-wrap">{entry.text}</span>
              )}
              {renderDetail?.(index)}
            </div>
            {renderExtra ? (
              <div className="min-w-0 shrink-0 self-center">
                {renderExtra(index)}
              </div>
            ) : null}
          </div>
          {renderBelow?.(index)}
        </div>
      ))}
    </div>
  );
}
