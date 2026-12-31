import "./styles.css";
import { Underline } from "lucide-react";
import { defineInlineMark, type EditorFeature } from "@pkmer/extension-core";

/** 下划线：`<u>文本</u>`。源码里的标签保持可见，只提供切换命令、工具栏与气泡按钮 */
export function underline(): EditorFeature {
    return defineInlineMark({
        id: "underline",
        marker: "<u>",
        markerEnd: "</u>",
        label: { zh: "下划线", en: "Underline" },
        icon: Underline,
        order: 22,
        group: 1,
    });
}
