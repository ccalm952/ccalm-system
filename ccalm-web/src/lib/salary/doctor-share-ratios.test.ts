import { describe, expect, it } from "vitest";

import {
  applyDoctorShareRatiosToSheet,
  doctorShareRatiosFromRevenue,
  shareRatioFromReceived,
} from "./doctor-share-ratios";
import type { SalaryEmployeeInput, SalarySheetData } from "./types";

function employee(
  partial: Pick<
    SalaryEmployeeInput,
    "id" | "title" | "name" | "shareRatio" | "bonusMode"
  >,
): SalaryEmployeeInput {
  return {
    baseSalary: 0,
    plantingCount: 0,
    leaveDays: 0,
    housingFund: 0,
    deductionRate: 0,
    paySocialMedical: true,
    ...partial,
  };
}

function sheet(employees: SalaryEmployeeInput[]): SalarySheetData {
  return {
    summary: { totalIncome: 0, daysInMonth: 31, workingDays: 25 },
    leaveQuotas: { chen: 0, lu: 0, xu: 0 },
    employees,
    insurance: {
      pensionBase: 0,
      pensionEmployerRate: 0,
      pensionEmployerCount: 0,
      pensionPersonalRate: 0,
      pensionPersonalCount: 0,
      unemploymentBase: 0,
      unemploymentEmployerRate: 0,
      unemploymentEmployerCount: 0,
      unemploymentPersonalRate: 0,
      unemploymentPersonalCount: 0,
      injuryBase: 0,
      injuryEmployerRate: 0,
      injuryEmployerCount: 0,
      medicalBase: 0,
      medicalEmployerRate: 0,
      medicalEmployerCount: 0,
      medicalPersonalRate: 0,
      medicalPersonalCount: 0,
      maternityBase: 0,
      maternityEmployerRate: 0,
      maternityEmployerCount: 0,
    },
    housingFund: {
      base: 0,
      employerRate: 0,
      employerCount: 0,
      personalRate: 0,
      personalCount: 0,
    },
    costItems: {
      utilities: 0,
      rent: 0,
      materials: 0,
      planting: 0,
      processing: 0,
    },
    materialLines: [],
  };
}

describe("shareRatioFromReceived", () => {
  it("按当月总实收计算比例，并保留到百分比两位小数", () => {
    expect(shareRatioFromReceived(112510, 276420)).toBe(0.407);
    expect(shareRatioFromReceived(112660, 276420)).toBe(0.4076);
    expect(shareRatioFromReceived(0, 276420)).toBe(0);
    expect(shareRatioFromReceived(100, 0)).toBe(0);
  });
});

describe("doctorShareRatiosFromRevenue", () => {
  it("用收费医生实收除以当月总实收", () => {
    const ratios = doctorShareRatiosFromRevenue({
      received: 276420,
      doctors: [
        { name: "陈杰中", received: 112510 },
        { name: "高鹏飞", received: 83450 },
      ],
    });
    expect(ratios).toEqual({ 陈杰中: 0.407, 高鹏飞: 0.3019 });
  });
});

describe("applyDoctorShareRatiosToSheet", () => {
  it("只写入医生实收比例，护士保持原值", () => {
    const input = sheet([
      employee({
        id: "1",
        title: "执业医师",
        name: "骆群鸿",
        shareRatio: 0.28,
        bonusMode: "tiered",
      }),
      employee({
        id: "2",
        title: "助理医师",
        name: "吴彤",
        shareRatio: 0.01,
        bonusMode: "tiered",
      }),
      employee({
        id: "3",
        title: "护士",
        name: "陈美珍",
        shareRatio: 0,
        bonusMode: "chen_pool",
      }),
    ]);

    const next = applyDoctorShareRatiosToSheet(input, {
      骆群鸿: 0.4076,
      陈美珍: 0.1,
    });

    expect(next.employees.map((emp) => [emp.name, emp.shareRatio])).toEqual([
      ["骆群鸿", 0.4076],
      ["吴彤", 0],
      ["陈美珍", 0],
    ]);
  });

  it("比例未变则返回同一对象", () => {
    const input = sheet([
      employee({
        id: "1",
        title: "执业医师",
        name: "宁福月",
        shareRatio: 0.0426,
        bonusMode: "tiered",
      }),
    ]);
    expect(applyDoctorShareRatiosToSheet(input, { 宁福月: 0.0426 })).toBe(
      input,
    );
  });
});
