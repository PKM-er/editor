import { forwardRef, useMemo } from "react";
import { CmMarkdownEditor, type PkmerEditorProps, type PkmerEditorRef } from "@pkmer/extension-core";
import { createDefaultExtensions } from "./default-extensions";

export * from "@pkmer/extension-core";
export { createDefaultExtensions };

/** 开箱即用的编辑器；显式传入 extensions 时，以宿主提供的配置为准。 */
export const PkmerEditor = forwardRef<PkmerEditorRef, PkmerEditorProps>(function PkmerEditor(props, ref) {
    const defaults = useMemo(createDefaultExtensions, []);
    return <CmMarkdownEditor {...props} extensions={props.extensions ?? defaults} ref={ref} />;
});

export default PkmerEditor;
