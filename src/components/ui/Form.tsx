import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertCircle, ChevronDown, Search } from 'lucide-react';

function describedBy(id: string, error?: string, hint?: string): string | undefined {
  if (!error && !hint) return undefined;
  return error ? `${id}-error` : `${id}-hint`;
}

export function FormGrid({ children }: { children: ReactNode }) {
  return <div className="form-grid">{children}</div>;
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert">
      <AlertCircle size={16} aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export function FormHint({ children }: { children: ReactNode }) {
  return <p className="field__hint">{children}</p>;
}

interface FieldExtras {
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement>, FieldExtras {
  icon?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, error, hint, required, icon, id: idProp, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  return (
    <div className="field">
      {label ? (
        <label className="field__label" htmlFor={id}>
          {label}
          {required ? <span className="field__required" aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <div className={`input-wrap${icon ? ' input-wrap--icon' : ''}`}>
        {icon ? <span className="input-wrap__icon">{icon}</span> : null}
        <input
          ref={ref}
          id={id}
          className={`input${error ? ' input--invalid' : ''}${className ? ` ${className}` : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          {...rest}
        />
      </div>
      {error ? (
        <p className="field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement>, FieldExtras {
  placeholder?: string;
}

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(function SelectField(
  { label, error, hint, required, id: idProp, className = '', placeholder, children, ...rest },
  ref
) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  return (
    <div className="field">
      {label ? (
        <label className="field__label" htmlFor={id}>
          {label}
          {required ? <span className="field__required" aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <div className="select-wrap">
        <select
          ref={ref}
          id={id}
          className={`select${error ? ' input--invalid' : ''}${className ? ` ${className}` : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, error, hint)}
          {...rest}
        >
          {placeholder ? <option value="">{placeholder}</option> : null}
          {children}
        </select>
        <ChevronDown size={15} className="select-wrap__icon" aria-hidden="true" />
      </div>
      {error ? (
        <p className="field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export interface TextareaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement>, FieldExtras {}

export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(function TextareaField(
  { label, error, hint, required, id: idProp, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  return (
    <div className="field">
      {label ? (
        <label className="field__label" htmlFor={id}>
          {label}
          {required ? <span className="field__required" aria-hidden="true"> *</span> : null}
        </label>
      ) : null}
      <textarea
        ref={ref}
        id={id}
        className={`textarea${error ? ' input--invalid' : ''}${className ? ` ${className}` : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        rows={3}
        {...rest}
      />
      {error ? (
        <p className="field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : hint ? (
        <p className="field__hint" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export interface CheckboxFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
  hint?: string;
}

export const CheckboxField = forwardRef<HTMLInputElement, CheckboxFieldProps>(function CheckboxField(
  { label, hint, id: idProp, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  return (
    <label className={`checkbox-field${className ? ` ${className}` : ''}`} htmlFor={id}>
      <input ref={ref} id={id} type="checkbox" className="checkbox-field__input" {...rest} />
      <span>
        <span className="checkbox-field__label">{label}</span>
        {hint ? <span className="checkbox-field__hint">{hint}</span> : null}
      </span>
    </label>
  );
});

export function SearchField({
  value,
  onChange,
  placeholder = 'Search…',
  ariaLabel
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="input-wrap input-wrap--icon search-field">
      <Search size={16} className="input-wrap__icon" aria-hidden="true" />
      <input
        className="input"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel ?? placeholder}
      />
    </div>
  );
}

export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="form-section">
      <h3 className="form-section__title">{title}</h3>
      {children}
    </section>
  );
}
