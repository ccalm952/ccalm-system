import * as React from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import {
  Timeline,
  TimelineContent,
  TimelineIndicator,
  TimelineItem,
  TimelineTime,
  TimelineTitle,
} from "@/components/ui/timeline";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import {
  loadAndDecodePatientImage,
  peekDecodedPatientImageUrl,
} from "@/lib/patient-images/blob";
import {
  formatPatientImageUploadTime,
  formatStorageSize,
  isImageMime,
  PATIENT_IMAGE_CARD_WIDTH_CLASS,
  PATIENT_IMAGE_CATEGORIES,
  patientImageCategoryLabel,
  type PatientImage,
  type PatientImageCategory,
  type PatientImagesResponse,
} from "@/lib/patient-images/categories";
import { visitKindLabel } from "@/lib/visits/visit-options";
import { AuthImage } from "./auth-image";
import { ImageCategoryPicker } from "./image-category-picker";
import { ImageUploadDialog } from "./image-upload-dialog";
import { ImageViewerDialog } from "./image-viewer-dialog";
import type { PatientVisit } from "./patient-detail-types";

export function PatientImagesTab({ patientId }: { patientId: number }) {
  const [images, setImages] = React.useState<PatientImage[]>([]);
  const [usedBytes, setUsedBytes] = React.useState(0);
  const [visits, setVisits] = React.useState<PatientVisit[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [category, setCategory] = React.useState<PatientImageCategory | "all">(
    "all",
  );
  const [visitFilter, setVisitFilter] = React.useState<number | "all" | "none">(
    "all",
  );
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploadPdf, setUploadPdf] = React.useState(false);
  const [viewing, setViewing] = React.useState<PatientImage | null>(null);
  const [openingId, setOpeningId] = React.useState<number | null>(null);
  const [savingCategoryId, setSavingCategoryId] = React.useState<number | null>(
    null,
  );
  const openSeq = React.useRef(0);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [data, visitRows] = await Promise.all([
        api<PatientImagesResponse>(
          "GET",
          `/patient-images?patientId=${patientId}`,
        ),
        api<PatientVisit[]>("GET", `/visits?patientId=${patientId}`),
      ]);
      setImages(data.images);
      setUsedBytes(data.usedBytes);
      setVisits(visitRows);
    } catch (e) {
      toast.error(errorMessage(e));
      setImages([]);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const visible = images.filter((image) => {
    if (category !== "all" && image.category !== category) return false;
    if (visitFilter === "all") return true;
    if (visitFilter === "none") return image.visitId == null;
    return image.visitId === visitFilter;
  });

  const groups = React.useMemo(() => {
    const map = new Map<string, PatientImage[]>();
    for (const image of visible) {
      const list = map.get(image.takenDate) ?? [];
      list.push(image);
      map.set(image.takenDate, list);
    }
    return [...map.entries()];
  }, [visible]);

  async function changeCategory(
    image: PatientImage,
    category: PatientImageCategory,
    subcategory: string,
  ) {
    if (image.category === category && image.subcategory === subcategory) {
      return;
    }
    setSavingCategoryId(image.id);
    try {
      const updated = await api<PatientImage>(
        "PATCH",
        `/patient-images/${image.id}`,
        { category, subcategory },
      );
      setImages((rows) =>
        rows.map((row) =>
          row.id === updated.id ? { ...row, ...updated } : row,
        ),
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingCategoryId(null);
    }
  }

  async function openImage(image: PatientImage) {
    const seq = ++openSeq.current;
    if (!isImageMime(image.mimeType)) {
      setViewing(image);
      return;
    }
    if (peekDecodedPatientImageUrl(image.id, "file")) {
      setViewing(image);
      return;
    }
    const spinnerTimer = window.setTimeout(() => {
      if (seq === openSeq.current) setOpeningId(image.id);
    }, 160);
    try {
      await loadAndDecodePatientImage(image.id, "file");
      if (seq !== openSeq.current) return;
      setViewing(image);
    } catch (e) {
      if (seq === openSeq.current) toast.error(errorMessage(e));
    } finally {
      window.clearTimeout(spinnerTimer);
      if (seq === openSeq.current) setOpeningId(null);
    }
  }

  const timeline = React.useMemo(() => {
    const items: {
      key: string;
      visitId: number | "none";
      date: string;
      title: string;
      count: number;
    }[] = visits.map((visit) => ({
      key: `visit-${visit.id}`,
      visitId: visit.id,
      date: visit.visitDate,
      title: visitKindLabel(visit.kind),
      count: images.filter((image) => image.visitId === visit.id).length,
    }));
    const unlinked = images.filter((image) => image.visitId == null);
    if (unlinked.length) {
      items.push({
        key: "none",
        visitId: "none",
        date: unlinked[0]?.takenDate ?? "",
        title: "未关联就诊",
        count: unlinked.length,
      });
    }
    return items;
  }, [images, visits]);

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      <Card className="min-w-0 flex-1">
        <CardContent className="relative flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={category === "all" ? "default" : "outline"}
              onClick={() => setCategory("all")}
            >
              全部
            </Button>
            {PATIENT_IMAGE_CATEGORIES.map((item) => (
              <Button
                key={item.value}
                type="button"
                variant={category === item.value ? "default" : "outline"}
                onClick={() => setCategory(item.value)}
              >
                {item.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">
              已用 {formatStorageSize(usedBytes)}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => {
                  setUploadPdf(false);
                  setUploadOpen(true);
                }}
              >
                上传影像
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUploadPdf(true);
                  setUploadOpen(true);
                }}
              >
                上传文件
              </Button>
            </div>
          </div>
          {!loading && !visible.length ? (
            <div className="py-8 text-center text-muted-foreground">
              暂无影像
            </div>
          ) : null}
          <div className="flex flex-col gap-6">
            {groups.map(([date, rows]) => (
              <div key={date} className="flex flex-col gap-3">
                <div className="font-medium">{date}</div>
                <div className="flex flex-wrap gap-3">
                  {rows.map((image) => (
                    <div
                      key={image.id}
                      className={`${PATIENT_IMAGE_CARD_WIDTH_CLASS} overflow-hidden rounded-xl border bg-card`}
                    >
                      <button
                        type="button"
                        className="relative block w-full text-left"
                        onMouseEnter={() => {
                          if (isImageMime(image.mimeType)) {
                            void loadAndDecodePatientImage(image.id, "file");
                          }
                        }}
                        onClick={() => void openImage(image)}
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
                        {openingId === image.id ? (
                          <div className="absolute inset-0 flex items-center justify-center bg-background/50">
                            <Spinner className="size-6 opacity-60" />
                          </div>
                        ) : null}
                      </button>
                      <div className="flex flex-col gap-1 p-2">
                        <div className="flex items-center justify-center gap-1 text-xs">
                          <span className="truncate text-muted-foreground">
                            {patientImageCategoryLabel(image.category)}
                          </span>
                          <ImageCategoryPicker
                            subcategory={image.subcategory}
                            disabled={savingCategoryId === image.id}
                            onChange={(category, subcategory) =>
                              void changeCategory(image, category, subcategory)
                            }
                          />
                        </div>
                        <div className="text-center text-xs text-muted-foreground">
                          上传时间：
                          {formatPatientImageUploadTime(image.createdAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {loading ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
              <Spinner className="size-8 opacity-60" />
            </div>
          ) : null}
        </CardContent>
      </Card>
      <Card className="lg:w-64 lg:shrink-0">
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">就诊</span>
            <Button
              type="button"
              variant={visitFilter === "all" ? "default" : "outline"}
              onClick={() => setVisitFilter("all")}
            >
              全部
            </Button>
          </div>
          {!visits.length && visitFilter !== "none" && !timeline.length ? (
            <div className="text-muted-foreground">暂无就诊</div>
          ) : (
            <Timeline className="gap-y-0">
              {timeline.map((item) => (
                <TimelineItem key={item.key} className="items-stretch">
                  <TimelineTime className="w-24 items-start py-3">
                    {item.date}
                  </TimelineTime>
                  <TimelineIndicator
                    className={
                      visitFilter === item.visitId ? undefined : "bg-muted"
                    }
                  />
                  <TimelineContent className="flex-1 py-3">
                    <button
                      type="button"
                      className="text-left"
                      onClick={() => setVisitFilter(item.visitId)}
                    >
                      <TimelineTitle>{item.title}</TimelineTitle>
                      <div className="text-muted-foreground">
                        {item.count} 张
                      </div>
                    </button>
                  </TimelineContent>
                </TimelineItem>
              ))}
            </Timeline>
          )}
        </CardContent>
      </Card>
      <ImageUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        patientId={patientId}
        visits={visits}
        allowPdf={uploadPdf}
        defaultCategory={category === "all" ? "intraoral" : category}
        defaultVisitId={typeof visitFilter === "number" ? visitFilter : null}
        onSaved={load}
      />
      <ImageViewerDialog
        image={viewing}
        images={visible}
        visits={visits}
        onOpenChange={(open) => {
          if (!open) setViewing(null);
        }}
        onChanged={load}
      />
    </div>
  );
}
