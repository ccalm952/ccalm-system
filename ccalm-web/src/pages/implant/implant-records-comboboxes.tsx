import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

export function ToothBrandCombobox({
  brands,
  value,
  onValueChange,
}: {
  brands: string[];
  value: string;
  onValueChange: (v: string) => void;
}) {
  return (
    <Combobox
      items={brands}
      value={value || null}
      onValueChange={(v) => onValueChange(v ?? "")}
    >
      <ComboboxInput placeholder="品牌" />
      <ComboboxContent>
        <ComboboxEmpty>库存中暂无品牌</ComboboxEmpty>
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

export function ToothModelCombobox({
  models,
  brand,
  value,
  onValueChange,
}: {
  models: string[];
  brand: string;
  value: string;
  onValueChange: (v: string) => void;
}) {
  const disabled = !brand.trim();
  return (
    <Combobox
      items={models}
      value={value || null}
      onValueChange={(v) => onValueChange(v ?? "")}
    >
      <ComboboxInput
        placeholder={disabled ? "请先选择品牌" : "植体"}
        disabled={disabled}
      />
      <ComboboxContent>
        <ComboboxEmpty>该品牌暂无库存型号</ComboboxEmpty>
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

/** 螺丝/基台（覆盖螺丝 / 型号等） */
export function ToothAbutmentCombobox({
  options,
  implantModel,
  value,
  onValueChange,
}: {
  options: string[];
  implantModel: string;
  value: string;
  onValueChange: (v: string) => void;
}) {
  const disabled = !implantModel.trim();
  const items =
    value && !options.includes(value) ? [value, ...options] : options;
  return (
    <Combobox
      items={items}
      value={value || null}
      onValueChange={(v) => onValueChange(v ?? "")}
    >
      <ComboboxInput
        placeholder={disabled ? "请先选择植体" : "螺丝/基台"}
        disabled={disabled}
      />
      <ComboboxContent>
        <ComboboxEmpty>暂无选项</ComboboxEmpty>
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

/** 植骨（空表示未植骨） */
export function ToothGraftCombobox({
  options,
  value,
  onValueChange,
}: {
  options: readonly string[];
  value: string;
  onValueChange: (v: string) => void;
}) {
  const items =
    value && !(options as readonly string[]).includes(value)
      ? [value, ...options]
      : [...options];
  return (
    <Combobox
      items={items}
      value={value || null}
      onValueChange={(v) => onValueChange(v ?? "")}
    >
      <ComboboxInput placeholder="植骨" />
      <ComboboxContent>
        <ComboboxEmpty>无选项</ComboboxEmpty>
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
