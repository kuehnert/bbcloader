import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap font-bold transition-colors disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-[1.1em] [&_svg]:shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        primary: 'bg-signal text-night hover:bg-[#ffe45c]',
        secondary: 'bg-panel text-paper ring-1 ring-line hover:bg-line',
        ghost: 'text-paper hover:bg-panel',
        danger: 'bg-alarm text-night hover:bg-[#ff7b7f]',
        link: 'text-cyan underline-offset-4 hover:underline px-0',
      },
      size: {
        md: 'h-11 rounded-md px-4',
        sm: 'h-9 rounded-md px-3 text-[0.95rem]',
        icon: 'size-10 rounded-md',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';
