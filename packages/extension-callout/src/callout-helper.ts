import {
    LucideIcon,
    Pencil,
    ClipboardList,
    Info,
    CheckCircle2,
    Flame,
    Check,
    HelpCircle,
    AlertTriangle,
    X,
    Zap,
    Bug,
    List,
    Quote,
} from "lucide-react";

export interface ObsidianCalloutSpec {
    /** 规范主类型（13 种 Obsidian 官方一级类型之一） */
    canonical: string;
    /** 默认展示标题 */
    label: string;
    /** 全部官方别名（含主类型自身） */
    aliases: readonly string[];
    /** 对应 globals.css 中 Obsidian 官方亮/暗自适应 RGB 变量表达式 */
    rgbVar: string;
    /** Lucide React 图标（供工具栏等 React 组件使用） */
    icon: LucideIcon;
    /** 标准 16x16 Lucide SVG 内部路径（供 CM6 Widget 与 MarkdownReadonlyView 同源渲染） */
    svgInner: string;
}

/**
 * Obsidian 官方完整 13 种标准 Callout 规范（图标、配色、别名 1:1 对齐 Obsidian Help Docs）。
 */
export const OBSIDIAN_CALLOUT_SPECS: readonly ObsidianCalloutSpec[] = [
    {
        canonical: "note",
        label: "Note",
        aliases: ["note"],
        rgbVar: "var(--color-blue-rgb, 8, 109, 221)",
        icon: Pencil,
        svgInner:
            '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    },
    {
        canonical: "abstract",
        label: "Abstract",
        aliases: ["abstract", "summary", "tldr"],
        rgbVar: "var(--color-cyan-rgb, 0, 191, 188)",
        icon: ClipboardList,
        svgInner:
            '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    },
    {
        canonical: "info",
        label: "Info",
        aliases: ["info"],
        rgbVar: "var(--color-blue-rgb, 8, 109, 221)",
        icon: Info,
        svgInner: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    },
    {
        canonical: "todo",
        label: "Todo",
        aliases: ["todo"],
        rgbVar: "var(--color-blue-rgb, 8, 109, 221)",
        icon: CheckCircle2,
        svgInner: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    },
    {
        canonical: "tip",
        label: "Tip",
        aliases: ["tip", "hint", "important"],
        rgbVar: "var(--color-cyan-rgb, 0, 191, 188)",
        icon: Flame,
        svgInner:
            '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    },
    {
        canonical: "success",
        label: "Success",
        aliases: ["success", "check", "done"],
        rgbVar: "var(--color-green-rgb, 8, 185, 78)",
        icon: Check,
        svgInner: '<path d="M20 6 9 17l-5-5"/>',
    },
    {
        canonical: "question",
        label: "Question",
        aliases: ["question", "help", "faq"],
        rgbVar: "var(--color-orange-rgb, 236, 117, 0)",
        icon: HelpCircle,
        svgInner:
            '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    },
    {
        canonical: "warning",
        label: "Warning",
        aliases: ["warning", "caution", "attention"],
        rgbVar: "var(--color-orange-rgb, 236, 117, 0)",
        icon: AlertTriangle,
        svgInner:
            '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    },
    {
        canonical: "failure",
        label: "Failure",
        aliases: ["failure", "fail", "missing"],
        rgbVar: "var(--color-red-rgb, 233, 49, 71)",
        icon: X,
        svgInner: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    },
    {
        canonical: "danger",
        label: "Danger",
        aliases: ["danger", "error"],
        rgbVar: "var(--color-red-rgb, 233, 49, 71)",
        icon: Zap,
        svgInner:
            '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    },
    {
        canonical: "bug",
        label: "Bug",
        aliases: ["bug"],
        rgbVar: "var(--color-red-rgb, 233, 49, 71)",
        icon: Bug,
        svgInner:
            '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
    },
    {
        canonical: "example",
        label: "Example",
        aliases: ["example"],
        rgbVar: "var(--color-purple-rgb, 120, 82, 238)",
        icon: List,
        svgInner:
            '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
    },
    {
        canonical: "quote",
        label: "Quote",
        aliases: ["quote", "cite"],
        rgbVar: "158, 158, 158",
        icon: Quote,
        svgInner:
            '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
    },
] as const;

const aliasToSpec = new Map<string, ObsidianCalloutSpec>();
export const CALLOUT_ICONS: Record<string, LucideIcon> = {};

for (const spec of OBSIDIAN_CALLOUT_SPECS) {
    for (const alias of spec.aliases) {
        aliasToSpec.set(alias, spec);
        CALLOUT_ICONS[alias] = spec.icon;
    }
}
CALLOUT_ICONS.default = OBSIDIAN_CALLOUT_SPECS[0].icon;

export function resolveCalloutSpec(rawType: string): ObsidianCalloutSpec {
    const key = (rawType || "note").trim().toLowerCase();
    return aliasToSpec.get(key) ?? OBSIDIAN_CALLOUT_SPECS[0];
}

export function determineCalloutType(type: string): string {
    return resolveCalloutSpec(type).canonical;
}

export function formatDefaultCalloutTitle(rawType: string): string {
    const clean = (rawType || "note").trim();
    if (!clean) return "Note";
    return clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase();
}

export function renderCalloutIconSvg(rawType: string): string {
    const spec = resolveCalloutSpec(rawType);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${spec.svgInner}</svg>`;
}

export const CALLOUT_FOLD_CHEVRON_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export const CALLOUT_EDIT_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg>';
