/** 螺丝/基台下拉首项：覆盖螺丝 */
export const COVER_SCREW_OPTION = "覆盖螺丝";

/** 按植体型号直径给出螺丝/基台候选，并前置覆盖螺丝 */
export function abutmentOptionsForImplant(
  _brand: string,
  implantModel: string,
): string[] {
  const prefix = implantModel.trim().match(/^(\d{2})/)?.[1];
  const byDiameter: Record<string, string[]> = {
    "35": ["302R", "304R", "307R", "352R", "354R", "357R"],
    "40": ["402R", "404R", "407R"],
    "45": ["452R", "454R", "457R", "502R", "504R", "507R"],
    "50": ["502R", "504R", "507R"],
    "60": ["602R", "604R", "607R"],
  };
  const healingModels =
    prefix && byDiameter[prefix]?.length
      ? byDiameter[prefix]
      : ["402R", "407R", "502R", "507R"];
  return [COVER_SCREW_OPTION, ...healingModels];
}

/** 牙位植骨下拉候选（空表示未植骨） */
export const GRAFT_OPTIONS = ["同期植骨", "分期植骨"] as const;
