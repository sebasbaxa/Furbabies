import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { DogAvatar } from "./dog-avatar";
import { VaccinationBadge } from "./vaccination-badge";
import { SIZE_LABELS } from "@furbabies/shared";
import { cn } from "@/lib/utils";
import type { Dog } from "@furbabies/shared";

export function dogAgeLabel(dog: Dog): string {
  const dob = new Date(dog.dateOfBirth);
  const now = new Date();
  const months =
    (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());

  if (months < 12) return `${months} mo`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return rem === 0 ? `${years} yr` : `${years} yr ${rem} mo`;
}

export function DogCard({
  dog,
  href,
  className,
}: {
  dog: Dog;
  href?: string;
  className?: string;
}) {
  const body = (
    <Card
      className={cn(
        "h-full gap-0 py-4 transition-colors",
        href && "hover:border-primary/40 hover:bg-accent/40",
        className,
      )}
    >
      <CardContent className="flex items-start gap-3 px-4">
        <DogAvatar dog={dog} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold">{dog.name}</p>
            {!dog.isActive && (
              <span className="text-xs text-muted-foreground">(inactive)</span>
            )}
          </div>
          <p className="truncate text-sm text-muted-foreground">{dog.breed}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {SIZE_LABELS[dog.sizeGroup]} · {dog.weightLb} lb · {dogAgeLabel(dog)}
          </p>
          <div className="mt-2">
            <VaccinationBadge dog={dog} />
          </div>
        </div>
      </CardContent>
    </Card>
  );

  return href ? (
    <Link href={href} className="block focus-visible:outline-none">
      {body}
    </Link>
  ) : (
    body
  );
}
