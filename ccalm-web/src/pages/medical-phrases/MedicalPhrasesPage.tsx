import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/lib/errorMessage";
import {
  FIELD_PHRASES,
  PHRASE_FIELD_LABELS,
  type PhraseField,
  type PhraseGroup,
} from "@/lib/medical-records/field-phrases";
import {
  saveFieldPhrases,
  usePhraseStore,
} from "@/lib/medical-records/phrase-store";

const PHRASE_FIELDS = Object.keys(PHRASE_FIELD_LABELS) as PhraseField[];

function cloneGroups(groups: PhraseGroup[]): PhraseGroup[] {
  return groups.map((group) => ({
    label: group.label,
    phrases: [...group.phrases],
  }));
}

export function MedicalPhrasesPage() {
  const store = usePhraseStore();
  const [field, setField] = React.useState<PhraseField>("oralExam");
  const [draft, setDraft] = React.useState<PhraseGroup[]>(() =>
    cloneGroups(store.overrides[field] ?? FIELD_PHRASES[field] ?? []),
  );
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setDraft(cloneGroups(store.overrides[field] ?? FIELD_PHRASES[field] ?? []));
    setDirty(false);
  }, [field, store.overrides]);

  const phraseCount = draft.reduce(
    (total, group) =>
      total + group.phrases.filter((phrase) => phrase.trim()).length,
    0,
  );

  function updateGroup(index: number, patch: Partial<PhraseGroup>) {
    setDraft((groups) =>
      groups.map((group, i) => (i === index ? { ...group, ...patch } : group)),
    );
    setDirty(true);
  }

  function addGroup() {
    setDraft((groups) => [...groups, { label: "", phrases: [""] }]);
    setDirty(true);
  }

  function removeGroup(index: number) {
    setDraft((groups) => groups.filter((_, i) => i !== index));
    setDirty(true);
  }

  async function save() {
    const cleaned = draft.map((group) => ({
      label: group.label.trim(),
      phrases: group.phrases
        .map((phrase) => phrase.trim())
        .filter((phrase) => phrase.length > 0),
    }));
    if (cleaned.some((group) => !group.label && group.phrases.length > 0)) {
      toast.error("请填写分组名称");
      return;
    }
    const groups = cleaned.filter((group) => group.label.length > 0);
    setSaving(true);
    try {
      const saved = await saveFieldPhrases(field, groups);
      setDraft(cloneGroups(saved));
      setDirty(false);
      toast.success("已保存");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>病历词条</CardTitle>
              <p className="text-sm text-muted-foreground">
                用于电子病历输入框的自动填充。每行一个词条，保存后立即生效。
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!store.loaded || !dirty || saving}
                onClick={() => void save()}
              >
                {saving ? "保存中..." : "保存"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap gap-2">
            {PHRASE_FIELDS.map((item) => (
              <Button
                key={item}
                type="button"
                variant={field === item ? "default" : "outline"}
                onClick={() => setField(item)}
              >
                {PHRASE_FIELD_LABELS[item]}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{PHRASE_FIELD_LABELS[field]}</span>
            <span>·</span>
            <span>{draft.length}个分组</span>
            <span>·</span>
            <span>{phraseCount}条词条</span>
            {dirty ? (
              <span className="text-destructive">有未保存修改</span>
            ) : null}
            {!store.loaded ? <span>加载中...</span> : null}
          </div>
          <div className="grid gap-3">
            {draft.map((group, groupIndex) => (
              <div
                key={groupIndex}
                className="grid gap-2 rounded-xl border bg-card p-3"
              >
                <div className="flex items-center gap-2">
                  <Input
                    className="max-w-xs"
                    value={group.label}
                    placeholder="分组名称"
                    onChange={(e) =>
                      updateGroup(groupIndex, { label: e.target.value })
                    }
                  />
                  <span className="text-sm text-muted-foreground">
                    {group.phrases.filter((phrase) => phrase.trim()).length}条
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="ml-auto"
                    aria-label="删除分组"
                    onClick={() => removeGroup(groupIndex)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <Textarea
                  className="min-h-24"
                  value={group.phrases.join("\n")}
                  placeholder="每行一个词条"
                  onChange={(e) =>
                    updateGroup(groupIndex, {
                      phrases: e.target.value.split(/\r?\n/),
                    })
                  }
                />
              </div>
            ))}
            {!draft.length ? (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                这个字段暂无词条
              </div>
            ) : null}
            <div>
              <Button type="button" variant="outline" onClick={addGroup}>
                <Plus />
                添加分组
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
