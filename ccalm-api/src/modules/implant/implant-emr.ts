import { splitImplantStaffNames } from "./implant-staff";

/** 旧版自动病历备注标记（新记录改为「术后 N 个月复查」） */
export const IMPLANT_EMR_REMARK = "从种植记录自动生成";

/** 二期月数 → 病历备注；空则空串（数字与中文之间空格） */
export function formatImplantPhase2Remark(
  months?: string | number | null,
): string {
  const raw = months == null ? "" : String(months).trim();
  if (!raw || !/^\d+$/.test(raw)) return "";
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return "";
  return `术后 ${n} 个月复查`;
}

/** 是否为种植流程可覆盖的病历备注（含旧标记与历史「五个月二期」等） */
export function isImplantManagedRemark(remark?: string | null): boolean {
  const r = typeof remark === "string" ? remark.trim() : "";
  if (!r) return false;
  if (r === IMPLANT_EMR_REMARK) return true;
  if (/^术后\s*\d+\s*个月复查$/.test(r)) return true;
  if (/^\d+\s*个月后二期$/.test(r)) return true;
  if (/^[一二三四五六七八九十百零\d]+个月后?二期/.test(r)) return true;
  if (/^\d+\s*个月后?二期/.test(r)) return true;
  return false;
}

/** 种植自动病历文案模板 */
export const IMPLANT_EMR_TEMPLATES = [
  "stage1_healing",
  "stage2_healing",
  "suture",
] as const;

export type ImplantEmrTemplate = (typeof IMPLANT_EMR_TEMPLATES)[number];

/** 默认一期；螺丝/基台由 abutment 字段原样写入 */
export const DEFAULT_IMPLANT_EMR_TEMPLATE: ImplantEmrTemplate =
  "stage1_healing";

export const IMPLANT_EMR_TEMPLATE_LABELS: Record<ImplantEmrTemplate, string> = {
  stage1_healing: "种植一期",
  stage2_healing: "二期螺丝/基台",
  suture: "拆线复诊",
};

export const COVER_SCREW = "覆盖螺丝";

export type ImplantToothFields = {
  toothNo?: string | null;
  implantBrand?: string | null;
  implantModel?: string | null;
  abutment?: string | null;
  graft?: string | null;
};

export type ToothEntry = { teeth: string; text: string };

export type ImplantPlanItemRef = {
  id: number;
  teeth: string;
  /** 计划组项目名拼接，用于正畸文案打分 */
  text: string;
};

const ORTHO_PLAN_RE = /正畸|矫正|矫治/;

function toothNumSet(value: string): Set<number> {
  return new Set(
    value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0),
  );
}

function fullWidthComma(s: string): string {
  return s.replace(/,/g, "，");
}

/** abutment / graft 写入病历：trim + 全角逗号，不做语义改写 */
function fieldEmrText(value?: string | null): string {
  const a = typeof value === "string" ? value.trim() : "";
  return a ? fullWidthComma(a) : "";
}

export function normalizeImplantEmrTemplate(
  value?: string | null,
): ImplantEmrTemplate {
  if (value == null || value === "") return DEFAULT_IMPLANT_EMR_TEMPLATE;
  if ((IMPLANT_EMR_TEMPLATES as readonly string[]).includes(value)) {
    return value as ImplantEmrTemplate;
  }
  return DEFAULT_IMPLANT_EMR_TEMPLATE;
}

/**
 * 按种植牙位匹配初诊治疗计划组（与 e看牙导入打分同思路，处置文案固定为「种植」）。
 * 无重叠则返回 null，不强行挂第一行。
 */
export function matchPlanItemForImplant(
  implantToothNos: string[],
  planItems: ImplantPlanItemRef[],
): number | null {
  const cureTeeth = toothNumSet(implantToothNos.join(","));
  if (!cureTeeth.size || !planItems.length) return null;

  let best: { id: number; score: number; ortho: boolean } | null = null;
  for (const plan of planItems) {
    const planTeeth = toothNumSet(plan.teeth);
    const inter = [...planTeeth].filter((n) => cureTeeth.has(n)).length;
    const specificity = planTeeth.size ? inter / planTeeth.size : 0;
    const orthoPlan = ORTHO_PLAN_RE.test(plan.text);
    let score = 0;
    if (!orthoPlan && inter > 0 && specificity >= 0.5) {
      score += 40 + specificity * 30;
    }
    if (orthoPlan && inter > 0) {
      score += 20;
    }
    if (score <= 0) continue;
    if (
      !best ||
      score > best.score ||
      (score === best.score && best.ortho && !orthoPlan) ||
      (score === best.score && orthoPlan === best.ortho && plan.id < best.id)
    ) {
      best = { id: plan.id, score, ortho: orthoPlan };
    }
  }
  return best?.id ?? null;
}

/** 全角逗号拼接牙位/品牌/植体/螺丝基台/植骨，跳过空段；段内半角 , 也改成全角 */
export function formatImplantTreatmentLine(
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

/**
 * 合并为一条处置：牙位图选中全部牙位，处置框内一行一颗牙。
 * 无牙位号的种植行跳过。
 */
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
  const raw =
    phase2Months == null ? "" : String(phase2Months).trim();
  const n =
    raw && /^\d+$/.test(raw) ? Number(raw) : DEFAULT_PHASE2_MONTHS;
  const months =
    Number.isFinite(n) && n >= 0 ? n : DEFAULT_PHASE2_MONTHS;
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

export function implantEmrDoctor(doctor?: string | null): string {
  return typeof doctor === "string" ? doctor.trim() : "";
}

export function implantEmrNurse(staff?: string | null): string {
  return splitImplantStaffNames(staff).join("、");
}
