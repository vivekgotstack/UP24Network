'use client';

import { Dialog } from 'radix-ui';
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react';
import { useId, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { regionTitle } from '@/lib/regions';
import {
  customLocation,
  editorialSearch,
  existingCityChoices,
  loadCityChoices,
  sectionChoices,
  stateChoices,
  type EditorialChoice,
} from '@/lib/newsroom/editorial-places';
import styles from './editorial-picker.module.css';

const RESULT_LIMIT = 36;
const DRAG_TYPE = 'application/x-up24-editorial-choice';

type PickerProps = {
  label: string;
  value: string;
  choices: readonly EditorialChoice[];
  choose: (value: string, region?: string) => void;
  searchHint: string;
  onOpen?: () => void;
  loading?: boolean;
  unavailable?: boolean;
  clearable?: boolean;
  custom?: 'city' | 'state';
  displayValue?: string;
};

function Picker({
  label,
  value,
  choices,
  choose,
  searchHint,
  onOpen,
  loading,
  unavailable,
  clearable,
  custom,
  displayValue = value,
}: PickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(RESULT_LIMIT);
  const [dragging, setDragging] = useState(false);
  const [adding, setAdding] = useState(false);
  const field = useId();
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLUListElement>(null);
  const normalizedQuery = editorialSearch(query);
  const words = normalizedQuery ? normalizedQuery.split(' ') : [];
  const matches = adding && !normalizedQuery ? [] :
    choices.filter(({ search }) => words.every((word) => search.includes(word)));
  const visible = matches.slice(0, limit);
  const customValue = custom && adding ? customLocation(custom, query) : '';

  function updateOpen(next: boolean) {
    setOpen(next);
    setQuery('');
    setLimit(RESULT_LIMIT);
    setDragging(false);
    setAdding(false);
    if (next) onOpen?.();
  }

  function select(next: string, region?: string) {
    choose(next, region);
    updateOpen(false);
  }

  function confirmCustom() {
    if (!customValue) return;
    const exact = matches.filter((choice) =>
      [choice.value, choice.label, ...(choice.aliases ?? [])].some(
        (name) => editorialSearch(name) === normalizedQuery,
      ),
    );
    if (exact.length > 1) {
      setAdding(false);
      return;
    }
    select(exact[0]?.value ?? customValue, exact[0]?.region);
  }

  function moveFocus(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = Array.from(
      results.current?.querySelectorAll<HTMLButtonElement>('button') ?? [],
    );
    if (!buttons.length) return;
    event.preventDefault();
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === 'ArrowDown' ? currentIndex + 1 : currentIndex - 1;
    if (nextIndex < 0) search.current?.focus();
    else buttons[Math.min(nextIndex, buttons.length - 1)].focus();
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const dropped = choices.find(({ id }) => id === event.dataTransfer.getData(DRAG_TYPE));
    setDragging(false);
    if (dropped) select(dropped.value, dropped.region);
  }

  return (
    <Dialog.Root open={open} onOpenChange={updateOpen}>
      <div className={styles.field}>
        <span>{label}</span>
        <Dialog.Trigger asChild>
          <Button
            type="button"
            variant="outline"
            className={styles.trigger}
            aria-label={`${label}: ${displayValue || 'Choose'}`}
          >
            <span>{displayValue || `Choose ${label.toLowerCase()}`}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </Button>
        </Dialog.Trigger>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.tray}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            search.current?.focus();
          }}
        >
          <header className={styles.header}>
            <div>
              <Dialog.Title>{adding ? `Custom ${custom}` : `Choose ${label.toLowerCase()}`}</Dialog.Title>
              <Dialog.Description>
                {adding ? (custom === 'state'
                  ? 'Enter the state name in English using letters, spaces or hyphens.'
                  : 'Enter the city, town or district name.') : searchHint}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="Close picker">
                <X size={19} />
              </Button>
            </Dialog.Close>
          </header>
          <div className={styles.search}>
            <label className="sr-only" htmlFor={field}>
              {adding ? `Custom ${custom}` : `Search ${label.toLowerCase()}`}
            </label>
            <Search size={17} aria-hidden="true" />
            <input
              ref={search}
              id={field}
              type="search"
              autoComplete="off"
              value={query}
              onKeyDown={(event) => {
                if (adding && event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  confirmCustom();
                } else moveFocus(event);
              }}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(RESULT_LIMIT);
              }}
              placeholder={adding ? `Enter ${custom} name` : `Search ${label.toLowerCase()}`}
            />
          </div>
          <div className={styles.scroll} aria-busy={loading} key={String(adding)}>
            {adding && (
              <div className={styles.footer}>
                <Button type="button" disabled={!customValue} onClick={confirmCustom}>
                  Use {custom}
                </Button>
                <Button type="button" variant="ghost" onClick={() => {
                  setAdding(false);
                  search.current?.focus();
                }}>Back to list</Button>
              </div>
            )}
            {loading && <p role="status">Loading Uttar Pradesh locations…</p>}
            {unavailable && (
              <p role="status">
                The full location directory could not load. Try reopening this picker.
              </p>
            )}
            {!visible.length && !loading && !adding && <p role="status">No matching {label.toLowerCase()}.</p>}
            <ul ref={results} aria-label={`${label} results`} onKeyDown={moveFocus}>
              {visible.map((choice) => (
                <li key={choice.id}>
                  <button
                    type="button"
                    className={styles.option}
                    aria-pressed={choice.value === value}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(DRAG_TYPE, choice.id);
                      event.dataTransfer.effectAllowed = 'copy';
                      setDragging(true);
                    }}
                    onDragEnd={() => setDragging(false)}
                    onClick={() => select(choice.value, choice.region)}
                  >
                    <span>
                      <strong>{choice.label}</strong>
                      {choice.detail && <small>{choice.detail}</small>}
                    </span>
                    {choice.value === value && <Check size={18} aria-hidden="true" />}
                  </button>
                </li>
              ))}
              {matches.length > visible.length && (
                <li>
                  <Button type="button" variant="ghost" onClick={() => setLimit(limit + RESULT_LIMIT)}>
                    Show more results
                  </Button>
                </li>
              )}
              {custom && !adding && !loading && (
                <li>
                  <button type="button" className={styles.option} onClick={() => {
                    setAdding(true);
                    search.current?.focus();
                  }}>
                    <strong>Custom {custom}…</strong>
                    <Plus size={18} aria-hidden />
                  </button>
                </li>
              )}
            </ul>
          </div>
          <footer className={styles.footer}>
            {clearable && value && (
              <Button type="button" variant="ghost" onClick={() => select('')}>
                Clear {label.toLowerCase()}
              </Button>
            )}
            <div
              className={styles.drop}
              data-dragging={dragging}
              onDragOver={(event) => {
                if (dragging) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'copy';
                }
              }}
              onDrop={drop}
            >
              Drop selection here
            </div>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function EditorialSectionPicker({
  value,
  choose,
}: {
  value: string;
  choose: (value: string) => void;
}) {
  return (
    <Picker
      label="Section"
      value={value}
      choices={sectionChoices}
      choose={choose}
      searchHint="Search for a section by its English or Hindi name."
    />
  );
}

export function EditorialCityPicker({
  value,
  choose,
  required,
}: {
  value: string;
  choose: (value: string, region?: string) => void;
  required: boolean;
}) {
  const [choices, setChoices] = useState(existingCityChoices);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');

  async function load() {
    if (state === 'ready' || state === 'loading') return;
    setState('loading');
    try {
      setChoices(await loadCityChoices());
      setState('ready');
    } catch {
      setState('unavailable');
    }
  }

  return (
    <Picker
      label="City"
      value={value}
      choices={choices}
      choose={choose}
      searchHint="Search a city, town or district."
      custom="city"
      clearable={!required}
      onOpen={() => void load()}
      loading={state === 'loading'}
      unavailable={state === 'unavailable'}
    />
  );
}

export function EditorialStatePicker({ value, choose }: {
  value: string;
  choose: (value: string) => void;
}) {
  const state = stateChoices.find((choice) => choice.value === value);
  return (
    <Picker
      label="State / regional edition"
      value={value}
      displayValue={state?.detail ?? state?.label ?? regionTitle({ slug: value, title: value }, 'en')}
      choices={stateChoices}
      choose={choose}
      searchHint="Search for a state in English or Hindi, or leave the edition unassigned."
      custom="state"
    />
  );
}
