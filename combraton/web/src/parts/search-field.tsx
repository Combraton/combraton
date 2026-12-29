import { SearchIcon } from "lucide-react";

/** A field that searches while the person types. Escape empties it, and only then goes on. */
export function SearchField({
  label,
  value,
  onChange,
  list,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** The list under it that its keys go through, and the entry they are at. */
  readonly list?: { readonly id: string; readonly at: string | undefined };
}) {
  return (
    <label className="flex h-7.5 min-w-35 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-2.5 focus-within:ring-2 focus-within:ring-ring">
      <SearchIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        type="search"
        aria-label={label}
        {...(list && {
          role: "combobox",
          "aria-expanded": true,
          "aria-controls": list.id,
          "aria-activedescendant": list.at,
        })}
        placeholder={label}
        value={value}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // While an input method is open, Escape belongs to it.
          if (event.key !== "Escape" || value === "" || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.stopPropagation();
          onChange("");
        }}
        className="w-full min-w-0 appearance-none bg-transparent text-[0.8125rem] text-foreground outline-none placeholder:text-muted-foreground"
      />
    </label>
  );
}
