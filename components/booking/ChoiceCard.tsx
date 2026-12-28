import { cn } from "@/lib/utils";

/** One option in a group of big tappable answers. */
export function ChoiceCard({
  selected,
  onClick,
  title,
  detail,
  icon: Icon,
  aside,
  disabled = false,
  compact = false,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  detail?: string;
  icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>;
  aside?: React.ReactNode;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      disabled={disabled}
      className={cn(
        "w-full rounded-xl border-2 text-left transition-all flex items-center gap-3 min-h-11",
        compact ? "px-3.5 py-2.5" : "p-4",
        selected ? "border-[#1B4F72] bg-[#1B4F72]/5" : "border-gray-200 hover:border-gray-300",
        disabled && "opacity-55 cursor-not-allowed hover:border-gray-200"
      )}
    >
      {Icon && <Icon className={cn("w-5 h-5 shrink-0", selected ? "text-[#1B4F72]" : "text-[#5A616B]")} aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className={cn("block font-semibold text-sm", selected ? "text-[#1B4F72]" : "text-[#44505E]")}>{title}</span>
        {detail && <span className="block text-xs text-[#5A616B] mt-0.5">{detail}</span>}
      </span>
      {aside && <span className="shrink-0 text-right text-xs font-semibold text-[#5A616B]">{aside}</span>}
    </button>
  );
}
