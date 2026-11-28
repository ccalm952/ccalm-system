/** 配台人员只认全角逗号分隔（旧分隔靠迁移改库） */
export function splitStaffNames(raw: string): string[] {
  return raw
    .split("，")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinStaffNames(names: string[]): string {
  return names
    .map((s) => s.trim())
    .filter(Boolean)
    .join("，");
}

export function formatStaffNames(raw: string): string {
  return joinStaffNames(splitStaffNames(raw));
}
