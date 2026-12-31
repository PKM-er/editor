/*
 * @Author: cumany cuman@qq.com
 * @Date: 2024-08-27 22:11:07
 * @LastEditors: cumany cuman@qq.com
 * @LastEditTime: 2024-10-22 12:41:34
 * @Description:
 */
import * as React from "react";

import { cn } from "@pkmer/extension-core";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, ...props }, ref) => {
    return (
        <input
            type={type}
            className={cn(
                "flex h-10 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground",
                "focus-visible:outline-none focus-visible:border-primary/80 ",
                // 禁用状态
                "disabled:cursor-not-allowed disabled:opacity-50",
                className,
            )}
            ref={ref}
            {...props}
        />
    );
});
Input.displayName = "Input";

export { Input };
