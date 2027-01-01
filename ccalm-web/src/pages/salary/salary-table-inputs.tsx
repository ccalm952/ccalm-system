import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { round2 } from "@/lib/salary/calc";

const SUMMARY_DECIMAL_DRAFT = /^\d*(\.\d{0,2})?$/;
const RATE_PERCENT_DRAFT = /^\d*(\.\d?)?$/;
const NUM_DRAFT = /^-?\d*\.?\d*$/;

function formatSummaryDecimalValue(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return String(n);
}

function formatRatePercent(ratio: number, decimals = 1): string {
  if (!Number.isFinite(ratio)) return "0";
  const factor = 10 ** decimals;
  const percent = Math.round(ratio * 100 * factor) / factor;
  return String(percent);
}

export function SummaryDecimalInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = React.useState(() =>
    formatSummaryDecimalValue(value),
  );
  const focusedRef = React.useRef(false);

  React.useEffect(() => {
    if (!focusedRef.current) {
      setDraft(formatSummaryDecimalValue(value));
    }
  }, [value]);

  return (
    <Input
      inputMode="decimal"
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const next = e.target.value;
        if (next === "" || SUMMARY_DECIMAL_DRAFT.test(next)) {
          setDraft(next);
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        const n = round2(Number(draft) || 0);
        onCommit(n);
        setDraft(formatSummaryDecimalValue(n));
      }}
    />
  );
}

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return String(n);
}

export function NumInput(props: {
  value: number;
  onChange: (n: number) => void;
}) {
  const { value, onChange } = props;
  const [draft, setDraft] = React.useState(() => formatNum(value));
  const focusedRef = React.useRef(false);

  React.useEffect(() => {
    if (!focusedRef.current) {
      setDraft(formatNum(value));
    }
  }, [value]);

  return (
    <Input
      inputMode="decimal"
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const next = e.target.value;
        if (next !== "" && !NUM_DRAFT.test(next)) return;
        setDraft(next);
        const n = Number(next);
        if (Number.isFinite(n)) onChange(n);
      }}
      onBlur={() => {
        focusedRef.current = false;
        const n = Number(draft);
        const safe = Number.isFinite(n) ? n : 0;
        onChange(safe);
        setDraft(formatNum(safe));
      }}
    />
  );
}

export function RatePercentInput(props: {
  value: number;
  onChange: (ratio: number) => void;
  decimals?: number;
}) {
  const { value, onChange, decimals = 1 } = props;
  const [draft, setDraft] = React.useState(() =>
    formatRatePercent(value, decimals),
  );
  const focusedRef = React.useRef(false);
  const draftPattern =
    decimals === 1
      ? RATE_PERCENT_DRAFT
      : new RegExp(`^\\d*(\\.\\d{0,${decimals}})?$`);

  React.useEffect(() => {
    if (!focusedRef.current) {
      setDraft(formatRatePercent(value, decimals));
    }
  }, [value, decimals]);

  return (
    <Input
      inputMode="decimal"
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const next = e.target.value;
        if (next === "" || draftPattern.test(next)) {
          setDraft(next);
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        const factor = 10 ** decimals;
        const percent = Math.round((Number(draft) || 0) * factor) / factor;
        const ratio = percent / 100;
        onChange(ratio);
        setDraft(formatRatePercent(ratio, decimals));
      }}
    />
  );
}

export function SalaryOutlineIconButton({
  onClick,
  children,
  "aria-label": ariaLabel,
}: {
  onClick: () => void;
  children: React.ReactNode;
  "aria-label"?: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="size-8"
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
