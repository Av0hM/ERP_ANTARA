import { DashboardMetric } from "@antara/contracts";
import { CountUp } from "@/components/motion/count-up";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";

interface ExtendedMetric {
  label: string;
  value: string;
  delta?: string;
  direction?: "up" | "down" | "flat";
  trend?: "up" | "down" | "neutral";
  icon?: React.ElementType;
}

const iconMap = {
  up: ArrowUpRight,
  down: ArrowDownRight,
  flat: ArrowRight,
};

export function MetricCard({ metric }: { metric: ExtendedMetric }) {
  const Icon = metric.icon ?? (metric.direction ? iconMap[metric.direction] : ArrowRight);

  return (
    <div className="card-dark rounded-[1.25rem] p-5">
      <p className="text-sm text-muted">{metric.label}</p>
      <div className="mt-3 flex items-end justify-between">
        <h3 className="text-3xl font-semibold">
          <CountUp id={metric.label} value={metric.value} />
        </h3>
        {metric.delta && (
          <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-saffron">
            <Icon className="size-4" />
            {metric.delta}
          </div>
        )}
      </div>
    </div>
  );
}