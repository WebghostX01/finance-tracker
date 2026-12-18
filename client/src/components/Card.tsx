import type { ReactNode } from "react";

type CardProps = {
  title: string;
  icon?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export default function Card({ title, icon, className = "", children }: CardProps) {
  return (
    <section className={`flex flex-col rounded-xl border border-slate-200 bg-surface ${className}`}>
      <header className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
        {icon && <span className="text-slate-500">{icon}</span>}
        <h2 className="text-sm font-medium text-slate-700">{title}</h2>
      </header>
      <div className="flex-1 p-4">{children}</div>
    </section>
  );
}