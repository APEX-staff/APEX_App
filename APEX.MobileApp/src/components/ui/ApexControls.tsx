import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, ChevronRight, Download, FileText, Search, X } from 'lucide-react';

function usePopupPosition(open: boolean, anchorRef: React.RefObject<HTMLElement | null>) {
  const [style, setStyle] = useState<React.CSSProperties>({ position: 'fixed', top: 0, left: 0, visibility: 'hidden' });

  const update = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < 180 && spaceAbove > spaceBelow;
    const maxH = Math.min(300, Math.max(120, openUp ? spaceAbove : spaceBelow));
    setStyle({
      position: 'fixed',
      left: rect.left,
      minWidth: rect.width,
      maxHeight: maxH,
      zIndex: 9999,
      ...(openUp ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
    });
  }, [anchorRef]);

  useEffect(() => {
    if (!open) return;
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, update]);

  return style;
}

/**
 * 1:1 WPF ToogleButtonTwoContent (ToogleButton.xaml:598-701):
 * Fixed 220x30px, 2px padding, 4px corner radius, 50/50 split, ThemeAction active pill.
 */
interface ApexSegmentedToggleProps {
  leftLabel: string;
  rightLabel: string;
  isRightActive: boolean;
  onChange: (isRight: boolean) => void;
  className?: string;
}

export const ApexSegmentedToggle: React.FC<ApexSegmentedToggleProps> = ({
  leftLabel,
  rightLabel,
  isRightActive,
  onChange,
  className = '',
}) => (
  <div
    className={`w-[220px] min-w-[220px] h-[30px] p-[2px] rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] grid grid-cols-2 shrink-0 ${className}`}
  >
    <button
      type="button"
      onClick={() => onChange(false)}
      className={`h-full rounded-[4px] text-[12px] font-medium truncate px-2 transition-colors ${
        !isRightActive
          ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
          : 'bg-transparent text-[var(--apex-control-fg)] hover:bg-[var(--apex-control-hover-bg)]'
      }`}
    >
      {leftLabel}
    </button>
    <button
      type="button"
      onClick={() => onChange(true)}
      className={`h-full rounded-[4px] text-[12px] font-medium truncate px-2 transition-colors ${
        isRightActive
          ? 'bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)]'
          : 'bg-transparent text-[var(--apex-control-fg)] hover:bg-[var(--apex-control-hover-bg)]'
      }`}
    >
      {rightLabel}
    </button>
  </div>
);

/**
 * 1:1 WPF TextboxDefault / TextboxSearch (TextBox.xaml:13-244):
 * 30px height, 4px corner radius, ControlBackground, ControlBorder,
 * floating Hint label (Margin 8,-8,0,0, FontSize 12px) when non-empty,
 * optional HintSuffix overlay (e.g. @apexscengineering.com).
 */
interface ApexTextBoxProps {
  value: string;
  onChange: (val: string) => void;
  hint?: string;
  hintSuffix?: string;
  isSearch?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  type?: string;
  align?: 'left' | 'center';
  className?: string;
  onBlur?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

export const ApexTextBox: React.FC<ApexTextBoxProps> = ({
  value,
  onChange,
  hint,
  hintSuffix,
  isSearch = false,
  disabled = false,
  readOnly = false,
  type = 'text',
  align = 'left',
  className = '',
  onBlur,
  onKeyDown,
}) => {
  const hasValue = value.length > 0;
  return (
    <div className={`relative h-[30px] min-h-[30px] ${className}`}>
      {isSearch && (
        <Search
          size={15}
          className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--apex-control-disabled-fg)] pointer-events-none z-10"
        />
      )}
      {hint && hasValue && (
        <span
          className={`absolute -top-2 ${
            isSearch ? 'left-7' : 'left-2'
          } px-1 text-[11px] leading-none bg-[var(--apex-control-bg)] text-[var(--apex-control-disabled-fg)] pointer-events-none z-10`}
        >
          {hint}
        </span>
      )}
      <div className="relative w-full h-full">
        <input
          type={type}
          value={value}
          disabled={disabled}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
          placeholder={hint || ''}
          className={`w-full h-full rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] placeholder:text-[var(--apex-control-disabled-fg)] text-[12px] focus:outline-none focus:border-[var(--apex-control-hover-border)] disabled:bg-[var(--apex-control-disabled-bg)] disabled:text-[var(--apex-control-disabled-fg)] ${
            isSearch ? 'pl-7 pr-2' : align === 'center' ? 'px-2 text-center' : 'px-2.5'
          }`}
        />
        {hintSuffix && hasValue && !value.includes('@') && (
          <div className="absolute inset-0 flex items-center px-2.5 pointer-events-none overflow-hidden text-[12px]">
            <span className="invisible whitespace-pre">{value}</span>
            <span className="text-[var(--apex-control-disabled-fg)] whitespace-pre">{hintSuffix}</span>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * 1:1 WPF ComboboxBase (Combobox.xaml:108-378):
 * 30px height, 4px corner radius, BaseBorder, PopupBorder dropdown, optional search, custom option/value rendering.
 */
export interface ApexSelectOption<T = string> {
  value: T;
  label: string;
  searchText?: string;
}

interface ApexSelectProps<T extends string = string> {
  value: T;
  options: ApexSelectOption<T>[];
  onChange: (val: T) => void;
  hint?: string;
  searchable?: boolean;
  editable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  itemVariant?: 'default' | 'card';
  className?: string;
  dropdownClassName?: string;
  renderOption?: (opt: ApexSelectOption<T>, isSelected: boolean) => React.ReactNode;
  renderValue?: (opt: ApexSelectOption<T> | undefined) => React.ReactNode;
}

export function ApexSelect<T extends string = string>({
  value,
  options,
  onChange,
  hint,
  searchable = false,
  editable = false,
  searchPlaceholder = 'Filter...',
  disabled = false,
  itemVariant = 'default',
  className = '',
  dropdownClassName = '',
  renderOption,
  renderValue,
}: ApexSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const popupStyle = usePopupPosition(open, containerRef);

  useEffect(() => {
    if (!open) return;
    const onDocPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(t) &&
        (!popupRef.current || !popupRef.current.contains(t))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDocPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onDocPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const selected = options.find((o) => o.value === value);
  const filtered = searchable && query.trim()
    ? options.filter((o) => (o.searchText || o.label).toLowerCase().includes(query.trim().toLowerCase()))
    : options;

  return (
    <div ref={containerRef} className={`relative h-[30px] ${className}`}>
      {hint && (selected || (editable && value)) && (
        <span className="absolute -top-2 left-2 px-1 text-[11px] leading-none bg-[var(--apex-control-bg)] text-[var(--apex-control-disabled-fg)] pointer-events-none z-10">
          {hint}
        </span>
      )}
      {editable ? (
        <div className="w-full h-full rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:border-[var(--apex-control-hover-border)] text-[12px] flex items-center disabled:opacity-60">
          <input
            type="text"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value as T)}
            onFocus={() => !disabled && options.length > 0 && setOpen(true)}
            placeholder={hint || ''}
            className="flex-1 min-w-0 h-full px-2 bg-transparent text-[12px] text-[var(--apex-control-fg)] placeholder:text-[var(--apex-control-disabled-fg)] focus:outline-none"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => !disabled && setOpen((o) => !o)}
            className="h-full px-1.5 flex items-center justify-center text-[var(--apex-control-disabled-fg)] hover:text-[var(--apex-control-fg)] shrink-0"
          >
            <ChevronDown size={13} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setOpen((o) => !o)}
          className="w-full h-full px-2 pr-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:border-[var(--apex-control-hover-border)] text-[12px] flex items-center justify-between space-x-1.5 disabled:opacity-60 focus:outline-none"
        >
          <div className="flex-1 min-w-0 text-left truncate">
            {renderValue
              ? renderValue(selected)
              : selected?.label || <span className="text-[var(--apex-control-disabled-fg)]">{hint || 'Select...'}</span>}
          </div>
          <ChevronDown size={13} className="text-[var(--apex-control-disabled-fg)] shrink-0" />
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={popupRef}
            style={popupStyle}
            className={`w-max max-w-[320px] overflow-y-auto rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] p-1 shadow-md ${dropdownClassName}`}
          >
            {searchable && (
              <div className="px-1 pb-1">
                <div className="relative">
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    autoFocus
                    className="w-full h-[28px] px-2 pr-6 rounded-[4px] border border-[var(--apex-control-border)] bg-[var(--apex-control-bg)] text-[12px] focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--apex-control-disabled-fg)]"
                    >
                      <X size={11} />
                    </button>
                  )}
                </div>
              </div>
            )}
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-[11px] text-[var(--apex-control-disabled-fg)]">No matches</div>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full ${
                      itemVariant === 'card' ? 'h-[40px] min-h-[40px] px-1' : 'h-[30px] min-h-[30px] px-2'
                    } text-left text-[12px] flex items-center rounded-[4px] transition-colors ${
                      isSelected
                        ? 'bg-[var(--apex-control-hover-bg)] text-[var(--apex-control-hover-fg)] font-medium'
                        : 'hover:bg-[var(--apex-control-hover-bg)] hover:text-[var(--apex-control-hover-fg)]'
                    }`}
                  >
                    {renderOption ? renderOption(opt, isSelected) : <span className="truncate">{opt.label}</span>}
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}

/**
 * 1:1 WPF Multi-select ComboBox (Status / Role multi-select ComboBoxItemDefault + CheckBox).
 */
export interface ApexMultiSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface ApexMultiSelectProps {
  values: string[];
  options: ApexMultiSelectOption[];
  onChange: (next: string[]) => void;
  hint?: string;
  placeholder?: string;
  className?: string;
}

export const ApexMultiSelect: React.FC<ApexMultiSelectProps> = ({
  values,
  options,
  onChange,
  hint,
  placeholder = 'Select...',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const popupStyle = usePopupPosition(open, containerRef);

  useEffect(() => {
    if (!open) return;
    const onDocPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(t) &&
        (!popupRef.current || !popupRef.current.contains(t))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDocPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onDocPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const displayText = options
    .filter((o) => values.includes(o.value))
    .map((o) => o.label)
    .join(', ');

  return (
    <div ref={containerRef} className={`relative h-[30px] ${className}`}>
      {hint && displayText && (
        <span className="absolute -top-2 left-2 px-1 text-[11px] leading-none bg-[var(--apex-control-bg)] text-[var(--apex-control-disabled-fg)] pointer-events-none z-10">
          {hint}
        </span>
      )}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full h-full px-2 pr-1.5 rounded-[4px] border border-[var(--apex-base-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] hover:border-[var(--apex-control-hover-border)] text-[12px] flex items-center justify-between space-x-1.5 focus:outline-none"
      >
        <span className="flex-1 min-w-0 text-left truncate">
          {displayText || <span className="text-[var(--apex-control-disabled-fg)]">{hint || placeholder}</span>}
        </span>
        <ChevronDown size={13} className="text-[var(--apex-control-disabled-fg)] shrink-0" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popupRef}
            style={popupStyle}
            className="overflow-y-auto rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] p-1 shadow-md"
          >
            {options.map((opt) => {
              const checked = values.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  className={`w-full h-[30px] min-h-[30px] px-2 flex items-center space-x-2 text-[12px] rounded-[4px] ${
                    opt.disabled
                      ? 'opacity-60 cursor-not-allowed'
                      : 'cursor-pointer hover:bg-[var(--apex-control-hover-bg)] hover:text-[var(--apex-control-hover-fg)]'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={opt.disabled}
                    checked={checked}
                    onChange={(e) => {
                      if (opt.disabled) return;
                      onChange(e.target.checked ? [...values, opt.value] : values.filter((v) => v !== opt.value));
                    }}
                  />
                  <span className="truncate">{opt.label}</span>
                </label>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};

/**
 * 1:1 WPF ProgressBarRing (ProgressBar.xaml:148-232):
 * Default 38x38 (stroke 2) or 30x30 (stroke 3), track ControlBorder, integer label inside.
 */
interface ApexProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: React.ReactNode;
  showValue?: boolean;
  className?: string;
}

export const ApexProgressRing: React.FC<ApexProgressRingProps> = ({
  value,
  max = 100,
  size = 38,
  strokeWidth = 2,
  color = 'var(--apex-theme-action-bg)',
  trackColor = 'var(--apex-spinner-track)',
  label,
  showValue = true,
  className = '',
}) => {
  const safeVal = Math.max(0, Math.round(value));
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - pct * c;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg className="-rotate-90" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="butt"
        />
      </svg>
      {showValue && (
        <span className={`absolute font-normal text-[var(--apex-base-fg)] leading-none ${size <= 32 ? 'text-[10px]' : 'text-[12px]'}`}>
          {label !== undefined ? label : safeVal}
        </span>
      )}
    </div>
  );
};

/**
 * 1:1 WPF circular Avatar (UserCard 30px, ProjectCard 32px, Large 64px, Dialog 96px).
 */
interface ApexAvatarProps {
  src?: string | null;
  name?: string;
  initials?: string;
  color?: string;
  size?: number;
  className?: string;
}

export const ApexAvatar: React.FC<ApexAvatarProps> = ({
  src,
  name = '',
  initials,
  color = '#16A34A',
  size = 30,
  className = '',
}) => {
  const label =
    initials ||
    name
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() ||
    '--';
  const fontSize = Math.max(9, Math.round(size * 0.34));

  return src ? (
    <img
      src={src}
      alt={name}
      className={`rounded-full object-cover shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  ) : (
    <div
      className={`rounded-full flex items-center justify-center text-white font-bold shrink-0 ${className}`}
      style={{ width: size, height: size, backgroundColor: color, fontSize }}
    >
      {label}
    </div>
  );
};

export type ApexCardSize = 'sm' | 'lg';

interface ApexUserCardProps {
  size?: ApexCardSize;
  avatar?: string | null;
  name?: string;
  initials?: string;
  color?: string;
  position?: string;
  email?: string;
  team?: string;
  createdAt?: string;
  statusColor?: string;
  statusLabel?: string;
  isDeleted?: boolean;
  onAvatarClick?: () => void;
  avatarOverlay?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const ApexUserCard: React.FC<ApexUserCardProps> = ({
  size = 'sm',
  avatar,
  name = '-',
  initials,
  color = '#16A34A',
  position,
  email,
  team,
  createdAt,
  statusColor,
  statusLabel,
  isDeleted = false,
  onAvatarClick,
  avatarOverlay,
  actions,
  className = '',
}) => {
  if (size === 'sm') {
    return (
      <div className={`flex items-center space-x-2 min-w-0 ${className}`}>
        <ApexAvatar src={avatar} name={name} initials={initials} color={color} size={30} />
        <span className="text-[12px] truncate flex-1">{name || '-'}</span>
        {statusColor && (
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: statusColor }}
            title={statusLabel}
          />
        )}
      </div>
    );
  }

  return (
    <div
      className={`min-h-[96px] bg-[var(--apex-control-bg)] rounded-[4px] border border-[var(--apex-base-border)] p-3 pr-4 flex items-center justify-between relative ${
        isDeleted ? 'opacity-60' : ''
      } ${className}`}
    >
      <div className="flex items-center space-x-3.5 min-w-0 flex-1">
        <div className="relative group shrink-0">
          {onAvatarClick ? (
            <button
              type="button"
              onClick={onAvatarClick}
              className="relative rounded-full focus:outline-none block"
              title="Upload Avatar"
            >
              <ApexAvatar src={avatar} name={name} initials={initials} color={color} size={64} />
              {avatarOverlay}
            </button>
          ) : (
            <ApexAvatar src={avatar} name={name} initials={initials} color={color} size={64} />
          )}
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <span className="font-semibold text-[14px] text-[var(--apex-base-fg)] leading-tight truncate">
            {name || '-'}
          </span>
          {position !== undefined && (
            <span className="text-[11px] text-[#9A9A9A] truncate mt-0.5">{position || '-'}</span>
          )}
          {email !== undefined && (
            <div className="flex items-center space-x-1.5 text-[11px] text-[#9A9A9A] mt-0.5 min-w-0" title={statusLabel}>
              {statusColor && <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: statusColor }} />}
              <span className="truncate">{email || '-'}</span>
            </div>
          )}
          {(team !== undefined || createdAt !== undefined) && (
            <span className="text-[11px] text-[#9A9A9A] mt-0.5 truncate">
              {team || '-'} · {createdAt ? createdAt.slice(0, 10) : '-'}
            </span>
          )}
        </div>
      </div>
      {actions}
    </div>
  );
};

interface ApexProjectCardProps {
  size?: ApexCardSize;
  image?: string | null;
  name?: string;
  projectKey?: string;
  initials?: string;
  color?: string;
  revitVersion?: string;
  createdAt?: string;
  subtitle?: React.ReactNode;
  onAvatarClick?: () => void;
  avatarOverlay?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const ApexProjectCard: React.FC<ApexProjectCardProps> = ({
  size = 'sm',
  image,
  name = '-',
  projectKey,
  initials,
  color = '#16A34A',
  revitVersion,
  createdAt,
  subtitle,
  onAvatarClick,
  avatarOverlay,
  actions,
  className = '',
}) => {
  const title = projectKey ? `${projectKey} - ${name}` : name || '-';
  const avatarInitials = initials || (projectKey || name || 'PJ').slice(0, 2).toUpperCase();

  if (size === 'sm') {
    return (
      <div className={`flex items-center space-x-2 min-w-0 ${className}`}>
        <ApexAvatar src={image} name={name} initials={avatarInitials} color={color} size={30} />
        <span className="text-[12px] truncate flex-1">{title}</span>
      </div>
    );
  }

  return (
    <div
      className={`min-h-[96px] bg-[var(--apex-control-bg)] rounded-[4px] border border-[var(--apex-base-border)] p-3 pr-4 flex items-center justify-between relative ${className}`}
    >
      <div className="flex items-center space-x-3.5 min-w-0 flex-1">
        <div className="relative group shrink-0">
          {onAvatarClick ? (
            <button
              type="button"
              onClick={onAvatarClick}
              className="relative rounded-full focus:outline-none block"
              title="Change Image"
            >
              <ApexAvatar src={image} name={name} initials={avatarInitials} color={color} size={64} />
              {avatarOverlay}
            </button>
          ) : (
            <ApexAvatar src={image} name={name} initials={avatarInitials} color={color} size={64} />
          )}
        </div>
        <div className="flex flex-col min-w-0 flex-1">
          <span className="font-semibold text-[14px] text-[var(--apex-base-fg)] leading-tight truncate">
            {title}
          </span>
          <span className="text-[11px] text-[#9A9A9A] mt-1 truncate">
            {revitVersion || '-'} · {createdAt ? createdAt.slice(0, 10) : '-'}
          </span>
          {subtitle && <div className="text-[11px] text-[#9A9A9A] mt-0.5 truncate">{subtitle}</div>}
        </div>
      </div>
      {actions}
    </div>
  );
};

interface ApexHoverTooltipProps {
  enabled?: boolean;
  content: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  maxWidth?: number;
  maxHeight?: number;
}

export const ApexHoverTooltip: React.FC<ApexHoverTooltipProps> = ({
  enabled = true,
  content,
  children,
  className = 'inline-block',
  maxWidth = 320,
  maxHeight = 320,
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const popupStyle = usePopupPosition(open && enabled, triggerRef);

  const scheduleClose = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 80);
  };

  const cancelClose = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  if (!enabled) {
    return <span className={className}>{children}</span>;
  }

  return (
    <span
      ref={triggerRef}
      onMouseEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onMouseLeave={scheduleClose}
      className={className}
    >
      {children}
      {open &&
        createPortal(
          <div
            style={{ ...popupStyle, maxWidth, maxHeight }}
            onMouseEnter={cancelClose}
            onMouseLeave={scheduleClose}
            className="w-max overflow-y-auto rounded-[4px] border border-[var(--apex-popup-border)] bg-[var(--apex-control-bg)] text-[var(--apex-control-fg)] p-2 shadow-md"
          >
            {content}
          </div>,
          document.body
        )}
    </span>
  );
};

export type ApexViewerKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'other';

export interface ApexViewerItem {
  url: string;
  name: string;
  kind?: ApexViewerKind;
}

export const classifyViewerKind = (nameOrUrl: string, mime?: string): ApexViewerKind => {
  const m = (mime || '').toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf') return 'pdf';
  if (m.startsWith('text/')) return 'text';
  const clean = nameOrUrl.split('?')[0].toLowerCase();
  if (/\.(png|jpe?g|gif|webp|bmp|svg|ico)$/.test(clean)) return 'image';
  if (/\.(mp4|webm|mov|mkv|avi)$/.test(clean)) return 'video';
  if (/\.(mp3|wav|ogg|m4a|flac)$/.test(clean)) return 'audio';
  if (/\.pdf$/.test(clean)) return 'pdf';
  if (/\.(txt|log|json|csv|md|xml|yml|yaml|ini|cs|ts|tsx|js|jsx|html|css)$/.test(clean)) return 'text';
  return 'other';
};

interface ApexFileViewerModalProps {
  items: ApexViewerItem[];
  index: number | null;
  onChangeIndex: (idx: number | null) => void;
}

export const ApexFileViewerModal: React.FC<ApexFileViewerModalProps> = ({
  items,
  index,
  onChangeIndex,
}) => {
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const viewerContainerRef = useRef<HTMLDivElement>(null);
  const current = index !== null && index >= 0 && index < items.length ? items[index] : null;
  const kind = current ? current.kind || classifyViewerKind(current.name || current.url) : 'other';

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [index, current?.url]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChangeIndex(null);
      else if (e.key === 'ArrowLeft') onChangeIndex(index > 0 ? index - 1 : index);
      else if (e.key === 'ArrowRight') onChangeIndex(index < items.length - 1 ? index + 1 : index);
      else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(5, +(z + 0.25).toFixed(2)));
      } else if (e.key === '-') {
        setZoom((z) => {
          const next = Math.max(0.25, +(z - 0.25).toFixed(2));
          if (next <= 1) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    const onWindowWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onWindowWheel, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onWindowWheel);
    };
  }, [index, items.length, onChangeIndex]);

  useEffect(() => {
    const el = viewerContainerRef.current;
    if (!el || index === null || (kind !== 'image' && kind !== 'text')) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const step = e.deltaY < 0 ? 0.15 : -0.15;
      setZoom((z) => {
        const next = Math.min(5, Math.max(0.25, +(z + step).toFixed(2)));
        if (next <= 1) setPan({ x: 0, y: 0 });
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [index, kind]);

  useEffect(() => {
    setTextPreview(null);
    if (!current || kind !== 'text') return;
    let cancelled = false;
    fetch(current.url)
      .then((r) => r.text())
      .then((txt) => {
        if (!cancelled) setTextPreview(txt.slice(0, 100000));
      })
      .catch(() => {
        if (!cancelled) setTextPreview('Unable to load text preview.');
      });
    return () => {
      cancelled = true;
    };
  }, [current?.url, kind]);

  if (!current || index === null) return null;

  const triggerDownload = () => {
    const a = document.createElement('a');
    a.href = current.url;
    a.download = current.name || 'file';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return createPortal(
    <div
      onClick={() => onChangeIndex(null)}
      className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      {/* Top Bar: pinned to top-left & top-right of viewport */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed top-0 left-0 right-0 h-12 px-5 flex items-center justify-between text-white z-20 bg-gradient-to-b from-black/70 to-transparent"
      >
        <div className="flex items-center space-x-2 min-w-0 pr-4">
          <FileText size={16} className="shrink-0 text-white/80" />
          <span className="text-[13px] font-medium truncate">{current.name}</span>
          <span className="text-[11px] text-white/60 shrink-0">
            ({index + 1}/{items.length})
          </span>
        </div>
        <div className="flex items-center space-x-2 shrink-0">
          {(kind === 'image' || kind === 'text') && (
            <div className="flex items-center space-x-1 mr-1 bg-white/10 rounded-[4px] px-1 h-[30px]">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => {
                    const next = Math.max(0.25, +(z - 0.25).toFixed(2));
                    if (next <= 1) setPan({ x: 0, y: 0 });
                    return next;
                  })
                }
                className="w-6 h-6 rounded hover:bg-white/15 text-white text-[13px] font-semibold flex items-center justify-center"
                title="Zoom out (-)"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-1.5 h-6 rounded hover:bg-white/15 text-white text-[11px] font-medium min-w-[42px] text-center"
                title="Reset zoom (0)"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(5, +(z + 0.25).toFixed(2)))}
                className="w-6 h-6 rounded hover:bg-white/15 text-white text-[13px] font-semibold flex items-center justify-center"
                title="Zoom in (+)"
              >
                +
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={triggerDownload}
            className="px-3 h-[30px] rounded-[4px] bg-white/15 hover:bg-white/25 text-white text-[12px] flex items-center space-x-1.5"
            title="Download"
          >
            <Download size={14} />
            <span>Download</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeIndex(null)}
            className="w-[30px] h-[30px] rounded-[4px] bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {index > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index - 1);
          }}
          className="fixed left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center"
          title="Previous"
        >
          <ChevronLeft size={22} />
        </button>
      )}

      <div
        ref={viewerContainerRef}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          if (kind !== 'image' || zoom <= 1) return;
          e.preventDefault();
          setIsPanning(true);
          panStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
        }}
        onPointerMove={(e) => {
          if (!isPanning || !panStartRef.current) return;
          setPan({
            x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
            y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
          });
        }}
        onPointerUp={() => {
          setIsPanning(false);
          panStartRef.current = null;
        }}
        onPointerCancel={() => {
          setIsPanning(false);
          panStartRef.current = null;
        }}
        className={`flex items-center justify-center mt-10 overflow-hidden ${
          kind === 'pdf' ? 'w-[calc(100vw-32px)] h-[calc(100vh-64px)]' : 'w-[92vw] h-[calc(100vh-72px)]'
        }`}
      >
        {kind === 'image' ? (
          <img
            src={current.url}
            alt={current.name}
            draggable={false}
            onDoubleClick={() => {
              if (zoom > 1) {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              } else {
                setZoom(2);
              }
            }}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transition: isPanning ? 'none' : 'transform 120ms ease-out',
              cursor: zoom > 1 ? (isPanning ? 'grabbing' : 'grab') : 'zoom-in',
            }}
            className="max-w-[90vw] max-h-[calc(100vh-76px)] object-contain rounded-[4px]"
          />
        ) : kind === 'video' ? (
          <video src={current.url} controls autoPlay className="max-w-[90vw] max-h-[calc(100vh-76px)] rounded-[4px]" />
        ) : kind === 'audio' ? (
          <div className="bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] p-6 rounded-[4px] border border-[var(--apex-base-border)] w-[420px] max-w-[88vw] space-y-3">
            <div className="text-[13px] font-semibold truncate">{current.name}</div>
            <audio src={current.url} controls autoPlay className="w-full" />
          </div>
        ) : kind === 'pdf' ? (
          <iframe src={current.url} title={current.name} className="w-full h-full bg-white rounded-[4px]" />
        ) : kind === 'text' ? (
          <pre
            style={{ fontSize: `${Math.round(12 * zoom)}px` }}
            className="w-[86vw] max-w-[1000px] h-[calc(100vh-84px)] overflow-auto p-4 rounded-[4px] bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] border border-[var(--apex-base-border)] font-mono whitespace-pre-wrap select-text"
          >
            {textPreview === null ? 'Loading preview...' : textPreview}
          </pre>
        ) : (
          <div className="bg-[var(--apex-control-bg)] text-[var(--apex-base-fg)] p-6 rounded-[4px] border border-[var(--apex-base-border)] w-[380px] max-w-[88vw] flex flex-col items-center text-center space-y-3">
            <FileText size={36} className="text-[#9A9A9A]" />
            <div className="text-[13px] font-semibold break-all">{current.name}</div>
            <button
              type="button"
              onClick={triggerDownload}
              className="px-4 h-[30px] rounded-[4px] bg-[var(--apex-theme-action-bg)] text-[var(--apex-theme-action-fg)] text-[12px] font-medium flex items-center space-x-1.5"
            >
              <Download size={14} />
              <span>Download</span>
            </button>
          </div>
        )}
      </div>

      {index < items.length - 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(index + 1);
          }}
          className="fixed right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center"
          title="Next"
        >
          <ChevronRight size={22} />
        </button>
      )}
    </div>,
    document.body
  );
};

/* ------------------------------------------------------------------ */
/* Circular Orbital Chasing Dots Loader                               */
/* ------------------------------------------------------------------ */
export const ApexDotsLoader: React.FC<{ dotSize?: number; className?: string }> = ({
  dotSize = 10,
  className = '',
}) => {
  const ringSize = Math.round(dotSize * 3.8 * 1.3);
  const d = Math.max(7, Math.round(dotSize * 0.65 * 1.3));
  const delays = [0, -0.1, -0.2, -0.3, -0.4, -0.5, -0.6, -0.7];
  return (
    <div
      className={`apex-dots-loader ${className}`}
      style={{ width: ringSize, height: ringSize }}
      role="progressbar"
      aria-busy="true"
    >
      {delays.map((delay, i) => (
        <span
          key={i}
          className="apex-dots-loader__orbit"
          style={{ animationDelay: `${delay}s` }}
        >
          <span
            className="apex-dots-loader__dot"
            style={{
              width: d,
              height: d,
              opacity: Math.max(0.2, 1 - i * 0.1),
            }}
          />
        </span>
      ))}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* 1:1 Old APEXApp Button Spinner (ProgressBarSpinner in ToogleButton) */
/* ------------------------------------------------------------------ */
export const ApexButtonSpinner: React.FC<{ size?: number; className?: string }> = ({
  size = 15,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={`animate-spin shrink-0 ${className}`}
    role="progressbar"
    aria-busy="true"
  >
    <circle
      cx="12"
      cy="12"
      r="9"
      stroke="currentColor"
      strokeOpacity="0.28"
      strokeWidth="2.4"
    />
    <path
      d="M12 3a9 9 0 0 1 9 9"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </svg>
);

export interface ApexActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'amber' | 'emerald';
  spinnerSize?: number;
}

export const ApexActionButton: React.FC<ApexActionButtonProps> = ({
  loading = false,
  variant = 'primary',
  spinnerSize = 15,
  disabled,
  className = '',
  children,
  ...rest
}) => {
  const variantClass =
    variant === 'primary'
      ? 'bg-[var(--apex-theme-action-bg)] hover:bg-[var(--apex-theme-action-hover-bg)] text-[var(--apex-theme-action-fg)] border border-[var(--apex-theme-action-border)]'
      : variant === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white border border-red-600'
      : variant === 'amber'
      ? 'bg-amber-600 hover:bg-amber-700 text-white border border-amber-600'
      : variant === 'emerald'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600'
      : 'bg-white dark:bg-[#2A2A2A] hover:bg-[#EAEAEA] dark:hover:bg-[#3A3A3A] text-[#1F1F1F] dark:text-[#F3F3F3] border border-[#D4D4D4] dark:border-[#6A6A6A]';

  return (
    <button
      {...rest}
      disabled={Boolean(disabled || loading)}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[4px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${variantClass} ${className}`}
    >
      {children}
      {loading && <ApexButtonSpinner size={spinnerSize} />}
    </button>
  );
};
