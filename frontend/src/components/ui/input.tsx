import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-11 w-full rounded-md bg-night px-3 text-paper ring-1 ring-line placeholder:text-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal aria-invalid:ring-alarm',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Label = ({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) => (
  <label className={cn('mb-1 block font-bold text-[0.95rem]', className)} {...props} />
);

export const FieldError = ({ message }: { message?: string }) =>
  message ? <p className="mt-1 text-[0.9rem] text-alarm">{message}</p> : null;
