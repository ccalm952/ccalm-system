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
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import {
  FOLLOW_UP_TYPE_OPTIONS,
  type FollowUpType,
} from "@/lib/follow-ups/options";
import {
  daysUntilPlanDate,
  parseFollowUpDays,
  planDateAfterDays,
} from "@/lib/follow-ups/plan-date";
import type { FollowUp } from "@/lib/follow-ups/types";
import { StaffSelect } from "./staff-combobox";

type FormState = {
  afterDays: string;
  planDate: string;
  type: FollowUpType;
  content: string;
  doctor: string;
};

function toForm(followUp: FollowUp | null): FormState {
  if (!followUp) {
    return {
      afterDays: "",
      planDate: "",
      type: "postop",
      content: "",
      doctor: "",
    };
  }
  const days = daysUntilPlanDate(followUp.planDate);
  return {
    afterDays: days != null && days >= 0 ? String(days) : "",
    planDate: followUp.planDate,
    type: followUp.type,
    content: followUp.content,
    doctor: followUp.doctor,
  };
}

export function FollowUpDialog({
  open,
  onOpenChange,
  patientId,
  followUp,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: number;
  followUp: FollowUp | null;
  onSaved: () => void | Promise<void>;
}) {
  const [form, setForm] = React.useState<FormState>(() => toForm(followUp));
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) setForm(toForm(followUp));
  }, [open, followUp]);

  function setAfterDays(raw: string) {
    const days = parseFollowUpDays(raw);
    setForm((f) => ({
      ...f,
      afterDays: raw,
      planDate:
        days != null
          ? planDateAfterDays(days)
          : followUp
            ? followUp.planDate
            : "",
    }));
  }

  async function save() {
    const days = parseFollowUpDays(form.afterDays);
    const planDate =
      days != null
        ? planDateAfterDays(days)
        : followUp
          ? followUp.planDate
          : "";
    if (!planDate) {
      toast.error("请填写几天后随访");
      return;
    }
    setSaving(true);
    try {
      const body = {
        patientId,
        planDate,
        type: form.type,
        content: form.content.trim(),
        doctor: form.doctor.trim(),
      };
      if (followUp) {
        await api("PUT", `/follow-ups/${followUp.id}`, body);
      } else {
        await api("POST", "/follow-ups", body);
      }
      toast.success("已保存");
      onOpenChange(false);
      await onSaved();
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
          <DialogTitle>{followUp ? "编辑随访" : "新建随访"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <InputGroup>
              <InputGroupInput
                inputMode="numeric"
                placeholder="几天后随访"
                value={form.afterDays}
                onChange={(e) => setAfterDays(e.target.value)}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText>天后</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
            {form.planDate ? (
              <div className="text-sm text-muted-foreground">
                计划日期 {form.planDate}
              </div>
            ) : null}
          </div>
          <Select
            items={FOLLOW_UP_TYPE_OPTIONS}
            value={form.type}
            onValueChange={(v: FollowUpType | null) => {
              if (v) setForm((f) => ({ ...f, type: v }));
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {FOLLOW_UP_TYPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Textarea
            placeholder="随访内容（发给员工看的提示）"
            value={form.content}
            onChange={(e) =>
              setForm((f) => ({ ...f, content: e.target.value }))
            }
          />
          <StaffSelect
            pool="clinicians"
            placeholder="随访人员"
            value={form.doctor}
            onValueChange={(v) => setForm((f) => ({ ...f, doctor: v }))}
          />
        </div>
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
