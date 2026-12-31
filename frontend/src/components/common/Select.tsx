import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface SelectProps {
  id?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  title?: string;
  className?: string;
  menuClassName?: string;
  fullWidth?: boolean;
  disabled?: boolean;
  placeholder?: string;
}

export function Select({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  title,
  className = "",
  menuClassName = "",
  fullWidth = false,
  disabled = false,
  placeholder,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;
    const idx = options.findIndex((opt) => opt.value === value && !opt.disabled);
    setActiveIndex(idx >= 0 ? idx : options.findIndex((opt) => !opt.disabled));
    // Intentionally omit `options` so inline option arrays don't reset keyboard highlight on parent re-renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const moveActive = (dir: 1 | -1) => {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i++) {
      next = (next + dir + options.length) % options.length;
      if (!options[next].disabled) {
        setActiveIndex(next);
        return;
      }
    }
  };

  const handleSelect = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else moveActive(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      else moveActive(-1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (activeIndex >= 0 && options[activeIndex]) {
        handleSelect(options[activeIndex]);
      }
    }
  };

  return (
    <div ref={rootRef} className={`relative ${fullWidth ? "w-full" : "inline-block"}`}>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        title={title}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`flex items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-left text-[var(--text-primary)] transition-colors hover:border-[#58a6ff]/60 focus:outline-none focus:ring-1 focus:ring-[#58a6ff] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${
          fullWidth ? "w-full" : ""
        } ${className}`}
      >
        <span className="truncate">{selectedOption?.label ?? placeholder ?? value}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={`absolute z-50 mt-1 max-h-64 min-w-full w-max overflow-y-auto rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 shadow-xl ${menuClassName}`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <div
                key={opt.value}
                role="option"
                tabIndex={-1}
                aria-selected={isSelected}
                aria-disabled={opt.disabled || undefined}
                onMouseEnter={() => !opt.disabled && setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(opt);
                }}
                className={`flex items-center justify-between gap-3 rounded px-2.5 py-1.5 text-xs select-none transition-colors ${
                  opt.disabled
                    ? "opacity-45 cursor-not-allowed text-[var(--text-muted)]"
                    : isActive
                      ? "bg-[#1f6feb]/20 text-[var(--text-primary)] cursor-pointer"
                      : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                }`}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-[#58a6ff]" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
