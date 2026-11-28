/** Marks a page that isn't built yet. `task` matches the ID on the team task board. */
export function Placeholder({ title, task }: { title: string; task: string }) {
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-sm opacity-70">Coming soon (task {task}).</p>
    </div>
  );
}
