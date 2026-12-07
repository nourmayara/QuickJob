import type { IconName } from "@/components/recruiter/Icon";
import SoftIcon from "@/components/SoftIcon";
import RatingSummary from "@/components/reviews/RatingSummary";
export default function DashboardStat({ label, value, rawValue, metric, icon, description, ratingCount }: { label: string; value: string | number; rawValue: number | null; metric: string; icon: IconName; description: string; ratingCount?: number }) {
  return <div className="rq-stat"><div className="rq-stat-top"><span>{label}</span><SoftIcon name={icon} variant="glass" /></div>{ratingCount === undefined ? <strong data-kpi={metric} data-value={rawValue === null ? "" : rawValue}>{value}</strong> : <RatingSummary average={rawValue} count={ratingCount} />}<small>{description}</small></div>;
}
