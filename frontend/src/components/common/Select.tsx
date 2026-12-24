import { Check, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

export type SelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type SelectProps = {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Visible label is rendered by the caller; pass its id so the trigger is named by it. */
  labelledBy?: string;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
};

/**
 * One dropdown for the whole app. The native <select> opens an OS menu whose
 * look depends on the platform (macOS draws its own sheet, Windows another),
 * so every list is rendered here as a listbox that matches the popover panels.
 */
export function Select({
  value,
  options,
  onChange,
  labelledBy,
  ariaLabel,
  title,
  disabled = false,
  className = "",
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const selected = options[selectedIndex];

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const openList = useCallback(() => {
    if (disabled) return;
    setActiveIndex(selectedIndex);
    setOpen(true);
  }, [disabled, selectedIndex]);

  const commit = useCallback(
    (index: number) => {
      const option = options[index];
      if (!option || option.disabled) return;
      onChange(option.value);
      close(true);
    },
    [close, onChange, options]
  );

  // outside click closes without stealing focus back
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [close, open]);

  // the listbox owns the keyboard while it is open
  useEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  // keep the highlighted option in view while arrowing through a long list
  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    node?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const step = (from: number, delta: number) => {
    const count = options.length;
    for (let i = 1; i <= count; i++) {
      const next = (from + delta * i + count * count) % count;
      if (!options[next].disabled) return next;
    }
    return from;
  };

  const firstEnabled = () => Math.max(0, options.findIndex((o) => !o.disabled));
  const lastEnabled = () => {
    for (let i = options.length - 1; i >= 0; i--) if (!options[i].disabled) return i;
    return 0;
  };

  const onTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openList();
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close(true);
    }
  };

  const onListKeyDown = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => step(i, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => step(i, -1));
        break;
      case "Home":
        e.preventDefault();
        setActiveIndex(firstEnabled());
        break;
      case "End":
        e.preventDefault();
        setActiveIndex(lastEnabled());
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        commit(activeIndex);
        break;
      case "Escape":
        e.preventDefault();
        close(true);
        break;
      case "Tab":
        close(false);
        break;
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        title={title}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onTriggerKeyDown}
        className="flex w-full items-center justify-between gap-2 min-h-8 px-3 text-xs rounded-md border border-[var(--border-control)] bg-[var(--bg-canvas)] text-[var(--text-primary)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span className="truncate">{selected?.label ?? value}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 text-[var(--text-muted)] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${baseId}-opt-${activeIndex}`}
          onKeyDown={onListKeyDown}
          className="popover-panel absolute left-0 top-full mt-1 z-30 min-w-full max-h-64 overflow-y-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] py-1 shadow-xl focus:outline-none"
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${baseId}-opt-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              onMouseEnter={() => !option.disabled && setActiveIndex(index)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commit(index)}
              className={`flex items-center justify-between gap-2 px-3 min-h-7 text-xs whitespace-nowrap ${
                option.disabled
                  ? "text-[var(--text-muted)] opacity-50 cursor-not-allowed"
                  : index === activeIndex
                  ? "bg-[var(--bg-canvas)] cursor-pointer"
                  : "cursor-pointer"
              } ${option.value === value ? "text-[var(--accent)] font-medium" : ""}`}
            >
              <span className="truncate">{option.label}</span>
              {option.value === value && <Check className="w-3.5 h-3.5 shrink-0" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
