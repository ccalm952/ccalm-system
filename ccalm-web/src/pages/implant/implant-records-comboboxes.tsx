import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function SingleSelect({
  options,
  value,
  onValueChange,
  placeholder,
  disabled = false,
}: {
  options: readonly string[];
  value: string;
  onValueChange: (v: string) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value || null}
      onValueChange={(v: string | null) => onValueChange(v ?? "")}
      disabled={disabled}
    >
      <SelectTrigger className="w-full" disabled={disabled}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((item) => (
            <SelectItem key={item} value={item}>
              {item}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function ToothBrandCombobox({
  brands,
  value,
  onValueChange,
}: {
  brands: string[];
  value: string;
  onValueChange: (v: string) => void;
}) {
  const items = value && !brands.includes(value) ? [value, ...brands] : brands;
  return (
    <SingleSelect
      options={items}
      value={value}
      onValueChange={onValueChange}
      placeholder="品牌"
    />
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
  const items = value && !models.includes(value) ? [value, ...models] : models;
  return (
    <SingleSelect
      options={items}
      value={value}
      onValueChange={onValueChange}
      placeholder={disabled ? "请先选择品牌" : "植体"}
      disabled={disabled}
    />
  );
}

/** 螺丝/基台（覆盖螺丝 / 型号等） */
export function ToothAbutmentCombobox({
  options,
  value,
  onValueChange,
}: {
  options: string[];
  value: string;
  onValueChange: (v: string) => void;
}) {
  return (
    <Combobox
      items={options}
      value={value || null}
      onValueChange={(v) => onValueChange(v ?? "")}
      onInputValueChange={(v) => onValueChange(v)}
    >
      <ComboboxInput placeholder="螺丝/基台" />
      <ComboboxContent>
        <ComboboxEmpty>暂无匹配，可直接输入新型号</ComboboxEmpty>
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
    <SingleSelect
      options={items}
      value={value}
      onValueChange={onValueChange}
      placeholder="植骨"
    />
  );
}
