import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** 编辑器内置的 class 合并工具，与宿主 UI 底层一致（clsx + tailwind-merge）。 */
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}
