import React, { useCallback, useEffect, useRef, useState } from "react";
import type { EditorView } from "@codemirror/view";
import { Mic, MicOff, Square, Radio, Loader2, X, Check } from "lucide-react";
import { cn, isEnglishLocale } from "@pkmer/extension-core";

export interface CmVoiceInputButtonProps {
    view: EditorView | null;
    uploadAudio?: (file: File) => Promise<string>;
    onUploadError?: (error: unknown) => void;
    buttonClassName?: string;
}

type VoiceMode = "dictate" | "record";

interface SpeechRecognitionAlternativeLike {
    transcript: string;
}
interface SpeechRecognitionResultLike {
    isFinal: boolean;
    0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
    resultIndex: number;
    results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    onresult: ((e: SpeechRecognitionEventLike) => void) | null;
    onerror: ((e: { error?: string }) => void) | null;
    onend: (() => void) | null;
    start: () => void;
    stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
    if (typeof window === "undefined") return null;
    const w = window as unknown as Record<string, unknown>;
    return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => SpeechRecognitionLike) | null;
}

function formatDuration(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
}

function pickAudioMimeType(): { mimeType: string; ext: string } {
    if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
        return { mimeType: "audio/webm", ext: "webm" };
    }
    const candidates = [
        { mimeType: "audio/mp4;codecs=mp4a.40.2", ext: "m4a" },
        { mimeType: "audio/mp4", ext: "m4a" },
        { mimeType: "audio/webm;codecs=opus", ext: "webm" },
        { mimeType: "audio/webm", ext: "webm" },
        { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
    ];
    for (const c of candidates) {
        if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    }
    return { mimeType: "audio/webm", ext: "webm" };
}

/**
 * 编辑器工具栏双模式麦克风速录组件：
 * 1. 实时语音转文字（SpeechRecognition）：边说边将定稿文字实时写入光标位置；
 * 2. 语音录音存档（MediaRecorder）：带计时与音量指示，完成上传后插入跨端互通的 `![录音 m:ss](url)` 播放器。
 */
export const CmVoiceInputButton: React.FC<CmVoiceInputButtonProps> = ({
    view,
    uploadAudio,
    onUploadError,
    buttonClassName,
}) => {
    const isEn = isEnglishLocale();
    const hasSpeechApi = Boolean(getSpeechRecognitionCtor());

    const [menuOpen, setMenuOpen] = useState(false);
    const [activeMode, setActiveMode] = useState<VoiceMode | null>(null);
    const [interimText, setInterimText] = useState("");
    const [elapsedSec, setElapsedSec] = useState(0);
    const [audioLevel, setAudioLevel] = useState(0.15);
    const [uploading, setUploading] = useState(false);

    const hostRef = useRef<HTMLDivElement>(null);
    const speechRef = useRef<SpeechRecognitionLike | null>(null);
    const recorderRef = useRef<MediaRecorder | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const audioCtxRef = useRef<AudioContext | null>(null);
    const rafRef = useRef<number | null>(null);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const discardRef = useRef(false);
    const elapsedRef = useRef(0);

    const insertAtCursor = useCallback(
        (text: string) => {
            if (!view || !text) return;
            const { to } = view.state.selection.main;
            view.dispatch({
                changes: { from: to, insert: text },
                selection: { anchor: to + text.length },
                scrollIntoView: true,
            });
            view.focus();
        },
        [view],
    );

    const cleanupMediaResources = useCallback(() => {
        if (timerRef.current) {
            clearInterval(timerRef.current);
            timerRef.current = null;
        }
        if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        if (audioCtxRef.current) {
            audioCtxRef.current.close().catch(() => {});
            audioCtxRef.current = null;
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
        recorderRef.current = null;
        setAudioLevel(0.15);
    }, []);

    const stopAll = useCallback(
        (discardRecording = false) => {
            if (speechRef.current) {
                try {
                    speechRef.current.onend = null;
                    speechRef.current.stop();
                } catch {
                    // ignore
                }
                speechRef.current = null;
                setInterimText("");
                setActiveMode(null);
            }
            if (recorderRef.current && recorderRef.current.state !== "inactive") {
                discardRef.current = discardRecording;
                try {
                    recorderRef.current.stop();
                } catch {
                    cleanupMediaResources();
                    setActiveMode(null);
                }
            } else {
                cleanupMediaResources();
                setActiveMode(null);
            }
        },
        [cleanupMediaResources],
    );

    useEffect(() => {
        return () => {
            stopAll(true);
        };
    }, [stopAll]);

    useEffect(() => {
        if (!menuOpen) return;
        const onPointerDown = (e: PointerEvent) => {
            if (hostRef.current && !hostRef.current.contains(e.target as Node)) {
                setMenuOpen(false);
            }
        };
        document.addEventListener("pointerdown", onPointerDown);
        return () => document.removeEventListener("pointerdown", onPointerDown);
    }, [menuOpen]);

    const startDictation = useCallback(() => {
        const Ctor = getSpeechRecognitionCtor();
        if (!Ctor) {
            onUploadError?.(
                new Error(
                    isEn
                        ? "Speech recognition is unavailable in this browser; please use Voice Recording."
                        : "当前浏览器不支持语音转文字，已支持切换到「语音录音」模式。",
                ),
            );
            return;
        }
        setMenuOpen(false);
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = isEn ? "en-US" : "zh-CN";

        rec.onresult = (event) => {
            let finalText = "";
            let interim = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const res = event.results[i];
                const transcript = res[0]?.transcript || "";
                if (res.isFinal) {
                    finalText += transcript;
                } else {
                    interim += transcript;
                }
            }
            setInterimText(interim);
            if (finalText) {
                insertAtCursor(finalText);
            }
        };

        rec.onerror = (e) => {
            if (e.error && e.error !== "aborted" && e.error !== "no-speech") {
                onUploadError?.(new Error(isEn ? `Voice error: ${e.error}` : `语音识别异常: ${e.error}`));
            }
            speechRef.current = null;
            setInterimText("");
            setActiveMode(null);
        };

        rec.onend = () => {
            speechRef.current = null;
            setInterimText("");
            setActiveMode(null);
        };

        try {
            rec.start();
            speechRef.current = rec;
            setActiveMode("dictate");
        } catch (err) {
            onUploadError?.(err);
        }
    }, [insertAtCursor, isEn, onUploadError]);

    const startRecording = useCallback(async () => {
        if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
            onUploadError?.(new Error(isEn ? "Microphone access is unavailable." : "当前环境无法访问麦克风"));
            return;
        }
        setMenuOpen(false);
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;
            const { mimeType, ext } = pickAudioMimeType();
            const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
            chunksRef.current = [];
            discardRef.current = false;
            elapsedRef.current = 0;
            setElapsedSec(0);

            // 音量指示器（非关键路径，失败静默降级）
            try {
                const AudioCtx =
                    window.AudioContext ||
                    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
                const ctx = new AudioCtx();
                audioCtxRef.current = ctx;
                const source = ctx.createMediaStreamSource(stream);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                source.connect(analyser);
                const data = new Uint8Array(analyser.frequencyBinCount);
                const tick = () => {
                    analyser.getByteFrequencyData(data);
                    let sum = 0;
                    for (let i = 0; i < data.length; i++) sum += data[i];
                    const avg = sum / data.length / 255;
                    setAudioLevel(Math.max(0.15, Math.min(1, avg * 2.4)));
                    rafRef.current = requestAnimationFrame(tick);
                };
                rafRef.current = requestAnimationFrame(tick);
            } catch {
                // ignore analyser failure
            }

            recorder.ondataavailable = (ev) => {
                if (ev.data && ev.data.size > 0) {
                    chunksRef.current.push(ev.data);
                }
            };

            recorder.onstop = async () => {
                const shouldDiscard = discardRef.current;
                const dur = Math.max(1, elapsedRef.current);
                const baseMime = (mimeType || "audio/webm").split(";")[0];
                const blob = new Blob(chunksRef.current, { type: baseMime });
                chunksRef.current = [];
                cleanupMediaResources();
                setActiveMode(null);

                if (shouldDiscard || blob.size === 0) return;

                const stamp = new Date().toISOString().replace(/[:.]/g, "-");
                const fileName = `REC_${stamp}.${ext}`;
                const file = new File([blob], fileName, { type: blob.type || baseMime });
                const label = `${isEn ? "Voice" : "录音"} ${formatDuration(dur)}`;

                if (!uploadAudio) {
                    const localUrl = URL.createObjectURL(blob);
                    insertAtCursor(`\n![${label}](${localUrl})\n`);
                    return;
                }

                setUploading(true);
                try {
                    const url = await uploadAudio(file);
                    if (url) {
                        insertAtCursor(`\n![${label}](${url})\n`);
                    }
                } catch (err) {
                    onUploadError?.(err);
                } finally {
                    setUploading(false);
                }
            };

            recorderRef.current = recorder;
            recorder.start(250);
            setActiveMode("record");
            timerRef.current = setInterval(() => {
                elapsedRef.current += 1;
                setElapsedSec(elapsedRef.current);
            }, 1000);
        } catch (err) {
            cleanupMediaResources();
            onUploadError?.(err);
        }
    }, [cleanupMediaResources, insertAtCursor, isEn, onUploadError, uploadAudio]);

    return (
        <div ref={hostRef} className="relative inline-flex items-center">
            {activeMode === null ? (
                <button
                    type="button"
                    disabled={!view || uploading}
                    data-voice-trigger
                    onClick={() => setMenuOpen((prev) => !prev)}
                    title={isEn ? "Voice input (Dictate / Record)" : "麦克风输入（语音转文字 / 录音存档）"}
                    className={cn(buttonClassName, menuOpen && "bg-brand/15 text-brand")}
                >
                    {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
                    ) : (
                        <Mic className="h-3.5 w-3.5" />
                    )}
                </button>
            ) : activeMode === "dictate" ? (
                <div
                    data-voice-status="dictate"
                    className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-muted/80 px-2 py-0.5 text-[11px] font-medium text-brand-ink dark:bg-brand/15 dark:text-brand"
                >
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                    <span className="max-w-[140px] truncate">
                        {interimText || (isEn ? "Listening..." : "正在聆听...")}
                    </span>
                    <button
                        type="button"
                        onClick={() => stopAll(false)}
                        title={isEn ? "Stop dictation" : "停止听写"}
                        className="rounded-full p-0.5 hover:bg-background/70"
                    >
                        <Square className="h-2.5 w-2.5 fill-current" />
                    </button>
                </div>
            ) : (
                <div
                    data-voice-status="record"
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300"
                >
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
                    <span className="tabular-nums">{formatDuration(elapsedSec)}</span>
                    <span className="inline-flex items-end gap-0.5 h-3">
                        {[0.6, 1, 0.75].map((k, idx) => (
                            <span
                                key={idx}
                                className="w-0.5 rounded-full bg-rose-500 transition-[height] duration-75"
                                style={{ height: `${Math.max(3, Math.round(audioLevel * k * 12))}px` }}
                            />
                        ))}
                    </span>
                    <button
                        type="button"
                        onClick={() => stopAll(true)}
                        title={isEn ? "Discard" : "放弃录音"}
                        className="rounded-full p-0.5 text-muted-foreground hover:bg-background/70 hover:text-foreground"
                    >
                        <X className="h-3 w-3" />
                    </button>
                    <button
                        type="button"
                        onClick={() => stopAll(false)}
                        title={isEn ? "Save voice note" : "完成并插入录音"}
                        className="rounded-full bg-rose-500 p-0.5 text-white hover:bg-rose-600"
                    >
                        <Check className="h-3 w-3" />
                    </button>
                </div>
            )}

            {menuOpen && activeMode === null && (
                <div
                    role="menu"
                    className="absolute right-0 top-full z-50 mt-1 w-48 rounded-xl border border-border bg-popover p-1 shadow-lg text-xs"
                >
                    <button
                        type="button"
                        role="menuitem"
                        data-voice-mode="dictate"
                        disabled={!hasSpeechApi}
                        onClick={startDictation}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent disabled:opacity-45"
                    >
                        <Mic className="h-3.5 w-3.5 text-brand" />
                        <div className="min-w-0 flex-1">
                            <div className="font-medium text-foreground">{isEn ? "Voice to Text" : "语音转文字"}</div>
                            <div className="text-[10px] text-muted-foreground">
                                {hasSpeechApi
                                    ? isEn
                                        ? "Real-time dictation"
                                        : "边说边实时输入光标处"
                                    : isEn
                                      ? "Unsupported in this browser"
                                      : "当前浏览器不支持"}
                            </div>
                        </div>
                    </button>

                    <button
                        type="button"
                        role="menuitem"
                        data-voice-mode="record"
                        onClick={() => void startRecording()}
                        className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-accent"
                    >
                        <Radio className="h-3.5 w-3.5 text-rose-500" />
                        <div className="min-w-0 flex-1">
                            <div className="font-medium text-foreground">{isEn ? "Record Audio" : "录制语音条"}</div>
                            <div className="text-[10px] text-muted-foreground">
                                {isEn ? "Syncs with mobile audio" : "保存为跨端可播音频卡片"}
                            </div>
                        </div>
                    </button>

                    {!hasSpeechApi && (
                        <div className="mt-1 flex items-center gap-1 border-t border-border/60 px-2 pt-1 text-[10px] text-muted-foreground">
                            <MicOff className="h-3 w-3 shrink-0" />
                            <span>{isEn ? "Chrome/Edge supports live dictation" : "Chrome/Edge 支持实时听写"}</span>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
