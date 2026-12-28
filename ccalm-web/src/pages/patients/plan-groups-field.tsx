import * as React from "react";
import { X } from "lucide-react";
import { toast } from "sonner";

import { ToothPositionField } from "@/components/tooth-chart/tooth-chart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { cn } from "cn";
import type { FeeItem } from "@/lib/fee-catalog/types";
import {
  type PlanItem,
  type PlanLine,
  planGroupLabel,
  trimPlanLinesToGroup,
  unionPlanLineTeeth,
} from "@/lib/medical-records/record-types";
import { parseTeethStrict } from "@/lib/tooth-fdi";

import { PlanLineQuoteInputs } from "./plan-quote";

function emptyGroup(): PlanItem {
  return { teeth: "", text: "", lines: [] };
}

function withLabel(group: PlanItem): PlanItem {
  return { ...group, text: planGroupLabel(group.lines) };
}

export type PlanGroupsFieldHandle = {
  addFee: (fee: FeeItem) => void;
};

export const PlanGroupsField = React.forwardRef<
  PlanGroupsFieldHandle,
  {
    value: PlanItem[];
    onValueChange: (next: PlanItem[]) => void;
    /** 初诊「本行已完成」等，按明细行 */
    renderLineExtra?: (line: PlanLine, lineIndex: number) => React.ReactNode;
  }
>(function PlanGroupsField({ value, onValueChange, renderLineExtra }, ref) {
  /** 当前组内选中的明细行；有选中时左侧点收费项目会替换该行，否则追加 */
  const [activeLineIndex, setActiveLineIndex] = React.useState<number | null>(
    null,
  );
  // 治疗计划只允许一个牙位组
  const group = value[0] ?? emptyGroup();
  /** 整组牙位为空时由明细牙位自动补齐，手动改整组牙位后停止 */
  const [autoGroupTeeth, setAutoGroupTeeth] = React.useState(false);
  const allowedFdis = parseTeethStrict(group.teeth) ?? [];
  const followLineTeeth = autoGroupTeeth || !allowedFdis.length;

  function setGroup(next: PlanItem) {
    onValueChange([withLabel(next)]);
  }

  function updateGroupTeeth(teeth: string) {
    setAutoGroupTeeth(false);
    const { lines, trimmed } = trimPlanLinesToGroup(group.lines, teeth);
    if (trimmed.length) {
      const emptied = trimmed.filter((line) => !line.teeth);
      const reduced = trimmed.filter((line) => line.teeth);
      toast.warning(
        [
          reduced.length
            ? `${reduced.map((line) => line.name).join("、")} 已去掉不在整组内的牙位`
            : "",
          emptied.length
            ? `${emptied.map((line) => line.name).join("、")} 的牙位已清空，现按整组牙位计算`
            : "",
        ]
          .filter(Boolean)
          .join("；"),
      );
    }
    setGroup({ ...group, teeth, lines });
  }

  function updateLine(lineIndex: number, patch: Partial<PlanLine>) {
    const lines = group.lines.map((line, j) =>
      j === lineIndex ? { ...line, ...patch } : line,
    );
    if (patch.teeth != null && followLineTeeth) {
      setAutoGroupTeeth(true);
      setGroup({ ...group, teeth: unionPlanLineTeeth(lines), lines });
      return;
    }
    setGroup({ ...group, lines });
  }

  function addFeeToActive(fee: FeeItem) {
    const replaceIndex =
      activeLineIndex != null &&
      activeLineIndex >= 0 &&
      activeLineIndex < group.lines.length
        ? activeLineIndex
        : null;

    if (replaceIndex != null) {
      setGroup({
        ...group,
        lines: group.lines.map((line, j) =>
          j !== replaceIndex
            ? line
            : {
                ...line,
                feeItemId: fee.id,
                name: fee.name,
                clientKey: line.clientKey ?? crypto.randomUUID(),
              },
        ),
      });
      return;
    }

    setGroup({
      ...group,
      lines: [
        ...group.lines,
        {
          clientKey: crypto.randomUUID(),
          feeItemId: fee.id,
          name: fee.name,
          teeth: "",
          unitPrice: fee.price,
          quantity: null,
          discountPercent: null,
          remark: "",
        },
      ],
    });
  }

  React.useImperativeHandle(
    ref,
    () => ({
      addFee: addFeeToActive,
    }),
    // activeLineIndex / group 需随最新状态进闭包
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLineIndex, group],
  );

  function removeLine(lineIndex: number) {
    const lines = group.lines.filter((_, j) => j !== lineIndex);
    setGroup({
      ...group,
      teeth: autoGroupTeeth ? unionPlanLineTeeth(lines) : group.teeth,
      lines,
    });
    setActiveLineIndex((prev) => {
      if (prev == null) return null;
      if (prev === lineIndex) return null;
      if (prev > lineIndex) return prev - 1;
      return prev;
    });
  }

  function clearGroup() {
    setGroup(emptyGroup());
    setAutoGroupTeeth(false);
    setActiveLineIndex(null);
  }

  return (
    <div className="flex min-w-0 items-stretch gap-2">
      <div className="w-40 shrink-0 self-stretch">
        <ToothPositionField
          large
          className="h-full min-h-10 w-full"
          value={group.teeth}
          onValueChange={updateGroupTeeth}
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <ScrollArea
          scrollbars="horizontal"
          className="w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-primary ring-1 ring-primary/30 [&_[data-slot=table-container]]:w-auto [&_[data-slot=table-container]]:overflow-x-visible"
        >
          <Table className="min-w-[56rem]">
            <TableBody>
              {group.lines.length ? (
                group.lines.map((line, lineIndex) => {
                  const lineSelected = activeLineIndex === lineIndex;
                  return (
                    <TableRow
                      key={line.id ?? line.clientKey ?? `line-${lineIndex}`}
                      onClick={() =>
                        setActiveLineIndex(lineSelected ? null : lineIndex)
                      }
                      className={cn(
                        "h-10 cursor-pointer border-b-0",
                        lineSelected && "bg-primary/5",
                      )}
                    >
                      <TableCell className="h-10 max-h-10 w-40 overflow-hidden py-0 align-middle">
                        <ToothPositionField
                          plain
                          className="h-10 min-h-10 w-full justify-center py-0"
                          value={line.teeth}
                          allowedFdis={
                            followLineTeeth ? undefined : allowedFdis
                          }
                          onValueChange={(teeth) =>
                            updateLine(lineIndex, { teeth })
                          }
                        />
                      </TableCell>
                      <TableCell className="h-10 max-h-10 overflow-hidden py-0 align-middle">
                        <span className="block truncate">{line.name}</span>
                      </TableCell>
                      <TableCell className="h-10 max-h-10 py-0 align-middle">
                        <div className="flex items-center gap-2">
                          <PlanLineQuoteInputs
                            line={line}
                            groupTeeth={group.teeth}
                            onChange={(patch) => updateLine(lineIndex, patch)}
                          />
                          <Input
                            placeholder="备注"
                            value={line.remark ?? ""}
                            className="h-8 w-56"
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              updateLine(lineIndex, { remark: e.target.value })
                            }
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={(e) => {
                              e.stopPropagation();
                              removeLine(lineIndex);
                            }}
                          >
                            <X className="size-4" />
                          </Button>
                          {renderLineExtra ? (
                            <div
                              className="flex items-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {renderLineExtra(line, lineIndex)}
                            </div>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              ) : (
                <TableRow className="h-10 border-b-0">
                  <TableCell
                    colSpan={3}
                    className="h-10 py-0 text-muted-foreground"
                  >
                    从左侧选择收费项目；单价可先不填
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </ScrollArea>
        {activeLineIndex != null ? (
          <p className="text-xs text-muted-foreground">
            已选中明细行：再点左侧收费项目将替换本行（牙位、数量、金额与折后保留）
          </p>
        ) : null}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="shrink-0 self-center"
        onClick={clearGroup}
      >
        <X className="size-4" />
      </Button>
    </div>
  );
});
