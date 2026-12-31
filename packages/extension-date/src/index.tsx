import "./styles.css";
import React, { lazy, Suspense, useSyncExternalStore } from "react";
import { EditorView } from "@codemirror/view";
import dayjs from "dayjs";
import { CalendarDays, Clock, Loader2 } from "lucide-react";
import {
    atCommands,
    defineFeature,
    isEnglishLocale,
    shellSlots,
    type AtCommandContext,
    type EditorFeature,
} from "@pkmer/extension-core";
import { Popover, PopoverContent, PopoverTrigger } from "@pkmer/extension-ui";

export { Calendar } from "./calendar";
export type { CalendarProps } from "./calendar";

// 日历组件（react-day-picker）首屏用不到，第一次选「自定义日期」时才加载。
const LazyCalendar = lazy(() => import("./calendar").then(({ Calendar }) => ({ default: Calendar })));

const WEEKDAY_ZH = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const WEEKDAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface DatePickRange {
    from: number;
    to: number;
}

/** 「自定义日期」待替换的 `@xxx` 触发词范围；每个编辑器一份 */
interface DatePickState {
    range: DatePickRange | null;
}

const pickStates = new WeakMap<EditorView, { state: DatePickState; listeners: Set<() => void> }>();

function holderFor(view: EditorView) {
    let holder = pickStates.get(view);
    if (!holder) {
        holder = { state: { range: null }, listeners: new Set() };
        pickStates.set(view, holder);
    }
    return holder;
}

function setPickRange(view: EditorView, range: DatePickRange | null): void {
    const holder = holderFor(view);
    holder.state = { range };
    holder.listeners.forEach((listener) => listener());
}

function usePickRange(view: EditorView): DatePickRange | null {
    const holder = holderFor(view);
    useSyncExternalStore(
        (listener) => {
            holder.listeners.add(listener);
            return () => {
                holder.listeners.delete(listener);
            };
        },
        () => holder.state,
        () => holder.state,
    );
    return holder.state.range;
}

/** 用给定文本替换触发词并把光标移到其后 */
function replaceRange(view: EditorView, range: DatePickRange, text: string): void {
    view.dispatch({
        changes: { from: range.from, to: range.to, insert: text },
        selection: { anchor: range.from + text.length },
        scrollIntoView: true,
    });
    view.focus();
}

/** 「自定义日期」的日历弹层 */
const DatePickerSlot: React.FC<{ view: EditorView }> = ({ view }) => {
    const range = usePickRange(view);
    return (
        <Popover open={range !== null} onOpenChange={(open) => !open && setPickRange(view, null)}>
            <PopoverTrigger asChild>
                <span className="hidden" />
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
                <Suspense fallback={<Loader2 role="status" className="m-4 size-5 animate-spin" />}>
                    {range && (
                        <LazyCalendar
                            mode="single"
                            selected={new Date()}
                            onSelect={(date) => {
                                if (date) replaceRange(view, range, `${dayjs(date).format("YYYY-MM-DD")} `);
                                setPickRange(view, null);
                            }}
                            initialFocus
                        />
                    )}
                </Suspense>
            </PopoverContent>
        </Popover>
    );
};

/**
 * `@` 菜单里的日期：今天、当前时间、星期直接插入，「自定义日期」弹出日历选择。
 */
export function date(): EditorFeature {
    return defineFeature("date", {
        extension: [
            atCommands.of([
                {
                    id: "date",
                    order: 10,
                    label: { zh: "今天日期", en: "Today" },
                    hint: () => dayjs().format("YYYY-MM-DD"),
                    keywords: "date today 今天 日期",
                    icon: <CalendarDays className="h-4 w-4" />,
                    run: ({ replaceTrigger }: AtCommandContext) => replaceTrigger(`${dayjs().format("YYYY-MM-DD")} `),
                },
                {
                    id: "time",
                    order: 11,
                    label: { zh: "当前时间", en: "Current Time" },
                    hint: () => dayjs().format("HH:mm"),
                    keywords: "time now 时间",
                    icon: <Clock className="h-4 w-4" />,
                    run: ({ replaceTrigger }: AtCommandContext) => replaceTrigger(`${dayjs().format("HH:mm")} `),
                },
                {
                    id: "weekday",
                    order: 12,
                    label: { zh: "星期", en: "Weekday" },
                    hint: () => (isEnglishLocale() ? WEEKDAY_EN : WEEKDAY_ZH)[dayjs().day()],
                    keywords: "weekday 星期",
                    icon: <CalendarDays className="h-4 w-4" />,
                    run: ({ replaceTrigger }: AtCommandContext) =>
                        replaceTrigger(`${(isEnglishLocale() ? WEEKDAY_EN : WEEKDAY_ZH)[dayjs().day()]} `),
                },
                {
                    id: "custom-date",
                    order: 13,
                    label: { zh: "自定义日期...", en: "Pick Date..." },
                    keywords: "calendar pick date 日历 选择",
                    icon: <CalendarDays className="h-4 w-4" />,
                    run: ({ view, trigger, dismiss }: AtCommandContext) => {
                        setPickRange(view, { from: trigger.from, to: trigger.to });
                        // 关掉菜单，并在光标离开触发词前不再弹出
                        dismiss();
                    },
                },
            ]),
            shellSlots.of([
                {
                    id: "date-picker",
                    render: ({ view }) => <DatePickerSlot view={view} />,
                },
            ]),
        ],
    });
}
