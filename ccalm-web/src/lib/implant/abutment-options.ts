/** 螺丝/基台下拉首项：覆盖螺丝 */
export const COVER_SCREW_OPTION = "覆盖螺丝";

/** 种植记录里填过的型号，并前置覆盖螺丝 */
export function abutmentOptions(used: string[]): string[] {
  return [
    COVER_SCREW_OPTION,
    ...used
      .filter((item) => item !== COVER_SCREW_OPTION)
      .sort((a, b) => a.localeCompare(b, "zh-CN")),
  ];
}

/** 牙位植骨下拉候选（空表示未植骨） */
export const GRAFT_OPTIONS = ["同期植骨", "分期植骨", "内提", "外提"] as const;
