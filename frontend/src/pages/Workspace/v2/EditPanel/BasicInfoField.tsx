import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../../../lib/utils'

export const BASIC_INFO_CONTROL_CLASS = cn(
  'h-11 w-full rounded-xl border border-hairline bg-paper-50 px-3',
  'text-[15px] text-ink placeholder:text-ink-400',
  'transition-[border-color,box-shadow,background-color] duration-150',
  'focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20',
  'neo:rounded-none neo:border-black neo:bg-white neo:text-slate-800 neo:placeholder:text-slate-400',
  'neo:focus:border-black neo:focus:ring-blue-700',
  'dark:border-white dark:bg-[#1C1C1C] dark:text-slate-100 dark:focus:ring-blue-900/50',
)

interface BasicInfoFieldProps {
  label: string
  actions?: ReactNode
  className?: string
  children: (controlId: string) => ReactNode
}

export function BasicInfoField({ label, actions, className, children }: BasicInfoFieldProps) {
  const reactId = useId()
  const controlId = `basic-info-${reactId.replace(/:/g, '')}`

  return (
    <div className={cn('min-w-0 space-y-2', className)}>
      <div className="flex h-8 items-center justify-between gap-2">
        <label
          htmlFor={controlId}
          className="text-sm font-medium text-ink-500 neo:font-mono neo:text-xs neo:font-bold neo:text-[#444850] dark:text-slate-300"
        >
          {label}
        </label>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      {children(controlId)}
    </div>
  )
}

interface BasicInfoInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'onChange' | 'value'> {
  label: string
  value: string
  onValueChange: (value: string) => void
  actions?: ReactNode
  fieldClassName?: string
  inputClassName?: string
}

export function BasicInfoInput({
  label,
  value,
  onValueChange,
  actions,
  fieldClassName,
  inputClassName,
  ...inputProps
}: BasicInfoInputProps) {
  return (
    <BasicInfoField label={label} actions={actions} className={fieldClassName}>
      {(controlId) => (
        <input
          {...inputProps}
          id={controlId}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          className={cn(BASIC_INFO_CONTROL_CLASS, inputClassName)}
        />
      )}
    </BasicInfoField>
  )
}
