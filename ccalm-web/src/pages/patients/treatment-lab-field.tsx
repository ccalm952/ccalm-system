import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { LabCase } from "@/lib/lab-cases/types";
import type { TreatmentEntry } from "@/lib/medical-records/record-types";
import { formatTeeth, parseTeethStrict } from "@/lib/tooth-fdi";

function teethKey(teeth: string) {
  const parsed = parseTeethStrict(teeth);
  return parsed ? formatTeeth(parsed) : teeth.trim();
}

export function TreatmentLabField({
  entry,
  seatCases,
  onChange,
}: {
  entry: TreatmentEntry;
  seatCases: LabCase[];
  onChange: (patch: Partial<TreatmentEntry>) => void;
}) {
  const seatItems = seatCases.map((c) => ({
    value: String(c.id),
    label: [c.impressedAt, c.teeth].filter(Boolean).join(" "),
  }));

  function toggleSeat(checked: boolean) {
    if (!checked) {
      onChange({ labSeated: false, labSeatId: undefined });
      return;
    }
    if (!seatCases.length) {
      toast.warning("没有待戴入的加工件");
      return;
    }
    const matched = seatCases.find(
      (c) => teethKey(c.teeth) === teethKey(entry.teeth),
    );
    onChange({ labSeated: true, labSeatId: matched?.id });
  }

  return (
    <div className="flex flex-wrap items-center gap-4 text-sm">
      <label className="flex items-center gap-2">
        <Checkbox
          checked={entry.labImpress ?? false}
          onCheckedChange={(checked) =>
            onChange({ labImpress: checked === true })
          }
        />
        本次取模
      </label>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={entry.labSeated ?? false}
            onCheckedChange={(checked) => toggleSeat(checked === true)}
          />
          已戴入
        </label>
        {entry.labSeated ? (
          <Select
            items={seatItems}
            value={entry.labSeatId != null ? String(entry.labSeatId) : null}
            onValueChange={(v: string | null) => {
              if (v) onChange({ labSeatId: Number(v) });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="选择加工件" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {seatItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        ) : null}
      </div>
    </div>
  );
}
