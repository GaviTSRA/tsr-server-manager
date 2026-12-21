export function ProgressBar({ progress }: { progress: number }) {
  const internalProgress = Math.max(Math.min(progress, 1), 0);

  return (
    <div className="w-full px-2 py-1">
      <div className="w-full h-2 bg-black rounded-2xl border border-neutral-300">
        <div
          style={{ width: `${internalProgress * 100}%` }}
          className="h-full bg-blue-500 rounded-2xl transition-all duration-300"
        ></div>
      </div>
    </div>
  );
}
