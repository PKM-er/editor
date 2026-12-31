import * as Basic from "./basic-syntax";
import * as Mixed from "./mixed-syntax";

type DocsItem = {
    id: string;
    name: string;
    content: string;
};

export const basicSyntax: DocsItem[] = [
    {
        id: "heading",
        name: "Heading",
        content: Basic.heading,
    },
    {
        id: "paragraphs",
        name: "Paragraphs",
        content: Basic.paragraphs,
    },
    {
        id: "line-break",
        name: "Line Break",
        content: Basic.lineBreak,
    },
    {
        id: "emphasis",
        name: "Emphasis",
        content: Basic.emphasis,
    },
    {
        id: "blockquote",
        name: "Blockquote",
        content: Basic.blockquote,
    },
    {
        id: "list",
        name: "List",
        content: Basic.list,
    },
    {
        id: "code",
        name: "Code",
        content: Basic.code,
    },
    {
        id: "horizontal-rule",
        name: "Horizontal Rule",
        content: Basic.horizontalRule,
    },
    {
        id: "link",
        name: "Link",
        content: Basic.link,
    },
    {
        id: "image",
        name: "Image",
        content: Basic.image,
    },
    {
        id: "callout",
        name: "Callout",
        content: Basic.callout,
    },
    {
        id: "math",
        name: "Math",
        content: Basic.math,
    },
    {
        id: "tag",
        name: "Tag",
        content: Basic.tag,
    },
];

export const mixedSyntax: DocsItem[] = [
    {
        id: "total",
        name: "Total",
        content: Mixed.total,
    },
    {
        id: "article",
        name: "Article",
        content: Mixed.article,
    },
    {
        id: "links",
        name: "Links",
        content: Mixed.links,
    },
    {
        id: "todos",
        name: "Todos",
        content: Mixed.todos,
    },
    {
        id: "toMarkdown",
        name: "To Markdown",
        content: Mixed.toMarkdown,
    },
    {
        id: "codes",
        name: "Codes",
        content: Mixed.codes,
    },
    {
        id: "cambio",
        name: "Cambio",
        content: Mixed.cambio,
    },
];

export default basicSyntax;
