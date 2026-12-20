import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { ImageCategoryPicker } from "./image-category-picker";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import {
  forgetPatientImage,
  loadAndDecodePatientImage,
  loadPatientImageUrl,
  peekDecodedPatientImageUrl,
} from "@/lib/patient-images/blob";
import {
  isImageMime,
  patientImageCategoryLabel,
  patientImageSubcategories,
  type PatientImage,
  type PatientImageCategory,
} from "@/lib/patient-images/categories";
import { visitKindLabel, visitTimeRange } from "@/lib/visits/visit-options";
import { AuthImage } from "./auth-image";
import type { PatientVisit } from "./patient-detail-types";

export function ImageViewerDialog({
  image,
  images,
  visits,
  onOpenChange,
  onChanged,
}: {
  image: PatientImage | null;
  images: PatientImage[];
  visits: PatientVisit[];
  onOpenChange: (open: boolean) => void;
  onChanged: () => void | Promise<void>;
}) {
  const heldImage = React.useRef<PatientImage | null>(image);
  if (image) heldImage.current = image;
  const shownImage = image ?? heldImage.current;
  const [currentId, setCurrentId] = React.useState<number | null>(
    shownImage?.id ?? null,
  );
  const current = images.find((item) => item.id === currentId) ?? shownImage;
  const [category, setCategory] = React.useState<PatientImageCategory>(
    current?.category ?? "face",
  );
  const [subcategory, setSubcategory] = React.useState(
    current?.subcategory ?? "",
  );
  const [visitId, setVisitId] = React.useState(
    current?.visitId != null ? String(current.visitId) : "none",
  );
  const [takenDate, setTakenDate] = React.useState(current?.takenDate ?? "");
  const [remark, setRemark] = React.useState(current?.remark ?? "");
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  React.useEffect(() => {
    if (image) setCurrentId(image.id);
  }, [image]);

  React.useEffect(() => {
    if (!current) return;
    setCategory(current.category);
    setSubcategory(current.subcategory);
    setVisitId(current.visitId != null ? String(current.visitId) : "none");
    setTakenDate(current.takenDate);
    setRemark(current.remark);
  }, [current]);

  React.useEffect(() => {
    if (!current || !isImageMime(current.mimeType)) return;
    const currentIndex = images.findIndex((item) => item.id === current.id);
    for (const neighbor of [
      images[currentIndex - 1],
      images[currentIndex + 1],
    ]) {
      if (neighbor && isImageMime(neighbor.mimeType)) {
        void loadAndDecodePatientImage(neighbor.id, "file");
      }
    }
  }, [current, images]);

  const visitOptions = [
    { value: "none", label: "不关联就诊" },
    ...visits.map((v) => ({
      value: String(v.id),
      label: `${v.visitDate} ${visitTimeRange(v.startTime, v.endTime)} ${visitKindLabel(v.kind)}`,
    })),
  ];

  const index = current
    ? images.findIndex((item) => item.id === current.id)
    : -1;

  async function showImage(id: number | null) {
    if (id == null) return;
    const next = images.find((item) => item.id === id);
    if (
      next &&
      isImageMime(next.mimeType) &&
      !peekDecodedPatientImageUrl(next.id, "file")
    ) {
      try {
        await loadAndDecodePatientImage(next.id, "file");
      } catch (e) {
        toast.error(errorMessage(e));
        return;
      }
    }
    setCurrentId(id);
  }

  async function save() {
    if (!current) return;
    setSaving(true);
    try {
      await api("PATCH", `/patient-images/${current.id}`, {
        category,
        subcategory,
        visitId: visitId === "none" ? null : Number(visitId),
        takenDate,
        remark,
      });
      toast.success("已保存");
      await onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!current) return;
    try {
      await api("DELETE", `/patient-images/${current.id}`);
      forgetPatientImage(current.id);
      toast.success("已删除");
      setDeleting(false);
      onOpenChange(false);
      await onChanged();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function openFile() {
    if (!current) return;
    try {
      const url = await loadPatientImageUrl(current.id, "file");
      window.open(url, "_blank");
    } catch {
      toast.error("打开文件失败");
    }
  }

  return (
    <>
      <Dialog open={image != null} onOpenChange={onOpenChange}>
        <DialogContent
          className="sm:max-w-3xl"
          overlayClassName="supports-backdrop-filter:backdrop-blur-none"
        >
          <DialogHeader>
            <DialogTitle>
              {current
                ? `${current.takenDate} ${patientImageCategoryLabel(current.category)}${
                    current.subcategory ? ` ${current.subcategory}` : ""
                  }`
                : "影像"}
            </DialogTitle>
          </DialogHeader>
          {current ? (
            <div className="grid gap-4">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={index <= 0}
                  onClick={() => void showImage(images[index - 1]?.id ?? null)}
                >
                  <ChevronLeft />
                </Button>
                <div className="flex min-h-64 min-w-0 flex-1 items-center justify-center rounded-2xl bg-muted">
                  {isImageMime(current.mimeType) ? (
                    <AuthImage
                      imageId={current.id}
                      alt={current.originalName || "影像"}
                      kind="file"
                      className="max-h-[60vh] max-w-full object-contain"
                    />
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void openFile()}
                    >
                      打开 {current.originalName || "文件"}
                    </Button>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={index < 0 || index >= images.length - 1}
                  onClick={() => void showImage(images[index + 1]?.id ?? null)}
                >
                  <ChevronRight />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex h-9 items-center gap-2 rounded-md border px-3 text-sm">
                  <span>{patientImageCategoryLabel(category)}</span>
                  <ImageCategoryPicker
                    subcategory={subcategory}
                    onChange={(nextCategory, nextSubcategory) => {
                      setCategory(nextCategory);
                      setSubcategory(
                        patientImageSubcategories(nextCategory).includes(
                          nextSubcategory,
                        )
                          ? nextSubcategory
                          : "",
                      );
                    }}
                  />
                </div>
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
              </div>
              <Textarea
                placeholder="备注"
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="destructive"
              onClick={() => setDeleting(true)}
            >
              删除
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              关闭
            </Button>
            <Button type="button" disabled={saving} onClick={() => void save()}>
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除</AlertDialogTitle>
            <AlertDialogDescription>
              确定删除这张影像吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
