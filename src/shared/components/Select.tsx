import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  value: string;
  onChange?: (event: { target: { value: string } }) => void;
  onValueChange?: (value: string) => void;
  options?: SelectOption[];
  children?: React.ReactNode;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  'aria-label'?: string;
}

function extractOptions(children: React.ReactNode): SelectOption[] {
  const result: SelectOption[] = [];
  const walk = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (child) => {
      if (!child || typeof child === 'boolean') return;
      if (Array.isArray(child)) {
        walk(child);
        return;
      }
      if (React.isValidElement(child)) {
        if (child.type === React.Fragment) {
          walk((child.props as { children?: React.ReactNode }).children);
          return;
        }
        const props = child.props as {
          value?: string | number;
          disabled?: boolean;
          children?: React.ReactNode;
        };
        if (child.type === 'option' || props.value !== undefined) {
          const labelText =
            typeof props.children === 'string' || typeof props.children === 'number'
              ? String(props.children)
              : React.Children.toArray(props.children)
                  .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
                  .join('');
          result.push({
            value: props.value !== undefined ? String(props.value) : labelText,
            label: labelText,
            disabled: Boolean(props.disabled),
          });
        } else if (props.children) {
          walk(props.children);
        }
      }
    });
  };
  walk(children);
  return result;
}

export function Select({
  id,
  value,
  onChange,
  onValueChange,
  options: optionsProp,
  children,
  className = '',
  disabled = false,
  placeholder = 'Sélectionner...',
  'aria-label': ariaLabel,
}: SelectProps) {
  const generatedId = useId();
  const listboxId = `${id || generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    openUpward: boolean;
  } | null>(null);

  const options = useMemo(
    () => (optionsProp ? optionsProp : extractOptions(children)),
    [optionsProp, children]
  );

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value),
    [options, value]
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(272, openUpward ? spaceAbove : spaceBelow));
    const desiredWidth = Math.max(rect.width, 180);
    const width = Math.min(desiredWidth, window.innerWidth - 16);
    let left = rect.left;
    if (left + width > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - width - 8);
    }
    const top = openUpward ? rect.top - 6 : rect.bottom + 6;
    setCoords({ top, left, width, maxHeight, openUpward });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const selIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightedIndex(selIdx >= 0 ? selIdx : options.findIndex((o) => !o.disabled));

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, options, value, updatePosition]);

  const commitValue = (nextVal: string) => {
    setOpen(false);
    onValueChange?.(nextVal);
    onChange?.({ target: { value: nextVal } });
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const step = e.key === 'ArrowDown' ? 1 : -1;
      let idx = highlightedIndex;
      for (let i = 0; i < options.length; i++) {
        idx = (idx + step + options.length) % options.length;
        if (!options[idx]?.disabled) {
          setHighlightedIndex(idx);
          break;
        }
      }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      const opt = options[highlightedIndex];
      if (opt && !opt.disabled) {
        commitValue(opt.value);
      }
    }
  };

  // Detect if caller passed custom width/sizing classes so we preserve compact triggers cleanly
  const hasPadding = /\bp[xy]?-\d/.test(className);
  const hasBg = /\bbg-/.test(className);
  const hasWidth = /\b(w-|max-w-|flex-1)/.test(className);

  const baseTriggerClasses = [
    'inline-flex items-center justify-between gap-2 text-left rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-600/25 focus:border-indigo-600 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
    !hasBg ? 'bg-white dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-600' : '',
    !hasPadding ? 'px-3.5 py-2.5 text-sm' : '',
    !hasWidth ? 'w-full' : '',
    open ? 'ring-2 ring-indigo-600/25 border-indigo-600 dark:border-indigo-500' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={baseTriggerClasses}
      >
        <span className={`truncate ${selectedOption ? '' : 'text-slate-400'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform duration-150 ${
            open ? 'rotate-180 text-indigo-600 dark:text-indigo-400' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            data-select-portal="true"
            style={{
              position: 'fixed',
              top: coords.openUpward ? undefined : coords.top,
              bottom: coords.openUpward ? window.innerHeight - coords.top : undefined,
              left: coords.left,
              width: coords.width,
              maxHeight: coords.maxHeight,
              zIndex: 95,
            }}
            className="overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 shadow-xl shadow-slate-900/10 dark:shadow-black/45 p-1.5"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-slate-400">Aucune option disponible</div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                    onClick={() => !opt.disabled && commitValue(opt.value)}
                    className={`w-full text-left px-3 py-2 rounded-xl text-[13px] flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300 font-semibold'
                        : isHighlighted
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="leading-snug">{opt.label}</span>
                    {isSelected && (
                      <Check
                        className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </>
  );
}
