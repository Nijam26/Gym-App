import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Loader2, Search, X } from 'lucide-react';
import type { MemberListRow } from '@shared/types';
import { useAsync } from '../../hooks/useAsync';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { api } from '../../lib/api';
import { Avatar } from './Card';

export interface MemberPickerSelection {
  id: string;
  fullName: string;
  memberCode: string;
}

export function MemberPicker({
  value,
  onChange,
  label = 'Member',
  error,
  hint,
  disabled = false,
  autoFocus = false
}: {
  value: MemberPickerSelection | null;
  onChange: (member: MemberListRow | null) => void;
  label?: string;
  error?: string;
  hint?: string;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const inputId = useId();
  const listboxId = useId();
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 220);
  const inputRef = useRef<HTMLInputElement>(null);
  const trimmed = debouncedQuery.trim();
  const { data, loading, error: searchError } = useAsync<MemberListRow[]>(
    () => (value || trimmed.length < 1 ? Promise.resolve([]) : api().members.list({ q: trimmed, limit: 8 })),
    [trimmed, value?.id]
  );

  useEffect(() => {
    if (!value) return;
    setQuery('');
  }, [value]);

  function select(member: MemberListRow) {
    onChange(member);
    setQuery('');
  }

  function clear() {
    onChange(null);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  const results = data ?? [];
  const showMenu = !value && trimmed.length > 0;

  return (
    <div className="field member-picker">
      <label className="field__label" htmlFor={inputId}>
        {label}
      </label>
      {value ? (
        <div className="member-picker__selected">
          <Avatar name={value.fullName} size="sm" />
          <span className="member-picker__selected-text">
            <span className="member-picker__selected-name">{value.fullName}</span>
            <span className="member-picker__selected-code">{value.memberCode}</span>
          </span>
          {!disabled ? (
            <button type="button" className="member-picker__change" onClick={clear}>
              <X size={14} aria-hidden="true" />
              Change
            </button>
          ) : (
            <span className="member-picker__locked">Selected</span>
          )}
        </div>
      ) : (
        <div className="member-picker__search">
          <div className="input-wrap input-wrap--icon">
            {loading ? (
              <Loader2 size={16} className="input-wrap__icon btn-spin" aria-hidden="true" />
            ) : (
              <Search size={16} className="input-wrap__icon" aria-hidden="true" />
            )}
            <input
              ref={inputRef}
              id={inputId}
              className={`input${error ? ' input--invalid' : ''}`}
              type="text"
              role="combobox"
              aria-expanded={showMenu}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-invalid={error ? true : undefined}
              autoComplete="off"
              autoFocus={autoFocus}
              disabled={disabled}
              placeholder="Search by name, phone or member ID"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          {showMenu ? (
            <div className="member-picker__menu" id={listboxId} role="listbox" aria-label="Matching members">
              {searchError ? (
                <div className="member-picker__empty">Could not search members. {searchError}</div>
              ) : loading ? (
                <div className="member-picker__empty">Searching…</div>
              ) : results.length === 0 ? (
                <div className="member-picker__empty">No members match “{trimmed}”.</div>
              ) : (
                results.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    role="option"
                    aria-selected="false"
                    className="member-picker__option"
                    onClick={() => select(member)}
                  >
                    <Avatar name={member.fullName} size="sm" />
                    <span className="member-picker__option-text">
                      <span className="member-picker__option-name">{member.fullName}</span>
                      <span className="member-picker__option-meta">
                        {member.memberCode} · {member.phone}
                      </span>
                    </span>
                    <ChevronDown size={14} className="member-picker__option-arrow" aria-hidden="true" />
                  </button>
                ))
              )}
            </div>
          ) : null}
        </div>
      )}
      {error ? (
        <p className="field__error">{error}</p>
      ) : hint ? (
        <p className="field__hint">{hint}</p>
      ) : null}
    </div>
  );
}
