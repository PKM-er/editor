import { useEffect, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import PkmerEditor, { type PkmerEditorRef } from "@pkmer/extension-core";
import { blockquote } from "@pkmer/extension-blockquote";
import { bold } from "@pkmer/extension-bold";
import { callout } from "@pkmer/extension-callout";
import { code } from "@pkmer/extension-code";
import { codeBlock } from "@pkmer/extension-code-block";
import { heading } from "@pkmer/extension-heading";
import { highlight } from "@pkmer/extension-highlight";
import { horizontalRule } from "@pkmer/extension-horizontal-rule";
import { iframe } from "@pkmer/extension-iframe";
import { image } from "@pkmer/extension-image";
import { italic } from "@pkmer/extension-italic";
import { link } from "@pkmer/extension-link";
import { list } from "@pkmer/extension-list";
import { math } from "@pkmer/extension-math";
import { strike } from "@pkmer/extension-strike";
import { table } from "@pkmer/extension-table";
import { tag } from "@pkmer/extension-tag";
import { task } from "@pkmer/extension-task";
import { toolbar } from "@pkmer/extension-toolbar";
import { underline } from "@pkmer/extension-underline";
import { basicSyntax, mixedSyntax } from "./docs";

const SAMPLE_DOC = `# Pkmer Editor 所见即所得

支持 **粗体**、*斜体*、==高亮==、~~删除线~~、\`行内代码\`、[链接](https://github.com/PKM-er/editor)、 #标签 以及行内公式 $E = mc^2$。

- [ ] 全程所见即所得，点击标题/粗体/列表均不跳回源码
- [x] 底层 1:1 纯 UTF-8 Markdown，与本地 Obsidian 无损同步

> [!tip]+ **Callout 标题**支持 *行内样式* 和 \`code\`
> 点标题就能编辑原始 Markdown；移开焦点后会重新渲染。
> 正文内置嵌套编辑器，直接所见即所得写 **粗体**、\`行内代码\`、==高亮== 与 $a^2+b^2=c^2$，全程零 \`>\` 噪音。

| 功能 | 预览体验 | 本地同步 |
| :--- | :---: | ---: |
| 表格 | 块内单元格直编 | 1:1 GFM |
| 公式 | 行内悬浮预览 / 块级编辑器 | 原生 LaTeX |

$$
\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}
$$
`;

const sampleGroups = [
    { name: "基础语法", samples: basicSyntax },
    { name: "组合样例", samples: mixedSyntax },
];

type Sample = (typeof basicSyntax)[number];
type CopyResult = { sample: Sample; copied: boolean };

const iconPaths = {
    samples: "M3 5.5h10v8H3z M5.5 3h8v8 M5.5 8.5h5 M5.5 10.5h3",
    copy: "M5.5 5.5h7v7h-7z M10.5 3.5h-7v7",
    check: "m3.75 8 2.75 2.75 5.75-5.5",
    chevron: "m4.5 6.25 3.5 3.5 3.5-3.5",
    editor: "M3.5 4.5h9 M8 4.5v7 M5.5 11.5h5 M3.5 4.5v2 M12.5 4.5v2",
    source: "m5.25 5-3 3 3 3 M10.75 5l3 3-3 3 M9 3.5l-2 9",
    sun: "M8 5.25a2.75 2.75 0 1 0 0 5.5 2.75 2.75 0 0 0 0-5.5ZM8 1.75v1.5m0 9.5v1.5M1.75 8h1.5m9.5 0h1.5M3.58 3.58l1.06 1.06m6.72 6.72 1.06 1.06m0-8.84-1.06 1.06m-6.72 6.72-1.06 1.06",
    moon: "M13.25 9.25A5.75 5.75 0 0 1 6.75 2.75 5.75 5.75 0 1 0 13.25 9.25Z",
};

function Icon({ name }: { name: keyof typeof iconPaths }) {
    return (
        <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" fill="none">
            <path
                d={iconPaths[name]}
                stroke="currentColor"
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function normalizeLineEndings(markdown: string) {
    return markdown.replace(/\r\n?/g, "\n");
}

function App() {
    const editorRef = useRef<PkmerEditorRef>(null);
    const [markdown, setMarkdown] = useState(SAMPLE_DOC);
    const [isDark, setIsDark] = useState(true);
    const [samplesOpen, setSamplesOpen] = useState(false);
    const [copyResult, setCopyResult] = useState<CopyResult | null>(null);
    const copyRequest = useRef(0);

    // Apply the theme to the body so portaled editor controls inherit it too.
    useEffect(() => {
        const { classList } = document.body;
        const wasDark = classList.contains("dark");
        const wasLight = classList.contains("light");
        classList.toggle("dark", isDark);
        classList.toggle("light", !isDark);
        return () => {
            classList.toggle("dark", wasDark);
            classList.toggle("light", wasLight);
        };
    }, [isDark]);

    const [extensions] = useState(() => [
        heading(),
        bold(),
        italic(),
        underline(),
        highlight(),
        strike(),
        code(),
        codeBlock(),
        list(),
        task(),
        blockquote(),
        horizontalRule(),
        link(),
        tag(),
        table(),
        callout(),
        math(),
        image(),
        iframe(),
        toolbar(),
        EditorView.contentAttributes.of({ "aria-labelledby": "playground-editor-title" }),
    ]);

    function updateMarkdown(value: string) {
        const next = normalizeLineEndings(value);
        setMarkdown((current) => (current === next ? current : next));
    }

    async function copySample(sample: Sample) {
        const request = ++copyRequest.current;
        setCopyResult(null);
        try {
            await navigator.clipboard.writeText(sample.content);
            if (request === copyRequest.current) setCopyResult({ sample, copied: true });
        } catch {
            if (request === copyRequest.current) setCopyResult({ sample, copied: false });
        }
    }

    return (
        <div className="playground-workspace">
            <aside className="playground-sidebar" aria-label="测试样例" data-expanded={samplesOpen}>
                <div className="playground-sidebar-heading">
                    <h2>
                        <Icon name="samples" /> 测试样例
                    </h2>
                    <button
                        type="button"
                        className="playground-samples-toggle"
                        aria-expanded={samplesOpen}
                        aria-controls="playground-samples"
                        onClick={() => setSamplesOpen((open) => !open)}
                    >
                        <Icon name="samples" /> 测试样例 <Icon name="chevron" />
                    </button>
                    <button
                        type="button"
                        className="playground-theme-toggle"
                        aria-label={isDark ? "切换到亮色主题" : "切换到暗色主题"}
                        onClick={() => setIsDark((current) => !current)}
                    >
                        <Icon name={isDark ? "sun" : "moon"} />
                    </button>
                </div>
                <div className="playground-samples" id="playground-samples">
                    {/* <p className="playground-hint">点击复制 Markdown，再粘贴到任一栏。</p> */}
                    {sampleGroups.map(({ name, samples }) => (
                        <div className="playground-sample-group" key={name}>
                            <h3>{name}</h3>
                            <ul>
                                {samples.map((sample) => {
                                    const copied = copyResult?.copied && copyResult.sample.id === sample.id;
                                    return (
                                        <li key={sample.id}>
                                            <button
                                                type="button"
                                                className="playground-sample"
                                                data-copied={copied || undefined}
                                                onClick={() => void copySample(sample)}
                                            >
                                                {sample.name}
                                                <Icon name={copied ? "check" : "copy"} />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ))}
                </div>
                <p className="playground-copy-status" role="status" data-result={copyResult?.copied}>
                    {copyResult &&
                        (copyResult.copied
                            ? `已复制 ${copyResult.sample.name}，可粘贴到任一栏。`
                            : `无法复制 ${copyResult.sample.name}，请检查浏览器的剪贴板权限。`)}
                </p>
            </aside>

            <main className="playground-panes" aria-label="Markdown 测试工作区">
                <section className="playground-pane" aria-labelledby="playground-editor-title">
                    <div className="playground-pane-header">
                        <Icon name="editor" />
                        <div>
                            <h2 id="playground-editor-title">所见即所得</h2>
                            <p>在渲染后的内容中直接编辑</p>
                        </div>
                    </div>
                    <PkmerEditor
                        ref={editorRef}
                        defaultValue={SAMPLE_DOC}
                        value={markdown}
                        onChange={() => {
                            if (editorRef.current) updateMarkdown(editorRef.current.getMarkdown());
                        }}
                        readonly={false}
                        extensions={extensions}
                        className="playground-editor"
                    />
                </section>
                <section className="playground-pane playground-source" aria-labelledby="playground-source-title">
                    <div className="playground-pane-header">
                        <Icon name="source" />
                        <div>
                            <h2 id="playground-source-title">
                                <label htmlFor="playground-markdown">Markdown 源码</label>
                            </h2>
                            <p>查看和编辑未渲染的纯文本</p>
                        </div>
                    </div>
                    <textarea
                        id="playground-markdown"
                        className="playground-textarea"
                        value={markdown}
                        onChange={(event) => updateMarkdown(event.currentTarget.value)}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoComplete="off"
                    />
                </section>
            </main>
        </div>
    );
}

export default App;
