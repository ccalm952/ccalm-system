export const MEDICAL_PHRASE_FIELDS = [
  "chiefComplaint",
  "presentIllness",
  "pastHistory",
  "oralExam",
  "auxiliaryExam",
  "diagnosis",
  "treatmentPlan",
  "treatment",
  "advice",
] as const;

export type MedicalPhraseField = (typeof MEDICAL_PHRASE_FIELDS)[number];

export type MedicalPhraseGroup = {
  label: string;
  phrases: string[];
};

export function isMedicalPhraseField(
  value: string,
): value is MedicalPhraseField {
  return (MEDICAL_PHRASE_FIELDS as readonly string[]).includes(value);
}

/** 词条去掉首尾空白和空行；同名字的分组合并并去重 */
export function normalizeMedicalPhraseGroups(
  groups: MedicalPhraseGroup[],
): MedicalPhraseGroup[] {
  const merged = new Map<string, string[]>();
  for (const group of groups) {
    const label = group.label.trim();
    if (!label) continue;
    const phrases = merged.get(label) ?? [];
    for (const raw of group.phrases) {
      const phrase = raw.trim();
      if (phrase && !phrases.includes(phrase)) phrases.push(phrase);
    }
    merged.set(label, phrases);
  }
  return [...merged]
    .filter(([, phrases]) => phrases.length > 0)
    .map(([label, phrases]) => ({ label, phrases }));
}

export function parseMedicalPhraseGroups(value: unknown): MedicalPhraseGroup[] {
  if (!Array.isArray(value)) return [];
  return normalizeMedicalPhraseGroups(
    value.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const raw = item as { label?: unknown; phrases?: unknown };
      return [
        {
          label: typeof raw.label === "string" ? raw.label : "",
          phrases: Array.isArray(raw.phrases)
            ? raw.phrases.filter(
                (phrase): phrase is string => typeof phrase === "string",
              )
            : [],
        },
      ];
    }),
  );
}
