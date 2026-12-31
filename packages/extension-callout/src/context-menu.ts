import {
    isEnglishLocale,
    MENU_ICONS,
    type EditorContextMenuProvider,
    type EditorContextMenuActionItem,
} from "@pkmer/extension-core";
import { OBSIDIAN_CALLOUT_SPECS, renderCalloutIconSvg, resolveCalloutSpec } from "./callout-helper";

/** 标注块右键菜单场景的载荷：当前类型 / 折叠状态与各操作入口 */
export interface CalloutContextMenuPayload {
    type: string;
    fold: "" | "+" | "-";
    collapsed: boolean;
    setType: (nextType: string) => void;
    toggleFold: () => void;
    clearFold: () => void;
    openTypePicker: () => void;
    deleteCallout: () => void;
}

/**
 * 13 种 Obsidian 官方 Callout 类型菜单项，可供 Callout 或任意自定义区块复用。
 */
export function buildCalloutTypeMenuItems(
    currentType: string,
    onSelectType: (canonicalType: string) => void,
): EditorContextMenuActionItem[] {
    const currentCanonical = resolveCalloutSpec(currentType).canonical;
    return OBSIDIAN_CALLOUT_SPECS.map((spec) => ({
        id: `callout-type-${spec.canonical}`,
        label: spec.label,
        iconSvg: renderCalloutIconSvg(spec.canonical),
        iconColor: `rgb(${spec.rgbVar})`,
        checked: spec.canonical === currentCanonical,
        onSelect: () => onSelectType(spec.canonical),
    }));
}

/** 标注块内置右键菜单：切换类型（子菜单）、折叠 / 展开取消折叠属性、删除 */
export const calloutContextMenu: EditorContextMenuProvider<CalloutContextMenuPayload> = (ctx) => {
    const p = ctx.payload;
    if (!p) return null;
    const isEn = isEnglishLocale();
    const curSpec = resolveCalloutSpec(p.type);

    return [
        {
            type: "submenu",
            id: "callout-switch-type-submenu",
            label: isEn ? "Switch Callout Type" : "切换 Callout 类型",
            iconSvg: renderCalloutIconSvg(p.type),
            iconColor: `rgb(${curSpec.rgbVar})`,
            children: buildCalloutTypeMenuItems(p.type, p.setType),
        },
        {
            id: "callout-toggle-fold",
            label: p.collapsed
                ? isEn
                    ? "Expand callout"
                    : "展开 Callout"
                : isEn
                  ? "Collapse callout"
                  : "折叠 Callout",
            iconSvg: MENU_ICONS.fold,
            onSelect: p.toggleFold,
        },
        ...(p.fold
            ? [
                  {
                      id: "callout-clear-fold",
                      label: isEn ? "Disable folding" : "取消折叠属性",
                      iconSvg: MENU_ICONS.minus,
                      onSelect: p.clearFold,
                  } satisfies EditorContextMenuActionItem,
              ]
            : []),
        { type: "separator" },
        {
            id: "callout-delete",
            label: isEn ? "Delete callout" : "删除 Callout",
            iconSvg: MENU_ICONS.trash,
            danger: true,
            onSelect: p.deleteCallout,
        },
    ];
};
