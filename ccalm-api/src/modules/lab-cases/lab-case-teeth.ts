import { normalizeTeethFdiString } from "../medical-records/record-rules";

/**
 * 病历「已戴入」与加工件牙位是否对应。
 * 规范化后全等才算匹配；空牙位只匹配空牙位（活动义齿），绝不跨牙位兜底。
 */
export function labCaseTeethMatch(
  caseTeeth: string,
  seatingTeeth: string,
): boolean {
  const a = normalizeTeethFdiString(caseTeeth);
  const b = normalizeTeethFdiString(seatingTeeth);
  return a === b;
}
