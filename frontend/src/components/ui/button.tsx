import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent text-[0.9375rem] font-medium whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:border-border disabled:bg-secondary disabled:text-muted-foreground aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-text",
        outline:
          "border-input bg-card text-foreground hover:border-foreground hover:bg-secondary aria-expanded:bg-secondary",
        secondary:
          "border-input bg-secondary text-secondary-foreground hover:border-foreground",
        ghost: "hover:bg-secondary aria-expanded:bg-secondary disabled:border-transparent disabled:bg-transparent",
        destructive:
          "border-input bg-card text-destructive hover:border-destructive hover:bg-danger-soft",
        link: "text-primary underline underline-offset-4 hover:text-primary-text disabled:border-transparent disabled:bg-transparent",
      },
      size: {
        default: "h-10 max-sm:min-h-11 pointer-coarse:min-h-11 gap-1.5 px-4",
        xs: "h-7 max-sm:min-h-11 pointer-coarse:min-h-11 gap-1 px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 max-sm:min-h-11 pointer-coarse:min-h-11 gap-1 px-2.5 text-sm [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-12 gap-2 px-5 text-base",
        icon: "size-10 max-sm:min-h-11 pointer-coarse:min-h-11 max-sm:min-w-11 pointer-coarse:min-w-11",
        "icon-xs": "size-7 max-sm:min-h-11 pointer-coarse:min-h-11 max-sm:min-w-11 pointer-coarse:min-w-11 [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8 max-sm:min-h-11 pointer-coarse:min-h-11 max-sm:min-w-11 pointer-coarse:min-w-11",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
