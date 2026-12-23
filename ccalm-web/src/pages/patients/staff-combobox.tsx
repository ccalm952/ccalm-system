import * as React from "react";

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api } from "@/lib/api";
import { joinStaffNames, splitStaffNames } from "@/lib/staff-names";

/** doctors=可预约；assistants=可配台；clinicians=医生+护士 */
export type StaffPool = "doctors" | "assistants" | "clinicians";

const poolCache: Record<StaffPool, Promise<string[]> | null> = {
  doctors: null,
  assistants: null,
  clinicians: null,
};

function loadPool(pool: StaffPool): Promise<string[]> {
  if (pool === "clinicians") {
    poolCache.clinicians ??= Promise.all([
      loadPool("doctors"),
      loadPool("assistants"),
    ])
      .then(([doctors, assistants]) => [
        ...new Set([...doctors, ...assistants]),
      ])
      .catch(() => {
        poolCache.clinicians = null;
        return [];
      });
    return poolCache.clinicians;
  }
  const path = pool === "doctors" ? "/patients/doctors" : "/patients/staff";
  poolCache[pool] ??= api<string[]>("GET", path).catch(() => {
    poolCache[pool] = null;
    return [];
  });
  return poolCache[pool];
}

/** 单人选择使用统一 Select；保留已有值，即使它不在当前人员池里 */
export function StaffSelect({
  value,
  onValueChange,
  placeholder,
  pool = "assistants",
}: {
  value: string;
  onValueChange: (v: string) => void;
  placeholder?: string;
  pool?: StaffPool;
}) {
  const [items, setItems] = React.useState<string[]>([]);

  React.useEffect(() => {
    let cancelled = false;
    void loadPool(pool).then((list) => {
      if (!cancelled) setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, [pool]);

  const options = React.useMemo(() => {
    const current = value.trim();
    return current && !items.includes(current) ? [current, ...items] : items;
  }, [items, value]);

  return (
    <Select
      items={options.map((name) => ({ value: name, label: name }))}
      value={value.trim() ? value : null}
      onValueChange={(next: string | null) => onValueChange(next ?? "")}
    >
      <SelectTrigger className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function StaffCombobox({
  value,
  onValueChange,
  placeholder,
  multiple = false,
  pool = "assistants",
}: {
  value: string;
  onValueChange: (v: string) => void;
  placeholder?: string;
  multiple?: boolean;
  pool?: StaffPool;
}) {
  const [items, setItems] = React.useState<string[]>([]);
  const chipsAnchor = useComboboxAnchor();

  React.useEffect(() => {
    let cancelled = false;
    void loadPool(pool).then((list) => {
      if (!cancelled) setItems(list);
    });
    return () => {
      cancelled = true;
    };
  }, [pool]);

  const selected = React.useMemo(
    () => (multiple ? splitStaffNames(value) : []),
    [multiple, value],
  );

  const listItems = React.useMemo(() => {
    if (!multiple) return items;
    const set = new Set(items);
    for (const name of selected) set.add(name);
    return [...set];
  }, [items, multiple, selected]);

  if (multiple) {
    return (
      <div className="w-full min-w-0">
        <Combobox
          items={listItems}
          multiple
          value={selected}
          onValueChange={(next) => onValueChange(joinStaffNames(next ?? []))}
        >
          <ComboboxChips ref={chipsAnchor} className="w-full">
            <ComboboxValue>
              {selected.map((item) => (
                <ComboboxChip key={item}>{item}</ComboboxChip>
              ))}
            </ComboboxValue>
            <ComboboxChipsInput
              placeholder={selected.length ? undefined : placeholder}
            />
          </ComboboxChips>
          <ComboboxContent
            anchor={chipsAnchor}
            align="center"
            className="w-[calc(var(--anchor-width)+6px)] min-w-[calc(var(--anchor-width)+6px)] data-[chips=true]:min-w-[calc(var(--anchor-width)+6px)]"
          >
            <ComboboxEmpty>暂无匹配</ComboboxEmpty>
            <ComboboxList className="p-[3px]">
              {(item: string) => (
                <ComboboxItem
                  key={item}
                  value={item}
                  className="rounded-[15px]"
                >
                  {item}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
    );
  }

  return (
    <Combobox
      items={items}
      value={value.trim() ? value : null}
      onValueChange={(next) => onValueChange(next ?? "")}
    >
      <ComboboxInput placeholder={placeholder} />
      <ComboboxContent>
        <ComboboxEmpty>暂无匹配</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
