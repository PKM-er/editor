import { ok as assert } from "devlop";
import { splice } from "micromark-util-chunked";
import { resolveAll } from "micromark-util-resolve-all";
import { codes, types } from "micromark-util-symbol";
import { Code, Construct, Event, Extension, State, Token, TokenizeContext } from "micromark-util-types";

/**
 * Create an extension for `micromark` to enable mark highlight syntax.
 *
 *   Configuration.
 * @returns {Extension}
 *   Extension for `micromark` that can be passed in `extensions`, to
 *   enable mark highlight syntax.
 */
export function markHighlight(): Extension {
    const tokenizer: Construct = {
        name: "highlight",
        tokenize: tokenizeHighlight,
        resolveAll: resolveAllHighlight,
    };

    return {
        text: { [codes.equalsTo]: tokenizer },
        insideSpan: { null: [tokenizer] },
        attentionMarkers: { null: [codes.equalsTo] },
    };

    /**
     * Take events and resolve highlight.
     *
     * @type {Resolver}
     */
    function resolveAllHighlight(events: Event[], context: TokenizeContext): Event[] {
        let index = -1;

        // Walk through all events.
        while (++index < events.length) {
            const event = events[index];
            if (!event) continue;

            // Find a token that can close.
            if (
                event[0] === "enter" &&
                event[1] &&
                event[1].type === "highlightSequenceTemporary" &&
                (event[1] as any)._close
            ) {
                let open = index;

                // Now walk back to find an opener.
                while (open--) {
                    const openEvent = events[open];
                    if (!openEvent) continue;

                    // Find a token that can open the closer.
                    if (
                        openEvent[0] === "exit" &&
                        openEvent[1] &&
                        openEvent[1].type === "highlightSequenceTemporary" &&
                        (openEvent[1] as any)._open &&
                        // If the sizes are the same:
                        event[1].end.offset - event[1].start.offset ===
                            openEvent[1].end.offset - openEvent[1].start.offset
                    ) {
                        event[1].type = "highlightSequence";
                        openEvent[1].type = "highlightSequence";

                        const highlight: Token = {
                            type: "highlight",
                            start: Object.assign({}, openEvent[1].start),
                            end: Object.assign({}, event[1].end),
                        };

                        const text: Token = {
                            type: "highlightText",
                            start: Object.assign({}, openEvent[1].end),
                            end: Object.assign({}, event[1].start),
                        };

                        const nextEvents: Event[] = [
                            ["enter", highlight, context],
                            ["enter", openEvent[1], context],
                            ["exit", openEvent[1], context],
                            ["enter", text, context],
                        ];

                        const insideSpan = context.parser.constructs.insideSpan.null;

                        if (insideSpan) {
                            // Between.
                            splice(
                                nextEvents,
                                nextEvents.length,
                                0,
                                resolveAll(insideSpan, events.slice(open + 1, index), context),
                            );
                        }

                        // Closing.
                        splice(nextEvents, nextEvents.length, 0, [
                            ["exit", text, context],
                            ["enter", event[1], context],
                            ["exit", event[1], context],
                            ["exit", highlight, context],
                        ]);

                        splice(events, open - 1, index - open + 3, nextEvents);

                        index = open + nextEvents.length - 2;
                        break;
                    }
                }
            }
        }

        index = -1;

        while (++index < events.length) {
            const event = events[index];
            if (!event) continue;

            if (event[1] && event[1].type === "highlightSequenceTemporary") {
                event[1].type = types.data;
            }
        }

        return events;
    }

    function tokenizeHighlight(this: TokenizeContext, effects: any, ok: State, nok: State): State {
        const previous = this.previous;
        const events = this.events;
        let size = 0;

        return start;

        function start(code: Code): State {
            assert(code === codes.equalsTo, "expected `=`");

            // 若前一个字符就是 `=`，说明属于 3+ 连续等号（如 `===`）的后半段，绝不误匹配为高亮
            if (previous === codes.equalsTo) {
                return nok(code) as State;
            }

            const lastEvent = events[events.length - 1];
            // Only check for escape characters
            if (lastEvent && lastEvent[1] && lastEvent[1].type === types.characterEscape) {
                return nok(code) as State;
            }

            effects.enter("highlightSequenceTemporary");
            return more(code);
        }

        function more(code: Code): State {
            if (code === codes.equalsTo) {
                // 连续超过 2 个等号（如 ===）不能作为高亮分隔符
                if (size >= 2) return nok(code) as State;
                effects.consume(code);
                size++;
                return more;
            }

            if (size !== 2) return nok(code) as State;
            const token = effects.exit("highlightSequenceTemporary");
            // Simplify the opening/closing conditions to always allow highlights
            token._open = true;
            token._close = true;
            return ok(code) as State;
        }
    }
}
