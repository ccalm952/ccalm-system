import * as React from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import type { PatientMatch } from "@/components/patient-name-combobox";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { ROUTES } from "@/config/routes";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import { rememberRecentPatient } from "@/lib/patients/recent-patients";

function formatVisitDate(raw: string): string {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return raw.trim();
  return `${m[1]}/${m[2]}/${m[3]}`;
}

/** 页头全局患者搜索：姓名 / 手机 / 病历号，点选进入详情 */
export function HeaderPatientSearch() {
  const navigate = useNavigate();
  const anchorRef = React.useRef<HTMLDivElement>(null);
  const [query, setQuery] = React.useState("");
  const [matches, setMatches] = React.useState<PatientMatch[]>([]);
  const [open, setOpen] = React.useState(false);
  const trimmed = query.trim();
  const queryRef = React.useRef(query);
  queryRef.current = query;

  React.useEffect(() => {
    if (!trimmed) {
      setMatches([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api<{ list: PatientMatch[] }>(
        "GET",
        `/patients?q=${encodeURIComponent(trimmed)}&pageSize=10`,
      )
        .then((res) => {
          if (!cancelled) setMatches(res.list);
        })
        .catch((e: unknown) => toast.error(errorMessage(e)));
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  function openPatient(p: PatientMatch) {
    rememberRecentPatient({
      id: p.id,
      name: p.name,
      chartNo: p.chartNo,
    });
    setOpen(false);
    void navigate(ROUTES.patients.detail(p.id));
  }

  return (
    <Combobox
      items={matches}
      filter={null}
      value={null}
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setOpen(false);
          return;
        }
        // 空输入不打开下拉（组件默认聚焦就会开）
        setOpen(queryRef.current.trim().length > 0);
      }}
      itemToStringLabel={(p: PatientMatch) => p.name}
      inputValue={query}
      onInputValueChange={(v, details) => {
        if (details.reason === "input-change") {
          queryRef.current = v;
          setQuery(v);
          setOpen(v.trim().length > 0);
          return;
        }
        // 点清除钮才清空；失焦时的 input-clear 取消，保留已输入文本
        if (details.reason === "clear-press") {
          queryRef.current = "";
          setQuery("");
          setOpen(false);
          return;
        }
        if (details.reason === "input-clear") {
          details.cancel();
        }
      }}
      onValueChange={(p: PatientMatch | null) => {
        if (p) openPatient(p);
      }}
    >
      <div ref={anchorRef} className="w-full min-w-0">
        <ComboboxInput
          placeholder="姓名 / 手机 / 病历号"
          showTrigger={false}
          showClear={trimmed.length > 0}
          className="w-full"
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            if (matches.length === 1) {
              e.preventDefault();
              openPatient(matches[0]);
            }
          }}
        />
      </div>
      <ComboboxContent
        anchor={anchorRef}
        align="start"
        className="w-(--anchor-width) max-w-(--anchor-width) min-w-(--anchor-width)"
        style={{
          width: "var(--anchor-width)",
          minWidth: "var(--anchor-width)",
          maxWidth: "var(--anchor-width)",
        }}
      >
        <ComboboxEmpty>
          <span className="block w-full px-2 text-left">未找到匹配患者</span>
        </ComboboxEmpty>
        <ComboboxList>
          {(p: PatientMatch) => (
            <ComboboxItem
              key={p.id}
              value={p}
              className="flex-col items-start gap-0.5 py-2 pr-2"
            >
              <span className="font-medium">{p.name}</span>
              <span className="w-full truncate text-xs text-muted-foreground">
                {[p.gender, p.phone, p.chartNo].filter(Boolean).join(" · ")}
              </span>
              {p.lastVisitDate ? (
                <span className="w-full truncate text-xs text-muted-foreground">
                  最近就诊 {formatVisitDate(p.lastVisitDate)}
                </span>
              ) : null}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
