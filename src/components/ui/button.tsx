import * as React from "react";
import { cn } from "../../lib/utils";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: "primary" | "secondary" | "outline" | "ghost" | "link";
    size?: "default" | "sm" | "lg" | "icon";
    asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant = "primary", size = "default", asChild: _asChild = false, ...props }, ref) => {
        void _asChild;
        const baseStyles =
            "inline-flex items-center justify-center whitespace-nowrap rounded-full text-sm font-bold ring-offset-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10d772] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98]";

        const variants = {
            primary: "bg-[#101b0d] text-white hover:bg-black shadow-md",
            secondary: "bg-[#10d772] text-[#101b0d] hover:bg-[#0ec266] shadow-sm",
            outline: "border border-gray-200 bg-white text-[#101b0d] hover:bg-[#f7f8f6]",
            ghost: "hover:bg-gray-100 text-[#101b0d]",
            link: "text-[#0a9e52] underline-offset-4 hover:underline",
        };

        const sizes = {
            default: "h-12 px-6 py-3 text-sm",
            sm: "h-9 px-4 text-xs",
            lg: "h-14 px-8 text-base",
            icon: "h-11 w-11",
        };

        return (
            <button
                className={cn(baseStyles, variants[variant], sizes[size], className)}
                ref={ref}
                {...props}
            />
        );
    }
);
Button.displayName = "Button";

export { Button };
