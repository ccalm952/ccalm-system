import * as React from "react";
import { FileText, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  isImageMime,
  PATIENT_IMAGE_CARD_WIDTH_CLASS,
  patientImageCategoryLabel,
  type PatientImage,
  type PatientImagesResponse,
} from "@/lib/patient-images/categories";
import { visitKindLabel, visitTimeRange } from "@/lib/visits/visit-options";
import { AuthImage } from "./auth-image";
import { ImageViewerDialog } from "./image-viewer-dialog";
import type { PatientVisit } from "./patient-detail-types";

const ALL_VISITS = "all";
const NO_VISIT = "none";

function ImageThumb({
  image,
  onOpen,
  onRemove,
}: {
  image: PatientImage;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <div
      className={`${PATIENT_IMAGE_CARD_WIDTH_CLASS} overflow-hidden rounded-xl border bg-card`}
    >
      <button type="button" className="block w-full" onClick={onOpen}>
        {isImageMime(image.mimeType) ? (
          <AuthImage
            imageId={image.id}
            alt={image.originalName || "影像"}
            kind="thumb"
            lazy
            className="aspect-square w-full object-cover"
          />
        ) : (
          <div className="flex aspect-square items-center justify-center bg-muted">
            <FileText className="size-8 text-muted-foreground" />
          </div>
        )}
      </button>
      <div className="flex flex-col items-center gap-1 p-1 text-xs text-muted-foreground">
        <span>{image.takenDate.replaceAll("-", "/")}</span>
        {onRemove ? (
          <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
            撤销
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function MedicalRecordRelatedImagesView({
  images,
  visits,
  onChanged,
}: {
  images: PatientImage[];
  visits: PatientVisit[];
  onChanged?: () => void | Promise<void>;
}) {
  const [viewing, setViewing] = React.useState<PatientImage | null>(null);
  if (!images.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-3">
        {images.map((image) => (
          <ImageThumb
            key={image.id}
            image={image}
            onOpen={() => setViewing(image)}
          />
        ))}
      </div>
      <ImageViewerDialog
        image={viewing}
        images={images}
        visits={visits}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
        onChanged={async () => {
          setViewing(null);
          await onChanged?.();
        }}
      />
    </>
  );
}

export function MedicalRecordRelatedImagesField({
  patientId,
  visits,
  visitId,
  images,
  onValueChange,
}: {
  patientId: number;
  visits: PatientVisit[];
  visitId: number | null;
  images: PatientImage[];
  onValueChange: (images: PatientImage[]) => void;
}) {
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<PatientImage | null>(null);
  const [patientImages, setPatientImages] = React.useState<PatientImage[]>([]);
  const [visitFilter, setVisitFilter] = React.useState(
    visitId != null ? String(visitId) : ALL_VISITS,
  );
  const [selected, setSelected] = React.useState<Set<number>>(new Set());

  const loadImages = React.useCallback(async () => {
    try {
      const data = await api<PatientImagesResponse>(
        "GET",
        `/patient-images?patientId=${patientId}`,
      );
      setPatientImages(data.images);
      return data.images;
    } catch (e) {
      toast.error(errorMessage(e));
      setPatientImages([]);
      return [];
    }
  }, [patientId]);

  React.useEffect(() => {
    setVisitFilter(visitId != null ? String(visitId) : ALL_VISITS);
  }, [visitId]);

  const attachedIds = new Set(images.map((image) => image.id));
  const pickerImages = patientImages.filter((image) => {
    if (attachedIds.has(image.id)) return false;
    if (visitFilter === ALL_VISITS) return true;
    if (visitFilter === NO_VISIT) return image.visitId == null;
    return image.visitId === Number(visitFilter);
  });
  const visitItems = [
    { value: ALL_VISITS, label: "全部就诊" },
    ...visits.map((visit) => ({
      value: String(visit.id),
      label: `${visit.visitDate} ${visitTimeRange(visit.startTime, visit.endTime)} ${visitKindLabel(visit.kind)}`,
    })),
    { value: NO_VISIT, label: "未关联就诊" },
  ];
  const allSelected =
    pickerImages.length > 0 &&
    pickerImages.every((image) => selected.has(image.id));

  async function openPicker() {
    await loadImages();
    setSelected(new Set());
    setPickerOpen(true);
  }

  function addSelected() {
    const next = [
      ...images,
      ...patientImages.filter(
        (image) => selected.has(image.id) && !attachedIds.has(image.id),
      ),
    ];
    onValueChange(next);
    setPickerOpen(false);
  }

  return (
    <>
      <div className="flex flex-wrap gap-3">
        {images.map((image) => (
          <ImageThumb
            key={image.id}
            image={image}
            onOpen={() => setViewing(image)}
            onRemove={() =>
              onValueChange(images.filter((row) => row.id !== image.id))
            }
          />
        ))}
        <button
          type="button"
          className={`flex aspect-square ${PATIENT_IMAGE_CARD_WIDTH_CLASS} flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-muted-foreground`}
          onClick={() => void openPicker()}
        >
          <Plus className="size-6" />
          <span>添加</span>
        </button>
      </div>
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>关联影像</DialogTitle>
          </DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">
              共 {pickerImages.length} 张影像
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={allSelected}
                  disabled={!pickerImages.length}
                  onCheckedChange={(checked) => {
                    setSelected(
                      checked === true
                        ? new Set(pickerImages.map((image) => image.id))
                        : new Set(),
                    );
                  }}
                />
                全选
              </label>
              <Select
                items={visitItems}
                value={visitFilter}
                onValueChange={(value: string | null) => {
                  if (!value) return;
                  setVisitFilter(value);
                  setSelected(new Set());
                }}
              >
                <SelectTrigger className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {visitItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
          {!pickerImages.length ? (
            <div className="py-8 text-center text-muted-foreground">
              暂无影像
            </div>
          ) : (
            <div className="flex max-h-[50vh] flex-wrap gap-3 overflow-y-auto">
              {pickerImages.map((image) => {
                const checked = selected.has(image.id);
                return (
                  <button
                    key={image.id}
                    type="button"
                    className={`${PATIENT_IMAGE_CARD_WIDTH_CLASS} overflow-hidden rounded-xl border bg-card text-left`}
                    onClick={() => {
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(image.id)) next.delete(image.id);
                        else next.add(image.id);
                        return next;
                      });
                    }}
                  >
                    {isImageMime(image.mimeType) ? (
                      <AuthImage
                        imageId={image.id}
                        alt={image.originalName || "影像"}
                        kind="thumb"
                        lazy
                        className="aspect-square w-full object-cover"
                      />
                    ) : (
                      <div className="flex aspect-square items-center justify-center bg-muted">
                        <FileText className="size-8 text-muted-foreground" />
                      </div>
                    )}
                    <div className="flex items-center gap-2 p-2 text-xs">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => undefined}
                      />
                      <span className="truncate text-muted-foreground">
                        {patientImageCategoryLabel(image.category)}
                      </span>
                    </div>
                    <div className="px-2 pb-2 text-xs text-muted-foreground">
                      {image.takenDate.replaceAll("-", "/")}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPickerOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={!selected.size}
              onClick={addSelected}
            >
              添加影像
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImageViewerDialog
        image={viewing}
        images={images}
        visits={visits}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
        onChanged={async () => {
          const next = await loadImages();
          const ids = new Set(next.map((image) => image.id));
          onValueChange(images.filter((image) => ids.has(image.id)));
          setViewing(null);
        }}
      />
    </>
  );
}
