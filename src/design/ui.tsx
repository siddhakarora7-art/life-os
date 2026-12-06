import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useReducedMotion } from 'motion/react';
import { Check, X, type LucideIcon } from 'lucide-react';
import { create } from 'zustand';
import { cn } from '@/lib/utils';

/* ───────── Motion presets ───────── */
export const ease = [0.22, 1, 0.36, 1] as const;
export const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease } },
};
export const stagger = (s = 0.045) => ({ hidden: {}, show: { transition: { staggerChildren: s } } });

/* ───────── Button ───────── */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
type Size = 'sm' | 'md' | 'icon' | 'icon-sm';
const variants: Record<Variant, string> = {
  primary: 'text-white accent-gradient shadow-[0_0_0_1px_rgba(255,255,255,.08)_inset,0_8px_20px_-8px_var(--accent)] hover:brightness-110',
  secondary: 'bg-s3 text-fg border border-line hover:bg-s4',
  ghost: 'text-muted hover:text-fg hover:bg-s3',
  outline: 'border border-line-strong text-fg hover:bg-s3',
  danger: 'bg-danger/15 text-danger border border-danger/25 hover:bg-danger/25',
};
const sizes: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-[12.5px] gap-1.5 rounded-md',
  md: 'h-9 px-3.5 text-[13.5px] gap-2 rounded-lg',
  icon: 'h-9 w-9 rounded-lg',
  'icon-sm': 'h-7 w-7 rounded-md',
};
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
}
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'secondary', size = 'md', icon: Icon, className, children, ...p }, ref) {
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex select-none items-center justify-center font-medium whitespace-nowrap transition-[background,color,filter,transform,border-color] duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45',
        variants[variant],
        sizes[size],
        className,
      )}
      {...p}
    >
      {Icon && <Icon size={size === 'sm' || size === 'icon-sm' ? 14 : 16} strokeWidth={2} />}
      {children}
    </button>
  );
});

/* ───────── Card ───────── */
export function Card({ className, children, title, icon: Icon, action, padded = true, ...p }: { className?: string; children?: ReactNode; title?: ReactNode; icon?: LucideIcon; action?: ReactNode; padded?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('card relative flex flex-col', className)} {...p}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-1">
          <div className="flex items-center gap-2 text-[12.5px] font-semibold tracking-wide text-muted">
            {Icon && <Icon size={14} className="text-accent" />}
            {title}
          </div>
          {action}
        </div>
      )}
      <div className={cn('flex-1', padded && 'p-4', padded && title && 'pt-2')}>{children}</div>
    </div>
  );
}

/* ───────── Form controls ───────── */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn('input', className)} {...p} />;
});
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn('input min-h-[84px] resize-y leading-relaxed', className)} {...p} />;
});
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...p }, ref) {
  return (
    <select ref={ref} className={cn('input appearance-none bg-[length:12px] bg-[right_10px_center] bg-no-repeat pr-8', className)} style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239298a8' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...p}>
      {children}
    </select>
  );
});
export function Field({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1.5', className)}>
      <span className="text-[12px] font-medium text-muted">{label}</span>
      {children}
      {error ? <span className="text-[12px] text-danger">{error}</span> : hint ? <span className="text-[11.5px] text-subtle">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({ checked, onChange, label, size = 18, color }: { checked: boolean; onChange: (v: boolean) => void; label?: string; size?: number; color?: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn('relative grid shrink-0 place-items-center rounded-full border transition-colors duration-200', checked ? 'border-transparent' : 'border-line-strong hover:border-accent')}
      style={{ width: size, height: size, background: checked ? color ?? 'var(--accent)' : 'transparent' }}
    >
      <AnimatePresence>
        {checked && (
          <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 600, damping: 25 }}>
            <Check size={size * 0.62} strokeWidth={3} className="text-white" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className, layoutId }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; icon?: LucideIcon }[]; className?: string; layoutId: string }) {
  return (
    <div className={cn('inline-flex rounded-lg border border-line bg-s2 p-0.5', className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('relative flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[12.5px] font-medium transition-colors', value === o.value ? 'text-fg' : 'text-subtle hover:text-muted')}
        >
          {value === o.value && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-md bg-s4 shadow-sm" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          {o.icon && <o.icon size={13} className="relative" />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/* ───────── Display ───────── */
export function Badge({ children, color, className }: { children: ReactNode; color?: string; className?: string }) {
  return (
    <span
      className={cn('inline-flex h-5 items-center gap-1 rounded-[5px] px-1.5 text-[11px] font-medium whitespace-nowrap', !color && 'bg-s3 text-muted', className)}
      style={color ? { background: `color-mix(in oklab, ${color} 16%, transparent)`, color: `color-mix(in oklab, ${color} 85%, var(--fg))` } : undefined}
    >
      {children}
    </span>
  );
}

export function Progress({ value, className, color, height = 6 }: { value: number; className?: string; color?: string; height?: number }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('w-full overflow-hidden rounded-full bg-s3', className)} style={{ height }} role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div
        className={cn('h-full rounded-full', !color && 'accent-gradient')}
        style={color ? { background: color } : undefined}
        initial={{ width: 0 }}
        animate={{ width: `${v}%` }}
        transition={{ duration: 0.9, ease }}
      />
    </div>
  );
}

export function Ring({ value, size = 56, stroke = 5, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const id = useRef('rg' + Math.random().toString(36).slice(2)).current;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent-2)" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-3)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - Math.max(0, Math.min(1, value))) }}
          transition={{ duration: 1.1, ease }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function AnimatedNumber({ value, format = (n: number) => Math.round(n).toLocaleString(), className }: { value: number; format?: (n: number) => string; className?: string }) {
  const reduce = useReducedMotion();
  const [display, setDisplay] = useState(reduce ? value : 0);
  const prev = useRef(0);
  useEffect(() => {
    if (reduce) {
      setDisplay(value);
      return;
    }
    const controls = animate(prev.current, value, { duration: 0.9, ease, onUpdate: setDisplay });
    prev.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return <span className={cn('num', className)}>{format(display)}</span>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="inline-grid h-5 min-w-5 place-items-center rounded border border-line-strong bg-s3 px-1 font-sans text-[10.5px] text-muted">{children}</kbd>;
}

export function EmptyState({ icon: Icon, title, body, action, className }: { icon: LucideIcon; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn('flex flex-col items-center justify-center gap-2 px-6 py-8 text-center', className)}>
      <div className="mb-1 grid h-10 w-10 place-items-center rounded-xl border border-line bg-s2 text-subtle">
        <Icon size={18} />
      </div>
      <div className="text-[13.5px] font-medium text-fg">{title}</div>
      {body && <div className="max-w-xs text-[12.5px] leading-relaxed text-subtle">{body}</div>}
      {action && <div className="mt-2">{action}</div>}
    </motion.div>
  );
}

export function PageHeader({ title, eyebrow, description, actions, icon: Icon }: { title: ReactNode; eyebrow?: string; description?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1.5">{eyebrow}</div>}
        <h1 className="flex items-center gap-2.5 text-[22px] font-semibold tracking-[-0.02em] text-fg md:text-[26px]">
          {Icon && <Icon size={22} className="text-accent" />}
          {title}
        </h1>
        {description && <p className="mt-1 text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ───────── Modal ───────── */
export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const w = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  // Portal to <body>: page-transition transforms would otherwise become the containing block for `fixed`.
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true">
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className={cn('glass relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl shadow-[var(--shadow-pop)] sm:rounded-xl', w)}
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          >
            {title && (
              <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
                <div className="text-[15px] font-semibold">{title}</div>
                <Button variant="ghost" size="icon-sm" icon={X} onClick={onClose} aria-label="Close" />
              </div>
            )}
            <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3 safe-bottom">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ───────── Confirm dialog (promise based) ───────── */
interface ConfirmReq {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}
const useConfirmStore = create<{ req: ConfirmReq | null; set: (r: ConfirmReq | null) => void }>((set) => ({ req: null, set: (req) => set({ req }) }));
export function confirm(opts: Omit<ConfirmReq, 'resolve'>) {
  return new Promise<boolean>((resolve) => useConfirmStore.getState().set({ ...opts, resolve }));
}
export function ConfirmHost() {
  const { req, set } = useConfirmStore();
  const close = (v: boolean) => {
    req?.resolve(v);
    set(null);
  };
  return (
    <Modal
      open={!!req}
      onClose={() => close(false)}
      size="sm"
      title={req?.title}
      footer={
        <>
          <Button variant="ghost" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
            {req?.confirmLabel ?? 'Confirm'}
          </Button>
        </>
      }
    >
      <div className="text-[13.5px] leading-relaxed text-muted">{req?.message}</div>
    </Modal>
  );
}

/* ───────── Tag input ───────── */
export function TagInput({ value, onChange, placeholder = 'Add tag…' }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const t = draft.trim().replace(/^#/, '');
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft('');
  };
  return (
    <div className="input flex flex-wrap items-center gap-1.5 py-1.5">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded bg-s4 px-1.5 py-0.5 text-[12px]">
          #{t}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Remove ${t}`} className="text-subtle hover:text-fg">
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={add}
        placeholder={value.length ? '' : placeholder}
        className="min-w-[80px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-subtle"
      />
    </div>
  );
}

export const PRIORITY_COLOR: Record<string, string> = { none: 'var(--fg-subtle)', low: '#4fb8ff', medium: '#f5b44a', high: '#ff8a4c', urgent: '#ff5d6c' };
