import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { tagBadgeStyle, type PatientTag } from "@/lib/patients/tags";

export function PatientTagBadge({
  name,
  tags,
}: {
  name: string;
  tags: PatientTag[];
}) {
  const tag = tags.find((t) => t.name === name);
  const color = tag?.color;
  const label = tag?.abbreviation || name;
  const badge = (
    <Badge
      variant="secondary"
      className="size-8 px-0"
      style={color ? tagBadgeStyle(color) : undefined}
    >
      {label}
    </Badge>
  );
  if (label === name) return badge;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>
        {badge}
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}
