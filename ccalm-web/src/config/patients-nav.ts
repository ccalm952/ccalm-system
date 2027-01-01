import { ROUTES } from "./routes";

export const patientsSubNavItems: { title: string; url: string }[] = [
  { title: "患者", url: ROUTES.patients.root },
  { title: "随访", url: ROUTES.followUps.root },
];
