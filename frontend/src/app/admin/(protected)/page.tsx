import { StatCard } from "@/components/ui/StatCard";

export default function AdminHomePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">Welcome</h1>
        <p className="mt-1 text-base text-ink-muted">
          The admin map and property tools will be added in the next step.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Status" value="Ready" hint="Signed in securely" />
      </div>
    </div>
  );
}
