import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

/**
 * Dashboard 按钮基元。
 * 基础类 = 高级质感（墨黑主按钮 / 发丝边次按钮 / 圆角），NEO 粗野风由 neo: 变体覆盖。
 * 与 Landing 同一套 token：paper / ink / hairline。
 */
const buttonVariants = cva(
  [
    "inline-flex items-center justify-center whitespace-nowrap text-sm font-medium",
    "rounded-xl ring-offset-background",
    "transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2",
    "disabled:pointer-events-none disabled:opacity-50",
    // NEO 皮肤：直角 + 等宽大写 + 按压位移
    "neo:rounded-none neo:font-mono neo:uppercase neo:tracking-wide",
    "neo:transition-[transform,box-shadow,background-color] neo:duration-100",
  ].join(" "),
  {
    variants: {
      variant: {
        default: [
          "bg-brand text-white border border-brand shadow-elev-xs",
          "hover:bg-brand-deep",
          "neo:bg-[#4285F4] neo:text-white neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]",
          "neo:hover:bg-[#3367D6] neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none",
          "neo:active:translate-x-[2px] neo:active:translate-y-[2px]",
        ].join(" "),
        destructive: [
          "bg-red-600 text-white border border-red-600 shadow-elev-xs",
          "hover:bg-red-700",
          "neo:bg-red-700 neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]",
          "neo:hover:bg-red-800 neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none",
          "neo:active:translate-x-[2px] neo:active:translate-y-[2px]",
        ].join(" "),
        outline: [
          "bg-paper-50 text-ink border border-hairline",
          "hover:border-paper-300 hover:bg-paper-50",
          "neo:bg-[#F0F0E8] neo:text-black neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]",
          "neo:hover:bg-[#E5E5E0] neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none",
          "neo:active:translate-x-[2px] neo:active:translate-y-[2px]",
        ].join(" "),
        secondary: [
          "bg-paper-100 text-ink border border-hairline",
          "hover:bg-paper-200",
          "neo:bg-[#E5E5E0] neo:text-black neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]",
          "neo:hover:bg-[#D8D8D2] neo:hover:translate-x-[1px] neo:hover:translate-y-[1px] neo:hover:shadow-none",
          "neo:active:translate-x-[2px] neo:active:translate-y-[2px]",
        ].join(" "),
        ghost: [
          "bg-transparent text-ink hover:bg-paper-100",
          "neo:text-black neo:hover:bg-[#E5E5E0] neo:active:bg-[#E5E5E0]",
        ].join(" "),
        link: "text-brand-deep underline-offset-4 hover:underline neo:text-[#3367D6]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
