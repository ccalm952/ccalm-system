import * as React from "react";
import { Plus, X } from "lucide-react";

import { ToothPositionField } from "@/components/tooth-chart/tooth-chart";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { formatChargeAmount } from "@/lib/charges/charge-calc";
import type { FeeCategory, FeeItem } from "@/lib/fee-catalog/types";
import {
  type PlanItem,
  type PlanLine,
  planGroupLabel,
} from "@/lib/medical-records/record-types";

import { PlanLineQuoteInputs } from "./plan-quote";

function emptyGroup(): PlanItem {
  return { teeth: "", text: "", lines: [] };
}

function withLabel(group: PlanItem): PlanItem {
  return { ...group, text: planGroupLabel(group.lines) };
}

function emptyLine(): PlanLine {
  return {
    clientKey: crypto.randomUUID(),
    feeItemId: null,
    name: "",
    teeth: "",
    unitPrice: null,
    quantity: null,
    discountPercent: null,
    remark: "",
  };
}

function feeItemsOf(categories: FeeCategory[]): FeeItem[] {
  return categories.flatMap((category) => category.items);
}

function feeForLine(line: PlanLine, feeItems: FeeItem[]): FeeItem | null {
  const found = feeItems.find((fee) => fee.id === line.feeItemId);
  if (found) return found;
  const name = line.name.trim();
  if (!name) return null;
  return {
    id: line.feeItemId ?? 0,
    categoryId: 0,
    name,
    price: line.unitPrice ?? 0,
  };
}

function PlanLineFeeCombobox({
  line,
  feeCategories,
  onPick,
}: {
  line: PlanLine;
  feeCategories: FeeCategory[];
  onPick: (fee: FeeItem) => void;
}) {
  const feeItems = feeItemsOf(feeCategories);
  const selected = feeForLine(line, feeItems);
  const groups = feeCategories.filter((category) => category.items.length);
  const items =
    selected && !feeItems.some((fee) => fee.id === selected.id)
      ? [...groups, { id: 0, name: "", items: [selected] }]
      : groups;

  return (
    <Combobox
      items={items}
      value={selected}
      onValueChange={(fee: FeeItem | null) => {
        if (fee) onPick(fee);
      }}
      itemToStringLabel={(fee: FeeItem) => fee.name}
      itemToStringValue={(fee: FeeItem) => String(fee.id)}
      isItemEqualToValue={(a: FeeItem, b: FeeItem) => a.id === b.id}
    >
      <ComboboxInput placeholder="收费项目" className="w-full" />
      <ComboboxContent>
        <ComboboxEmpty>暂无匹配</ComboboxEmpty>
        <ComboboxList>
          {(category: FeeCategory) => (
            <ComboboxGroup key={category.id} items={category.items}>
              {category.name ? (
                <ComboboxLabel>{category.name}</ComboboxLabel>
              ) : null}
              <ComboboxCollection>
                {(fee: FeeItem) => (
                  <ComboboxItem
                    key={fee.id}
                    value={fee}
                    className="justify-between"
                  >
                    <span className="min-w-0 truncate">{fee.name}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatChargeAmount(fee.price)}
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function PlanGroupsField({
  value,
  onValueChange,
  feeCategories,
  label,
  renderLineExtra,
}: {
  value: PlanItem[];
  onValueChange: (next: PlanItem[]) => void;
  feeCategories: FeeCategory[];
  label?: React.ReactNode;
  /** 初诊「本行已完成」等，按明细行 */
  renderLineExtra?: (line: PlanLine, lineIndex: number) => React.ReactNode;
}) {
  // 治疗计划只允许一个牙位组
  const group = value[0] ?? emptyGroup();

  function setGroup(next: PlanItem) {
    onValueChange([withLabel(next)]);
  }

  function updateLine(lineIndex: number, patch: Partial<PlanLine>) {
    const lines = group.lines.map((line, j) =>
      j === lineIndex ? { ...line, ...patch } : line,
    );
    setGroup({ ...group, lines });
  }

  function applyFee(line: PlanLine, fee: FeeItem): PlanLine {
    const sameFee = line.feeItemId === fee.id;
    return {
      ...line,
      feeItemId: fee.id,
      name: fee.name,
      clientKey: line.clientKey ?? crypto.randomUUID(),
      unitPrice: sameFee ? (line.unitPrice ?? fee.price) : fee.price,
    };
  }

  function removeLine(lineIndex: number) {
    setGroup({
      ...group,
      lines: group.lines.filter((_, j) => j !== lineIndex),
    });
  }

  function addLine() {
    setGroup({ ...group, lines: [...group.lines, emptyLine()] });
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex w-full items-center justify-between gap-2">
        {label}
        <Button type="button" variant="outline" onClick={addLine}>
          <Plus className="size-3.5" />
          添加行
        </Button>
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-primary p-2 ring-1 ring-primary/30 md:hidden">
        {group.lines.length ? (
          group.lines.map((line, lineIndex) => (
            <div
              key={line.id ?? line.clientKey ?? `line-${lineIndex}`}
              className="flex flex-col gap-2"
            >
              <div className="flex min-h-10 items-center justify-center">
                <ToothPositionField
                  plain
                  className="h-10 min-h-10 w-40 justify-center py-0"
                  value={line.teeth}
                  onValueChange={(teeth) => updateLine(lineIndex, { teeth })}
                />
              </div>
              <PlanLineFeeCombobox
                line={line}
                feeCategories={feeCategories}
                onPick={(fee) => updateLine(lineIndex, applyFee(line, fee))}
              />
              <div className="flex flex-wrap items-center gap-2">
                <PlanLineQuoteInputs
                  line={line}
                  onChange={(patch) => updateLine(lineIndex, patch)}
                />
                <Input
                  placeholder="备注"
                  value={line.remark ?? ""}
                  className="h-8 min-w-40 flex-1"
                  onChange={(e) =>
                    updateLine(lineIndex, { remark: e.target.value })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeLine(lineIndex)}
                >
                  <X className="size-4" />
                </Button>
                {renderLineExtra ? (
                  <div className="flex items-center">
                    {renderLineExtra(line, lineIndex)}
                  </div>
                ) : null}
              </div>
            </div>
          ))
        ) : (
          <div className="h-10 text-muted-foreground">点击添加行</div>
        )}
      </div>
      <ScrollArea
        scrollbars="horizontal"
        className="hidden w-full max-w-full min-w-0 overflow-hidden rounded-2xl border border-primary ring-1 ring-primary/30 md:block [&_[data-slot=table-container]]:w-auto [&_[data-slot=table-container]]:overflow-x-visible"
      >
        <Table className="min-w-[56rem]">
          <TableBody>
            {group.lines.length ? (
              group.lines.map((line, lineIndex) => (
                <TableRow
                  key={line.id ?? line.clientKey ?? `line-${lineIndex}`}
                  className="h-10 border-b-0"
                >
                  <TableCell className="h-10 max-h-10 w-40 overflow-hidden py-0 align-middle">
                    <ToothPositionField
                      plain
                      className="h-10 min-h-10 w-full justify-center py-0"
                      value={line.teeth}
                      onValueChange={(teeth) =>
                        updateLine(lineIndex, { teeth })
                      }
                    />
                  </TableCell>
                  <TableCell className="h-10 max-h-10 min-w-40 py-0 align-middle">
                    <PlanLineFeeCombobox
                      line={line}
                      feeCategories={feeCategories}
                      onPick={(fee) =>
                        updateLine(lineIndex, applyFee(line, fee))
                      }
                    />
                  </TableCell>
                  <TableCell className="h-10 max-h-10 py-0 align-middle">
                    <div className="flex items-center gap-2">
                      <PlanLineQuoteInputs
                        line={line}
                        onChange={(patch) => updateLine(lineIndex, patch)}
                      />
                      <Input
                        placeholder="备注"
                        value={line.remark ?? ""}
                        className="h-8 w-56"
                        onChange={(e) =>
                          updateLine(lineIndex, { remark: e.target.value })
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeLine(lineIndex)}
                      >
                        <X className="size-4" />
                      </Button>
                      {renderLineExtra ? (
                        <div className="flex items-center">
                          {renderLineExtra(line, lineIndex)}
                        </div>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow className="h-10 border-b-0">
                <TableCell
                  colSpan={3}
                  className="h-10 py-0 text-muted-foreground"
                >
                  点击添加行
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </ScrollArea>
    </div>
  );
}
