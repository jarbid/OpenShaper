/**
 * "Monthly costs covered" progress bar: how much of the month's running and
 * development costs supporters have covered so far.
 *
 * Reads the public monthly total from the site's Worker and shows it against
 * SUPPORT_MONTHLY_GOAL. Renders nothing until both exist, so a fork, a dev
 * server, the desktop app or a Worker that is not set up yet all show the plain
 * ask without a broken or empty bar. See docs/design/donations.md.
 */
import { cn } from '@openshaper/ui';
import { formatMoney, useSupportStats } from '../support-stats';
import { SUPPORT_GOAL_COVERS, SUPPORT_MONTHLY_GOAL } from '../support';

export function SupportBar({
  goal = SUPPORT_MONTHLY_GOAL,
  covers = SUPPORT_GOAL_COVERS,
  className,
}: {
  goal?: number;
  covers?: string;
  className?: string;
}) {
  const stats = useSupportStats(goal);
  if (!stats) return null;

  const pct = Math.min(100, Math.round((stats.total / goal) * 100));
  const reached = stats.total >= goal;
  const raised = formatMoney(stats.total, stats.currency);
  const target = formatMoney(goal, stats.currency);
  const supporters =
    stats.supporters === 1 ? '1 supporter' : `${stats.supporters.toLocaleString()} supporters`;

  return (
    <div className={cn('text-xs text-muted-foreground', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span>
          <span className="font-medium text-foreground">{raised}</span> of {target} monthly costs
          covered
        </span>
        {stats.supporters > 0 && <span className="shrink-0">{supporters}</span>}
      </div>
      <div
        role="progressbar"
        aria-label="Monthly costs covered"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5">
        {reached
          ? "This month's costs are covered. Thank you!"
          : `My goal: ${target} a month to cover ${covers}.`}
      </p>
    </div>
  );
}
