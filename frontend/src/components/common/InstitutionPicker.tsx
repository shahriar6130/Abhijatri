import React, { useId, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { formatNumber, pick } from '../../utils/format';

export type InstitutionItem = { id: string; name_en: string; name_bn: string | null };

/** Every word of the search must appear in the English or Bangla name, in any order; the chosen one always stays. */
export function matchInstitutions<T extends InstitutionItem>(items: T[], search: string, selectedId = ''): T[] {
  const words = search.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((item) => item.id === selectedId || words.every((word) => `${item.name_en} ${item.name_bn ?? ''}`.toLowerCase().includes(word)));
}

const box = 'w-full min-h-11 rounded-xl border border-surface-muted/40 bg-white/70 dark:bg-dark-surface-2 px-3 py-2.5 text-sm';

/**
 * #201: one control for the institution. Type to narrow the list, pick with the mouse or the arrow keys and Enter.
 * The last option is always "My institution is not listed", which lets the form show its free-text name field.
 * Follows the ARIA combobox pattern: focus stays in the box and the highlighted option is `aria-activedescendant`.
 */
export const InstitutionPicker: React.FC<{
  id: string; items: InstitutionItem[]; value: string; notListed: boolean; onChange: (id: string, notListed: boolean) => void;
}> = ({ id, items, value, notListed, onChange }) => {
  const { t, language } = useLanguage();
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null); // null: not typing, so the box shows the choice
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const chosen = items.find((item) => item.id === value);
  const notListedLabel = t('আমার প্রতিষ্ঠান তালিকায় নেই', 'My institution is not listed');
  const shown = query ?? (chosen ? pick(language, chosen.name_bn, chosen.name_en) : notListed ? notListedLabel : '');
  const matches = query ? matchInstitutions(items, query) : items;
  const options: { key: string; label: string }[] = [...matches.map((item) => ({ key: item.id, label: pick(language, item.name_bn, item.name_en) })), { key: '', label: notListedLabel }];

  const optionId = (index: number) => `${listId}-${index}`;
  const show = (index: number) => {
    setActive(index);
    list.current?.querySelector(`#${CSS.escape(optionId(index))}`)?.scrollIntoView({ block: 'nearest' });
  };
  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.key, option.key === '');
    setQuery(null); setOpen(false);
  };
  const close = () => { setQuery(null); setOpen(false); };

  return (
    <div className="relative">
      <input
        id={id} type="text" role="combobox" autoComplete="off" className={box}
        aria-autocomplete="list" aria-expanded={open} aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        placeholder={t('নাম লিখে খুঁজুন, যেমন ঢাকা বিশ্ববিদ্যালয়', 'Type to search, e.g. University of Dhaka')}
        value={shown}
        onFocus={(event) => event.target.select()}
        onClick={() => setOpen(true)}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }}
        onBlur={close}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') { event.preventDefault(); if (!open) { setOpen(true); setActive(0); } else show(Math.min(active + 1, options.length - 1)); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); if (open) show(Math.max(active - 1, 0)); }
          else if (event.key === 'Enter' && open) { event.preventDefault(); choose(active); }
          else if (event.key === 'Escape' && open) { event.preventDefault(); close(); }
        }}
      />
      <span className="sr-only" aria-live="polite">{open && query ? t(`${formatNumber(matches.length, language)}টি মিল`, `${matches.length} match${matches.length === 1 ? '' : 'es'}`) : ''}</span>
      <ul
        ref={list} id={listId} role="listbox" aria-label={t('শিক্ষাপ্রতিষ্ঠান', 'Institutions')} hidden={!open}
        className="absolute z-20 mt-1 w-full max-h-64 overflow-y-auto rounded-xl border border-border bg-surface dark:bg-dark-surface-2 shadow-lg py-1 text-sm"
      >
        {options.map((option, index) => (
          <li
            key={option.key || 'not-listed'} id={optionId(index)} role="option"
            aria-selected={option.key ? option.key === value : notListed}
            className={`px-3 py-2.5 cursor-pointer ${index === active ? 'bg-primary/10' : ''} ${option.key ? '' : 'border-t border-border font-semibold'}`}
            onMouseDown={(event) => event.preventDefault()} // keep focus in the box
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
          >{option.label}</li>
        ))}
      </ul>
    </div>
  );
};
