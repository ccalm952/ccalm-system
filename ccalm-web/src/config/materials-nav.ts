import { ROUTES } from "@/config/routes";

/** 资料分组下的子导航（侧栏与顶栏共用） */
export const materialsSubNavItems: { title: string; url: string }[] = [
  { title: "种植体对比", url: ROUTES.materials.implantCompare },
  { title: "收费项目", url: ROUTES.materials.feeItems },
  { title: "病历词条", url: ROUTES.materials.medicalPhrases },
];
