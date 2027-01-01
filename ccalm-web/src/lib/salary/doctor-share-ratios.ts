import { api } from "@/lib/api";

import type { SalarySheetData } from "./types";

/** 职称含「医师」的按医生处理，护士不写入实收比例 */
export function isSalaryDoctor(title: string): boolean {
  return title.includes("医师");
}

/** 与营收分析相同：医生当月实收 / 当月总实收，比例保留到百分比两位小数 */
export function shareRatioFromReceived(
  received: number,
  total: number,
): number {
  if (!(total > 0) || !(received > 0)) return 0;
  return Math.round((received / total) * 10000) / 10000;
}

export function doctorShareRatiosFromRevenue(report: {
  received: number;
  doctors: { name: string; received: number }[];
}): Record<string, number> {
  const ratios: Record<string, number> = {};
  for (const row of report.doctors) {
    const name = row.name.trim();
    if (!name) continue;
    ratios[name] = shareRatioFromReceived(row.received, report.received);
  }
  return ratios;
}

/** 只改医生的实收比例；当月没有收费的医生记 0。护士不动。 */
export function applyDoctorShareRatiosToSheet(
  sheet: SalarySheetData,
  ratiosByName: Record<string, number>,
): SalarySheetData {
  let changed = false;
  const employees = sheet.employees.map((emp) => {
    if (!isSalaryDoctor(emp.title)) return emp;
    const shareRatio = ratiosByName[emp.name.trim()] ?? 0;
    if (emp.shareRatio === shareRatio) return emp;
    changed = true;
    return { ...emp, shareRatio };
  });
  return changed ? { ...sheet, employees } : sheet;
}

export async function fetchDoctorShareRatios(
  month: string,
): Promise<Record<string, number> | null> {
  try {
    const report = await api<{
      received: number;
      doctors: { name: string; received: number }[];
    }>("GET", `/salary/doctor-shares/${encodeURIComponent(month)}`, undefined, {
      salary: true,
    });
    return doctorShareRatiosFromRevenue(report);
  } catch {
    return null;
  }
}

export async function applyMonthDoctorShareRatios(
  month: string,
  sheet: SalarySheetData,
): Promise<SalarySheetData> {
  const ratios = await fetchDoctorShareRatios(month);
  if (!ratios) return sheet;
  return applyDoctorShareRatiosToSheet(sheet, ratios);
}
