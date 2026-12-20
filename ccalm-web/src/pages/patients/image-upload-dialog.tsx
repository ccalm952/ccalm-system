import * as React from "react";
import dayjs from "dayjs";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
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
  PATIENT_IMAGE_CATEGORIES,
  type PatientImageCategory,
} from "@/lib/patient-images/categories";
import { visitKindLabel, visitTimeRange } from "@/lib/visits/visit-options";
import type { PatientVisit } from "./patient-detail-types";

export function ImageUploadDialog({
  open,
  onOpenChange,
  patientId,
  visits,
  allowPdf,
  defaultCategory,
  defaultVisitId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: number;
  visits: PatientVisit[];
  allowPdf: boolean;
  defaultCategory: PatientImageCategory;
  defaultVisitId: number | null;
  onSaved: () => void | Promise<void>;
}) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [category, setCategory] =
    React.useState<PatientImageCategory>(defaultCategory);
  const [visitId, setVisitId] = React.useState<string>(
    defaultVisitId != null ? String(defaultVisitId) : "none",
  );
  const [takenDate, setTakenDate] = React.useState(
    dayjs().format("YYYY-MM-DD"),
  );
  const [files, setFiles] = React.useState<File[]>([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setCategory(defaultCategory);
    const nextVisit = defaultVisitId != null ? String(defaultVisitId) : "none";
    setVisitId(nextVisit);
    const visit = visits.find((v) => v.id === defaultVisitId);
    setTakenDate(visit?.visitDate ?? dayjs().format("YYYY-MM-DD"));
    setFiles([]);
  }, [open, defaultCategory, defaultVisitId, visits]);

  const visitOptions = [
    { value: "none", label: "不关联就诊" },
    ...visits.map((v) => ({
      value: String(v.id),
      label: `${v.visitDate} ${visitTimeRange(v.startTime, v.endTime)} ${visitKindLabel(v.kind)}`,
    })),
  ];

  async function save() {
    if (!files.length) {
      toast.error("请选择要上传的文件");
      return;
    }
    setSaving(true);
    try {
      const form = new FormData();
      form.append("patientId", String(patientId));
      form.append("category", category);
      form.append("takenDate", takenDate);
      form.append("allowPdf", allowPdf ? "1" : "0");
      if (visitId !== "none") form.append("visitId", visitId);
      for (const file of files) form.append("files", file);
      await api("POST", "/patient-images", form);
      toast.success(`已上传 ${files.length} 个文件`);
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
          <DialogTitle>{allowPdf ? "上传文件" : "上传影像"}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <Select
            items={PATIENT_IMAGE_CATEGORIES}
            value={category}
            onValueChange={(v: PatientImageCategory | null) => {
              if (v) setCategory(v);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {PATIENT_IMAGE_CATEGORIES.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <Select
            items={visitOptions}
            value={visitId}
            onValueChange={(v: string | null) => {
              if (!v) return;
              setVisitId(v);
              const visit = visits.find((item) => String(item.id) === v);
              if (visit) setTakenDate(visit.visitDate);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {visitOptions.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <DatePickerField
            value={takenDate}
            onValueChange={setTakenDate}
            placeholder="影像日期"
          />
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={
              allowPdf
                ? "image/jpeg,image/png,image/webp,image/gif,image/bmp,image/tiff,application/pdf"
                : "image/jpeg,image/png,image/webp,image/gif,image/bmp,image/tiff"
            }
            className="text-sm"
            onChange={(e) => setFiles([...(e.target.files ?? [])])}
          />
          {files.length ? (
            <div className="text-muted-foreground">
              已选 {files.length} 个文件
            </div>
          ) : null}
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
