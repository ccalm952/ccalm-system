import * as React from "react";
import dayjs from "dayjs";
import { ChevronLeft } from "lucide-react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { toast } from "sonner";

import { cn } from "cn";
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
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ROUTES } from "@/config/routes";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import {
  forgetRecentPatient,
  rememberRecentPatient,
} from "@/lib/patients/recent-patients";
import { usePatientTags } from "@/lib/patients/tags";
import { PatientChargesTab } from "./patient-charges-tab";
import type { PatientDetail, PatientTab } from "./patient-detail-types";
import { PatientFollowUpsTab } from "./patient-followups-tab";
import { PatientFormDialog } from "./patient-form-dialog";
import { PatientImagesTab } from "./patient-images-tab";
import { PatientInfoTab } from "./patient-info-tab";
import { PatientRecordsTab } from "./patient-records-tab";
import { PatientSidebar } from "./patient-sidebar";
import { PatientTagBadge } from "./patient-tag-badge";
import { PatientVisitsTab } from "./patient-visits-tab";

const TABS: { value: PatientTab; label: string }[] = [
  { value: "info", label: "患者信息" },
  { value: "visits", label: "就诊记录" },
  { value: "records", label: "电子病历" },
  { value: "images", label: "影像" },
  { value: "followUp", label: "随访" },
  { value: "charges", label: "收费" },
];

function parseTab(raw: string | null): PatientTab {
  return TABS.some((t) => t.value === raw) ? (raw as PatientTab) : "info";
}

function patientAge(patient: PatientDetail): number | null {
  if (patient.birthday) return dayjs().diff(dayjs(patient.birthday), "year");
  return patient.age;
}

export function PatientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const patientId = Number(id);
  const [searchParams, setSearchParams] = useSearchParams();
  const listQuery = new URLSearchParams();
  const listGroup = searchParams.get("group");
  const listTag = searchParams.get("tag");
  if (listGroup) listQuery.set("group", listGroup);
  if (listTag) listQuery.set("tag", listTag);
  const backHref = listQuery.toString()
    ? `${ROUTES.patients.root}?${listQuery.toString()}`
    : ROUTES.patients.root;
  const { me } = useAuth();
  const canViewCharge = can(me, "charge.view");
  const canViewRecord = can(me, "record.view");
  const visibleTabs = TABS.filter(
    (t) =>
      (t.value !== "charges" || canViewCharge) &&
      (t.value !== "records" || canViewRecord),
  );
  const requestedTab = parseTab(searchParams.get("tab"));
  const tab = visibleTabs.some((t) => t.value === requestedTab)
    ? requestedTab
    : "info";
  const focusRecord = Number(searchParams.get("record"));
  const focusVisit = Number(searchParams.get("visit"));
  const [patient, setPatient] = React.useState<PatientDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [editingRecord, setEditingRecord] = React.useState(false);
  const tags = usePatientTags();
  const load = React.useCallback(async () => {
    setLoading(true);
    setPatient((prev) => (prev?.id === patientId ? prev : null));
    try {
      const p = await api<PatientDetail>("GET", `/patients/${patientId}`);
      setPatient(p);
      rememberRecentPatient({ id: p.id, name: p.name, chartNo: p.chartNo });
    } catch (e) {
      toast.error(errorMessage(e));
      setPatient(null);
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  function openTab(next: PatientTab, recordId?: number) {
    const params = new URLSearchParams(searchParams);
    params.delete("tab");
    params.delete("record");
    params.delete("visit");
    if (next !== "info") params.set("tab", next);
    if (recordId != null) params.set("record", String(recordId));
    setSearchParams(params);
  }

  async function confirmDelete() {
    if (!patient) return;
    try {
      await api("DELETE", `/patients/${patient.id}`);
      forgetRecentPatient(patient.id);
      toast.success("已删除");
      setDeleteOpen(false);
      navigate(backHref);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const age = patient ? patientAge(patient) : null;

  return (
    <div className="flex gap-4 p-4 md:p-6">
      <PatientSidebar
        defaultTab="recent"
        currentId={patientId}
        onTagsChanged={() => void load()}
      />
      <div
        key={patientId}
        className={cn(
          "flex min-w-0 flex-1 flex-col gap-4",
          editingRecord && "md:h-[calc(100svh-6.5rem)]",
        )}
      >
        {loading && !patient ? (
          <div className="flex flex-1 items-center justify-center py-20">
            <Spinner className="size-8 opacity-60" />
          </div>
        ) : null}
        {patient ? (
          <>
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 pl-2.5">
                <span className="text-[22px] font-medium">{patient.name}</span>
                {patient.chartNo ? (
                  <span className="hidden text-muted-foreground md:inline">
                    {patient.chartNo}
                  </span>
                ) : null}
                {patient.gender ? <span>{patient.gender}</span> : null}
                {age != null ? <span>{age}岁</span> : null}
                {patient.phone ? (
                  <span className="hidden md:inline">{patient.phone}</span>
                ) : null}
                {patient.tags.map((tag) => (
                  <PatientTagBadge key={tag} name={tag} tags={tags} />
                ))}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  nativeButton={false}
                  render={<Link to={backHref} />}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(true)}
                >
                  编辑
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="max-md:hidden"
                  onClick={() => setDeleteOpen(true)}
                >
                  删除患者
                </Button>
              </div>
            </div>

            <Tabs
              value={tab}
              onValueChange={(v) => {
                if (visibleTabs.some((t) => t.value === v)) {
                  openTab(v as PatientTab);
                }
              }}
            >
              <TabsList variant="line">
                {visibleTabs.map((t) => (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className={
                      t.value === "visits" ||
                      t.value === "followUp" ||
                      t.value === "charges"
                        ? "max-md:hidden"
                        : undefined
                    }
                  >
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            {tab === "info" ? <PatientInfoTab patient={patient} /> : null}
            {tab === "visits" ? (
              <PatientVisitsTab patientId={patient.id} onOpenTab={openTab} />
            ) : null}
            {tab === "records" ? (
              <PatientRecordsTab
                patientId={patient.id}
                patient={patient}
                focusRecordId={focusRecord > 0 ? focusRecord : null}
                focusVisitId={focusVisit > 0 ? focusVisit : null}
                onEditingChange={setEditingRecord}
              />
            ) : null}
            {tab === "images" ? (
              <PatientImagesTab patientId={patient.id} />
            ) : null}
            {tab === "followUp" ? (
              <PatientFollowUpsTab patientId={patient.id} />
            ) : null}
            {tab === "charges" ? (
              <PatientChargesTab patientId={patient.id} />
            ) : null}

            <PatientFormDialog
              open={dialogOpen}
              onOpenChange={setDialogOpen}
              patientId={patient.id}
              initial={patient}
              onSaved={load}
            />

            <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>删除患者</AlertDialogTitle>
                  <AlertDialogDescription>
                    确定删除{patient.name}吗？其收费、病历、就诊记录会一并删除。
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>取消</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void confirmDelete()}>
                    确定
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : null}
      </div>
    </div>
  );
}
