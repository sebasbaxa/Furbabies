import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToneBadge } from "./status-badge";
import { formatCredits } from "@/lib/domain/credits";
import { formatDayWithRelative } from "@/lib/domain/time";
import type { CreditSummary } from "@/lib/api/billing";

/**
 * The balance shown here is *derived* from the ledger, never stored — see
 * `lib/domain/credits.ts`. The breakdown is shown because the booking flow
 * spends subscription credits before pack credits, and customers ask why.
 */
export function CreditBalanceCard({ summary }: { summary: CreditSummary }) {
  const { balance, bySource, expiringSoon } = summary;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Daycare credits
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-semibold tabular-nums tracking-tight">
            {balance}
          </span>
          <span className="text-sm text-muted-foreground">
            {balance === 1 ? "day" : "days"} available
          </span>
        </div>

        {balance > 0 && (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-muted/60 px-3 py-2">
              <dt className="text-xs text-muted-foreground">From your plan</dt>
              <dd className="font-medium tabular-nums">{bySource.subscription}</dd>
            </div>
            <div className="rounded-lg bg-muted/60 px-3 py-2">
              <dt className="text-xs text-muted-foreground">From day packs</dt>
              <dd className="font-medium tabular-nums">{bySource.pack}</dd>
            </div>
          </dl>
        )}

        {expiringSoon.length > 0 && (
          <div className="space-y-1.5">
            {expiringSoon.slice(0, 2).map((row) => (
              <div key={row.expiresOn} className="flex items-center gap-2 text-sm">
                <ToneBadge tone="warning">
                  {formatCredits(row.credits)} expiring
                </ToneBadge>
                <span className="text-muted-foreground">
                  {formatDayWithRelative(row.expiresOn)}
                </span>
              </div>
            ))}
          </div>
        )}

        {balance === 0 && (
          <p className="text-sm text-muted-foreground">
            No credits left — bookings will be charged to your card.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
