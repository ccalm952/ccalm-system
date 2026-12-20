import { ChevronDown } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  PATIENT_IMAGE_CATEGORIES,
  patientImagePickerText,
  type PatientImageCategory,
} from "@/lib/patient-images/categories";

export function ImageCategoryPicker({
  subcategory,
  disabled,
  onChange,
}: {
  subcategory: string;
  disabled?: boolean;
  onChange: (category: PatientImageCategory, subcategory: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            className="inline-flex items-center text-primary disabled:opacity-50"
          />
        }
      >
        {patientImagePickerText(subcategory)}
        <ChevronDown className="size-3" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto min-w-36">
        <DropdownMenuGroup>
          <DropdownMenuLabel>影像大类</DropdownMenuLabel>
          {PATIENT_IMAGE_CATEGORIES.map((item) => (
            <DropdownMenuSub key={item.value}>
              <DropdownMenuSubTrigger onClick={() => onChange(item.value, "")}>
                {item.label}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuGroup>
                  <DropdownMenuLabel>影像小类</DropdownMenuLabel>
                  {item.children.map((child) => (
                    <DropdownMenuItem
                      key={child}
                      onClick={() => onChange(item.value, child)}
                    >
                      {child}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
