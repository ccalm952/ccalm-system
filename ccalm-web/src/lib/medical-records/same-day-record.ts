export const SAME_DAY_RECORD_MESSAGE = "该患者当天已有病历";

export function findSameDayRecord<T extends { id: number; visitDate: string }>(
  records: T[],
  visitDate: string,
  excludeId?: number | null,
): T | undefined {
  return records.find(
    (record) =>
      record.visitDate === visitDate &&
      (excludeId == null || record.id !== excludeId),
  );
}
