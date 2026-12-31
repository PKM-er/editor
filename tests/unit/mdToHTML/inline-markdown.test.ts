import { describe, expect, it } from "vitest";
import { inlineMarkdownToHTML } from "@pkmer/extension-md-to-html";

describe("inlineMarkdownToHTML", () => {
    it("renders inline formatting without a block wrapper", () => {
        expect(inlineMarkdownToHTML("# **bold** *em* ~~old~~ ==mark== `code`")).toBe(
            "# <strong>bold</strong> <em>em</em> <del>old</del> <mark>mark</mark> <code>code</code>",
        );
    });

    it("keeps allowed links and does not render embedded HTML or images", () => {
        const target = document.createElement("div");
        target.innerHTML = inlineMarkdownToHTML(
            '[safe](https://example.com) [relative](./docs) [unsafe](javascript:alert%281%29) <img src="x"> ![alt](x)',
        );
        expect([...target.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toEqual([
            "https://example.com",
            "./docs",
            null,
        ]);
        expect(target.querySelector("img")).toBeNull();
        expect(target.textContent).toContain('<img src="x"> alt');
    });
});
