import { TrendingDown, TrendingUp } from "lucide-react";

type DeltaProps = {
  value: number | null;
  goodWhenUp: boolean; // income going up is good, expenses going up is not
};

export default function Delta({ value, goodWhenUp }: DeltaProps) {
  if (value === null) {
    return <p className="mt-2 text-xs text-slate-400">No data for last month</p>;
  }

  const up = value >= 0;
  const good = up === goodWhenUp;
  const Icon = up ? TrendingUp : TrendingDown;

  return (
    <div className="mt-2 flex items-center gap-2">
      <span
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${
          good ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"
        }`}
      >
        <Icon size={12} />
        {Math.abs(value).toFixed(0)}%
      </span>
      <span className="text-xs text-slate-500">vs last month</span>
    </div>
  );
}