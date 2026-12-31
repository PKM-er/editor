import PkmerEditor, { type PkmerEditorRef } from "@pkmer/extension-core";
import { createRef } from "react";
import { render } from "@testing-library/react";
import { markdownFeatures } from "../../setup/test-features";

export function createTestEditor() {
    const editorRef = createRef<PkmerEditorRef>();
    const extensions = markdownFeatures();
    render(
        <PkmerEditor
            ref={editorRef}
            readonly={false}
            defaultValue=""
            className="ProseMirror"
            extensions={extensions}
        />,
    );
    return editorRef;
}
