import type { TreatmentEntry } from "../medical-records/record-rules";
import type { ToothEntry } from "./implant-emr";

/** 种植流程上次自动写入病历的内容；字段现值与它不同即医生改过，不再覆盖 */
export type ImplantSnapshot = {
  /** 种植处置行文字 */
  text: string;
  advice: string;
  remark: string;
  doctor: string;
  nurse: string;
  planItemId: number | null;
};

type SnapshotField = "advice" | "remark" | "doctor" | "nurse";

type RecordFields = Record<SnapshotField, string> & {
  treatment: TreatmentEntry[];
};

/** 医生没改过的字段跟随种植记录，改过的保留 */
function followOrKeep(current: string, previous: string, next: string): string {
  return current === previous ? next : current;
}

/** 只换掉种植处置行里自动生成的那段文字；没有种植行则追加 */
function replaceImplantEntry(
  entries: TreatmentEntry[],
  previousText: string,
  next: ToothEntry,
): TreatmentEntry[] {
  if (!entries.some((e) => e.implant)) {
    return [...entries, { ...next, implant: true }];
  }
  return entries.map((e) =>
    e.implant
      ? {
          ...e,
          teeth: next.teeth,
          text: e.text.includes(previousText)
            ? e.text.replace(previousText, () => next.text)
            : next.text,
        }
      : e,
  );
}

/** 种植记录变更后病历应有的内容 */
export function applyImplantToRecord(
  current: RecordFields,
  previous: ImplantSnapshot,
  next: Omit<ImplantSnapshot, "text" | "planItemId"> & { entry: ToothEntry },
): RecordFields {
  return {
    treatment: replaceImplantEntry(
      current.treatment,
      previous.text,
      next.entry,
    ),
    advice: followOrKeep(current.advice, previous.advice, next.advice),
    remark: followOrKeep(current.remark, previous.remark, next.remark),
    doctor: followOrKeep(current.doctor, previous.doctor, next.doctor),
    nurse: followOrKeep(current.nurse, previous.nurse, next.nurse),
  };
}

/** 种植记录删除后，从病历里去掉自动写入的内容，只留医生写的 */
export function removeImplantFromRecord(
  current: RecordFields,
  previous: ImplantSnapshot,
): Pick<RecordFields, "treatment" | "advice" | "remark"> {
  const treatment: TreatmentEntry[] = [];
  for (const { implant, ...entry } of current.treatment) {
    if (!implant || entry.labImpress || entry.labSeated) {
      treatment.push(entry);
      continue;
    }
    if (!entry.text.includes(previous.text)) continue;
    const text = entry.text.replace(previous.text, "").trim();
    if (text) treatment.push({ ...entry, text });
  }
  return {
    treatment,
    advice: followOrKeep(current.advice, previous.advice, ""),
    remark: followOrKeep(current.remark, previous.remark, ""),
  };
}
