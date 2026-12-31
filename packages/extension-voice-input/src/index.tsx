import "./styles.css";
import { showToast, ToastType, defineFeature, toolbarItems, type EditorFeature } from "@pkmer/extension-core";
import { CmVoiceInputButton } from "./voice-input";

export { CmVoiceInputButton } from "./voice-input";
export type { CmVoiceInputButtonProps } from "./voice-input";

export interface VoiceInputOptions {
    /** 录音上传；配置后麦克风可录制音频并插入音频卡片，否则只有语音转文字 */
    uploadAudio?: (file: File) => Promise<string>;
    /** 上传失败回调；不传时用编辑器轻提示（`onShowToast`）报告 */
    onUploadError?: (error: unknown) => void;
}

/**
 * 语音输入：麦克风双模式——语音转文字直接写入，或录制音频上传为音频卡片（需 `uploadAudio`）。
 * 工具栏按钮；依赖浏览器的 SpeechRecognition / MediaRecorder。
 */
export function voiceInput(options: VoiceInputOptions = {}): EditorFeature {
    return defineFeature("voice-input", {
        extension: toolbarItems.of([
            {
                id: "voice",
                order: 43,
                group: 3,
                render: ({ view, buttonClassName }) => (
                    <CmVoiceInputButton
                        view={view}
                        uploadAudio={options.uploadAudio}
                        onUploadError={
                            options.onUploadError ??
                            ((error: unknown) => {
                                const message = error instanceof Error ? error.message : "Audio upload failed";
                                showToast(view, message, ToastType.Error);
                            })
                        }
                        buttonClassName={buttonClassName()}
                    />
                ),
            },
        ]),
    });
}
