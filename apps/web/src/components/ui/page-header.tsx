"use client";

import { cn } from "@/lib/utils";

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
};

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between gap-4 pb-2 md:pb-4">
      <div className="flex flex-col gap-1">
        {eyebrow && (
          <p className="text-xs uppercase tracking-[0.28em] text-saffron">
            {eyebrow}
          </p>
        )}
        <h1 className="text-3xl font-semibold">{title}</h1>
        {description && (
          <p className="mt-2 max-w-2xl text-sm text-muted">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex gap-2">{actions}</div>
      )}
    </header>
  );
}
