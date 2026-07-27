import { cn } from "@/lib/utils";
import type { Dog, SizeGroup } from "@furbabies/shared";

/**
 * Initials rather than photos. Real dog photos would need network fetches the
 * scaffold has no business making, and a stable colour keyed off the dog's id
 * makes the board scannable — staff recognise Biscuit's tile before reading it.
 */
const PALETTE = [
  "bg-chart-1/18 text-chart-1",
  "bg-chart-2/18 text-chart-2",
  "bg-chart-3/18 text-chart-3",
  "bg-chart-4/22 text-chart-4",
  "bg-chart-5/18 text-chart-5",
];

function hueFor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

const SIZE_CLASSES = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-20 text-2xl",
} as const;

export function DogAvatar({
  dog,
  size = "md",
  className,
}: {
  dog: Pick<Dog, "id" | "name">;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const initials = dog.name.slice(0, 2).toUpperCase();

  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight",
        SIZE_CLASSES[size],
        hueFor(dog.id),
        className,
      )}
    >
      {initials}
    </span>
  );
}

const SIZE_GROUP_DOTS: Record<SizeGroup, string> = {
  SMALL: "bg-chart-2",
  MEDIUM: "bg-chart-3",
  LARGE: "bg-chart-1",
  GIANT: "bg-chart-5",
};

export function SizeDot({ sizeGroup }: { sizeGroup: SizeGroup }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-1.5 rounded-full", SIZE_GROUP_DOTS[sizeGroup])}
    />
  );
}
