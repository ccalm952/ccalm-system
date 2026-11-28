/**
 * 与 ccalm-api/src/modules/implant/implant-emr.ts 对齐：
 * 弹窗预览用；真正写入病历以服务端为准。
 */

export const IMPLANT_EMR_TEMPLATES = [
  "stage1_healing",
  "stage2_healing",
  "suture",
] as const;

export type ImplantEmrTemplate = (typeof IMPLANT_EMR_TEMPLATES)[number];

/** 默认一期；螺丝/基台由 abutment 字段原样写入 */
export const DEFAULT_IMPLANT_EMR_TEMPLATE: ImplantEmrTemplate =
  "stage1_healing";

export const COVER_SCREW = "覆盖螺丝";

/** 二期月数 → 病历备注；空则空串 */
export function formatImplantPhase2Remark(
  months?: string | number | null,
): string {
  const raw = months == null ? "" : String(months).trim();
  if (!raw || !/^\d+$/.test(raw)) return "";
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return "";
  return `术后 ${n} 个月复查`;
}

export type ImplantToothFields = {
  toothNo?: string | null;
  implantBrand?: string | null;
  implantModel?: string | null;
  abutment?: string | null;
  graft?: string | null;
};

export type ToothEntry = { teeth: string; text: string };

function fullWidthComma(s: string): string {
  return s.replace(/,/g, "，");
}

/** abutment / graft 写入病历：trim + 全角逗号，不做语义改写 */
function fieldEmrText(value?: string | null): string {
  const a = typeof value === "string" ? value.trim() : "";
  return a ? fullWidthComma(a) : "";
}

function formatImplantTreatmentLine(
  tooth: ImplantToothFields,
): string | null {
  const parts = [
    tooth.toothNo,
    tooth.implantBrand,
    tooth.implantModel,
    tooth.abutment,
    tooth.graft,
  ]
    .map((s) => (typeof s === "string" ? s.trim().replace(/,/g, "，") : ""))
    .filter(Boolean);
  return parts.length ? parts.join("，") : null;
}

function implantSpec(tooth: ImplantToothFields): string {
  return [tooth.implantBrand, tooth.implantModel]
    .map((s) => (typeof s === "string" ? s.trim().replace(/,/g, "，") : ""))
    .filter(Boolean)
    .join(" ");
}

/** 一期：局麻下 牙位 种植一期，品牌，型号，植骨，螺丝/基台，缝合，术后片就位可。 */
function formatStage1TreatmentLine(tooth: ImplantToothFields): string {
  const toothNo = tooth.toothNo!.trim();
  const brand = tooth.implantBrand?.trim().replace(/,/g, "，") ?? "";
  const model = tooth.implantModel?.trim().replace(/,/g, "，") ?? "";
  const graft = fieldEmrText(tooth.graft);
  return [
    `局麻下 ${toothNo} 种植一期`,
    brand,
    model,
    graft,
    fieldEmrText(tooth.abutment),
    "缝合",
    "术后片就位可。",
  ]
    .filter(Boolean)
    .join("，");
}

function formatTemplateTreatmentLine(
  tooth: ImplantToothFields,
  template: ImplantEmrTemplate,
): string | null {
  const toothNo = tooth.toothNo?.trim() ?? "";
  if (!toothNo) return null;

  const spec = implantSpec(tooth);
  const abutmentText = fieldEmrText(tooth.abutment);
  const graft = fieldEmrText(tooth.graft);

  switch (template) {
    case "stage1_healing":
      return formatStage1TreatmentLine({ ...tooth, toothNo });
    case "stage2_healing": {
      const body = [
        spec ? `原植体 ${spec}` : "",
        abutmentText ? `安装${abutmentText}` : "",
      ]
        .filter(Boolean)
        .join("，");
      const base = body
        ? `局麻下 ${toothNo} 种植二期：${body}，软组织成形，缝合；拍片确认就位。`
        : `局麻下 ${toothNo} 种植二期：软组织成形，缝合；拍片确认就位。`;
      return graft ? `${base}（${graft}）` : base;
    }
    case "suture": {
      const base = `${toothNo} 拆线，创面愈合可。`;
      return graft ? `${base}（${graft}）` : base;
    }
    default:
      return formatImplantTreatmentLine({ ...tooth, toothNo });
  }
}

/** 按牙位去重，后出现的覆盖先前的 */
export function uniqueImplantTeeth(
  teeth: ImplantToothFields[],
): ImplantToothFields[] {
  const map = new Map<string, ImplantToothFields>();
  for (const tooth of teeth) {
    const toothNo = tooth.toothNo?.trim() ?? "";
    if (!toothNo) continue;
    map.set(toothNo, { ...tooth, toothNo });
  }
  return [...map.values()];
}

export function buildImplantTreatmentEntries(
  teeth: ImplantToothFields[],
  template: ImplantEmrTemplate = DEFAULT_IMPLANT_EMR_TEMPLATE,
): ToothEntry[] {
  const lines: string[] = [];
  const toothNos: string[] = [];
  for (const tooth of uniqueImplantTeeth(teeth)) {
    const toothNo = tooth.toothNo!.trim();
    const text = formatTemplateTreatmentLine({ ...tooth, toothNo }, template);
    if (!text) continue;
    toothNos.push(toothNo);
    lines.push(text);
  }
  if (!lines.length) return [];
  return [{ teeth: toothNos.join(","), text: lines.join("\n") }];
}

const DEFAULT_PHASE2_MONTHS = 5;

function stage1Advice(phase2Months?: string | number | null): string {
  const raw = phase2Months == null ? "" : String(phase2Months).trim();
  const n = raw && /^\d+$/.test(raw) ? Number(raw) : DEFAULT_PHASE2_MONTHS;
  const months = Number.isFinite(n) && n >= 0 ? n : DEFAULT_PHASE2_MONTHS;
  return `咬紧纱布 30 分钟后吐出，24 小时内不漱口刷牙，术后 24 小时内冷敷，48 小时后改热敷，遵医嘱口服抗生素及止痛药，7 天后拆线，术区避免受力，勿佩戴原活动义齿压迫术区，术后 ${months} 个月复查，如出现剧烈疼痛，明显肿胀，出血不止或发热及时就诊。`;
}

export function buildImplantAdvice(
  template: ImplantEmrTemplate = DEFAULT_IMPLANT_EMR_TEMPLATE,
  phase2Months?: string | number | null,
): string {
  switch (template) {
    case "stage1_healing":
      return stage1Advice(phase2Months);
    case "stage2_healing":
      return "勿触术区；软食；保持口腔清洁；异常随诊；约期上部修复。";
    case "suture":
      return "保持口腔清洁；按医嘱复诊；异常随诊。";
    default:
      return "";
  }
}
