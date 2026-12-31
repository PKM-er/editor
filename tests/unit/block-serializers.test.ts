// 从 thino-web 的 cm6-markdown-editor.test.tsx 迁入：块内编辑器（表格 / Callout / 图片）的模型解析与序列化。
import { describe, expect, it } from "vitest";
import { parseMarkdownTable, serializeMarkdownTable } from "../widgets/table-widget";
import { parseMarkdownCallout, serializeMarkdownCallout } from "../widgets/callout-widget";
import { parseMarkdownImageSyntax, serializeMarkdownImage } from "../widgets/image-widget";

describe("Table / Callout / Image block models", () => {
    it("round-trips Table, Callout, and Image block editor models cleanly", () => {
        const tableRaw = "| Name | Score | Notes |\n| :--- | :---: | ---: |\n| Alice | 98 | a \\| b |";
        const parsedTable = parseMarkdownTable(tableRaw)!;
        expect(parsedTable).not.toBeNull();
        expect(parsedTable.alignments).toEqual(["left", "center", "right"]);
        expect(parsedTable.rows[0][2]).toBe("a | b");
        const serializedTable = serializeMarkdownTable(parsedTable);
        expect(serializedTable).toContain("a \\| b");
        expect(parseMarkdownTable(serializedTable)?.alignments).toEqual(["left", "center", "right"]);

        const calloutRaw = "> [!summary]- Watch out\n> First line\n>\n> Third line";
        const parsedCallout = parseMarkdownCallout(calloutRaw)!;
        expect(parsedCallout.type).toBe("summary");
        expect(parsedCallout.fold).toBe("-");
        expect(parsedCallout.title).toBe("Watch out");
        expect(serializeMarkdownCallout(parsedCallout)).toBe(calloutRaw);

        const parsedImg = parseMarkdownImageSyntax("![cover|400x250](https://img.test/p.png)")!;
        expect(parsedImg).toEqual({
            alt: "cover",
            src: "https://img.test/p.png",
            title: undefined,
            width: 400,
            height: 250,
        });
        expect(serializeMarkdownImage(parsedImg)).toBe("![cover|400x250](https://img.test/p.png)");
    });
});
