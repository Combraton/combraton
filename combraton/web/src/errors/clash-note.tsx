import { TriangleAlertIcon } from "lucide-react";

/** A merge that found the person's own changes in the way: which files, and what to do. */
export function ClashNote({ files }: { readonly files: readonly string[] }) {
  return (
    <section
      role="alert"
      aria-label="Nothing was merged"
      className="flex flex-col gap-1.5 rounded-xl border border-error/48 bg-error-surface px-3 py-2 text-sm"
    >
      <p className="flex gap-2 font-medium">
        <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-error" />
        <span>Nothing was merged. These files changed in your project since the run began.</span>
      </p>
      <ul className="max-h-40 overflow-auto font-mono text-xs wrap-anywhere">
        {files.map((file) => (
          <li key={file}>{file}</li>
        ))}
      </ul>
      <p>Commit your changes to these files or set them aside, then merge again.</p>
    </section>
  );
}
