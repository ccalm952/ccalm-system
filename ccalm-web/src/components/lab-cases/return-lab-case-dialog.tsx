import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import {
  LAB_CASE_RETURN_PURPOSE_OPTIONS,
  type LabCaseReturnPurpose,
} from "@/lib/lab-cases/options";
import type { LabCase } from "@/lib/lab-cases/types";

export function ReturnLabCaseDialog({
  open,
  onOpenChange,
  labCase,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  labCase: LabCase | null;
  onDone: () => void | Promise<void>;
}) {
  const [purpose, setPurpose] =
    React.useState<LabCaseReturnPurpose>("seat");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setPurpose("seat");
  }, [open, labCase?.id]);

  async function save() {
    if (!labCase) return;
    setSaving(true);
    try {
      await api("POST", `/lab-cases/${labCase.id}/return`, { purpose });
      toast.success("已回件");
      onOpenChange(false);
      await onDone();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>回件目的</DialogTitle>
        </DialogHeader>
        <Select
          items={LAB_CASE_RETURN_PURPOSE_OPTIONS}
          value={purpose}
          onValueChange={(v: LabCaseReturnPurpose | null) => {
            if (v) setPurpose(v);
          }}
        >
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {LAB_CASE_RETURN_PURPOSE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button type="button" disabled={saving} onClick={() => void save()}>
            确定
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
