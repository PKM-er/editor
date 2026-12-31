import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker, UI, SelectionState, DayFlag } from "react-day-picker";

import { cn, isEnglishLocale } from "@pkmer/extension-core";
import { buttonVariants } from "@pkmer/extension-ui";
import { zhCN, enUS } from "react-day-picker/locale";
export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
    return (
        <DayPicker
            locale={isEnglishLocale() ? enUS : zhCN}
            showOutsideDays={showOutsideDays}
            className={cn("p-3", className)}
            classNames={{
                [UI.Months]: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0 -ml-1  w-fit relative",
                [UI.Month]: "space-y-4",
                [UI.MonthCaption]: "flex flex-item justify-center items-center pt-5",
                [UI.Nav]: "absolute top-[1.4rem] inset-x-0 flex items-center justify-between",
                [UI.PreviousMonthButton]: cn(
                    buttonVariants({ variant: "ghost" }),
                    "h-5 w-5 bg-transparent p-0 opacity-50 hover:opacity-100 ml-6 inline-flex items-center justify-center disabled:opacity-10",
                ),
                [UI.NextMonthButton]: cn(
                    buttonVariants({ variant: "ghost" }),
                    "h-5 w-5 bg-transparent p-0 opacity-50 hover:opacity-100 mr-4 inline-flex items-center justify-center disabled:opacity-10",
                ),
                [UI.MonthGrid]: "w-full border-collapse space-y-1",
                [UI.Weekdays]: "flex",
                [UI.Weekday]: "text-muted-foreground rounded-md w-9 font-normal text-[0.8rem]",
                [UI.Week]: "flex w-full mt-2",
                [UI.Day]: cn(
                    "rounded",
                    "h-7",
                    "w-9",
                    "text-center",
                    "text-sm",
                    "p-0",
                    "relative",
                    "[&:has([aria-selected].day-range-end)]:rounded-r-md",
                    "[&:has([aria-selected].day-range-start)]:rounded-l-md",
                    "[&:has([aria-selected].day-outside)]:bg-accent/50",
                    "[&:has([aria-selected])]:bg-accent/0",
                    "first:[&:has([aria-selected])]:rounded-l-md",
                    "last:[&:has([aria-selected])]:rounded-r-md",
                    "focus-within:relative",
                    "focus-within:z-20",
                ),
                [UI.Chevron]: "h-4 w-4 pointer-events-auto",
                [UI.DayButton]: cn(
                    buttonVariants({ variant: "ghost" }),
                    "h-7 w-full p-0 font-normal aria-selected:opacity-100",
                ),
                [SelectionState.range_end]: cn(
                    "day-range-end",
                    "bg-primary/10 dark:bg-primary/20",
                    "text-primary-foreground",
                    "rounded-r-md",
                    "font-semibold",
                ),
                [SelectionState.selected]: cn(
                    "bg-primary/10 dark:bg-primary/20",
                    "text-primary-foreground",
                    "border-2 border-primary",
                    "rounded-md",
                    "font-semibold",
                    "hover:bg-primary/15 dark:hover:bg-primary/25",
                    "focus:bg-primary/15 dark:focus:bg-primary/25",
                    // 在 range 模式下，开始日期使用 selected 状态，需要左圆角
                    "[&.day-range-start]:rounded-l-md",
                ),
                [DayFlag.today]: "relative  current-day bg-primary/60  rounded-md ",
                [DayFlag.outside]:
                    "day-outside text-muted-foreground opacity-50 aria-selected:bg-accent/50 aria-selected:text-muted-foreground aria-selected:opacity-30",
                [DayFlag.disabled]: "text-muted-foreground opacity-50",
                [SelectionState.range_middle]: cn(
                    "aria-selected:bg-accent",
                    "aria-selected:text-accent-foreground",
                    "aria-selected:opacity-100",
                ),
                [DayFlag.hidden]: "invisible",
                ...classNames,
            }}
            components={{
                Chevron: (props) => {
                    if (props.orientation === "left") {
                        return <ChevronLeft {...props} />;
                    }
                    return <ChevronRight {...props} />;
                },
            }}
            {...props}
        />
    );
}
Calendar.displayName = "Calendar";

export { Calendar };
