import "./styles.css";
import React, { useEffect, useState } from "react";
import { Decoration, EditorView } from "@codemirror/view";
import { Image as ImageIcon, Upload } from "lucide-react";
import {
    blockMatchers,
    defineFeature,
    getEditorTranslations,
    isEnglishLocale,
    lineScanHandlers,
    selectionOnLines,
    selectionOverlapsRange,
    showToast,
    toolbarItems,
    ToastType,
    type BlockMatcher,
    type EditorFeature,
    type LineScanContext,
    type ToolbarItemContext,
} from "@pkmer/extension-core";
import {
    Button,
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    Input,
    Label,
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from "@pkmer/extension-ui";
import { uploadAndInsertImageFile, type UploadAndPasteCallbacks } from "@pkmer/extension-paste";
import { ImageLiveWidget, parseMarkdownImageSyntax } from "./image-widget";
import { ImageGalleryPicker } from "./image-gallery-picker";
import type { GalleryFolderMap, GalleryImage } from "./types";

export {
    ImageLiveWidget,
    isAudioMarkdownMedia,
    isVideoMarkdownMedia,
    parseMarkdownImageSyntax,
    serializeMarkdownImage,
} from "./image-widget";
export type { ParsedMarkdownImage } from "./image-widget";
export { ImageGalleryPicker } from "./image-gallery-picker";
export type { GalleryFolderItem, GalleryFolderMap, GalleryImage } from "./types";

const INLINE_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g;

export interface ImageOptions {
    /** 本地图片上传；配置后图片对话框里的「上传」可用（粘贴 / 拖入上传见 `paste()`） */
    upload?: UploadAndPasteCallbacks;
    galleryImages?: readonly GalleryImage[];
    onFetchMoreGalleryImages?: () => void;
    hasMoreGalleryImages?: boolean;
    isFetchingGalleryImages?: boolean;
    onSearchGalleryImages?: (search: string) => void;
    onFilterGalleryImages?: (filter: { folderId?: string; source?: string }) => void;
    galleryFolders?: GalleryFolderMap | null;
    defaultGalleryFolderId?: string;
    defaultGallerySource?: string;
}

/** 独立成行的图片：只读态始终渲染；编辑态光标未进入该行源码时渲染为图片块 */
const matchImageBlock: BlockMatcher = ({ state, lineNo, line, trimmed, readOnly }) => {
    if (!(
        trimmed.startsWith("![") &&
        trimmed.endsWith(")") &&
        (readOnly || !selectionOnLines(state, lineNo, lineNo))
    )) {
        return null;
    }
    const parsed = parseMarkdownImageSyntax(trimmed);
    if (!parsed) return null;
    return {
        endLine: lineNo,
        decoration: Decoration.replace({
            widget: new ImageLiveWidget(parsed, trimmed, line.from, line.to, true, readOnly),
            block: true,
        }),
    };
};

/** 行内图片（非整行独立图片的情况）；光标选中该图片时露出源码 */
function renderInlineImage({ state, line, text, trimmed, readOnly, entries }: LineScanContext): void {
    if (!(text.includes("![") && !(trimmed.startsWith("![") && trimmed.endsWith(")")))) return;
    for (const m of text.matchAll(INLINE_IMAGE_RE)) {
        const mFrom = line.from + (m.index ?? 0);
        const mTo = mFrom + m[0].length;
        if (!readOnly && selectionOverlapsRange(state, mFrom, mTo)) continue;
        const parsed = parseMarkdownImageSyntax(m[0]);
        if (parsed) {
            entries.push({
                from: mFrom,
                to: mTo,
                deco: Decoration.replace({
                    widget: new ImageLiveWidget(parsed, m[0], mFrom, mTo, false, readOnly),
                }),
            });
        }
    }
}

/** 在选区末尾插入图片 Markdown */
export function insertImageMarkdown(view: EditorView, src: string, alt = ""): void {
    const { to } = view.state.selection.main;
    const md = `![${alt}](${src})`;
    view.dispatch({
        changes: { from: to, insert: md },
        selection: { anchor: to + md.length },
        scrollIntoView: true,
    });
    view.focus();
}

/** 上传失败时默认用编辑器轻提示报告 */
export function reportUploadError(view: EditorView, error: unknown): void {
    const message = error instanceof Error ? error.message : "Image upload failed";
    showToast(view, message, ToastType.Error);
}

/** 插入图片对话框：本地上传（需配置 `upload.uploadImage`）、粘贴图片链接、从图库选择 */
const ImageDialog: React.FC<{
    open: boolean;
    onOpenChange: (open: boolean) => void;
    view: EditorView;
    options: ImageOptions;
}> = ({ open, onOpenChange, view, options }) => {
    const isEn = isEnglishLocale();
    const translations = getEditorTranslations();
    const [tab, setTab] = useState("upload");
    const [webImageUrl, setWebImageUrl] = useState("");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState("");
    const [selectedGalleryIds, setSelectedGalleryIds] = useState<string[]>([]);
    const galleryImages = options.galleryImages ?? [];

    useEffect(() => {
        return () => {
            if (previewUrl) URL.revokeObjectURL(previewUrl);
        };
    }, [previewUrl]);

    const reset = () => {
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setWebImageUrl("");
        setSelectedFile(null);
        setPreviewUrl("");
        setSelectedGalleryIds([]);
        setTab("upload");
    };

    const close = () => {
        onOpenChange(false);
        reset();
    };

    const handleConfirm = async () => {
        if (tab === "upload") {
            if (selectedFile) {
                const file = selectedFile;
                close();
                await uploadAndInsertImageFile(view, file, {
                    uploadImage: options.upload?.uploadImage,
                    onFileUploadStart: options.upload?.onFileUploadStart,
                    onFileUploadStop: options.upload?.onFileUploadStop,
                    onUploadError:
                        options.upload?.onUploadError ?? ((error: unknown) => reportUploadError(view, error)),
                });
                return;
            }
            if (webImageUrl.trim()) {
                insertImageMarkdown(view, webImageUrl.trim());
                close();
            }
            return;
        }

        for (const id of selectedGalleryIds) {
            const found = galleryImages.find((img) => img.id === id);
            if (found?.url) insertImageMarkdown(view, found.url, found.title || "");
        }
        if (selectedGalleryIds.length > 0) close();
    };

    const allSelected =
        galleryImages.length > 0 && galleryImages.every((image) => selectedGalleryIds.includes(image.id));

    return (
        <Dialog
            open={open}
            onOpenChange={(next) => {
                if (!next) reset();
                onOpenChange(next);
            }}
        >
            <DialogContent className="pkmer-editor-root max-w-4xl h-[85vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>{isEn ? "Insert Image" : "插入图片"}</DialogTitle>
                    <DialogDescription>
                        {isEn
                            ? "Upload a local image, paste a URL, or choose from your gallery"
                            : "从本地上传图片、粘贴图片链接或从图库选择已有图片"}
                    </DialogDescription>
                </DialogHeader>

                <Tabs value={tab} onValueChange={setTab} className="flex-1 flex flex-col min-h-0">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="upload">
                            <Upload className="h-4 w-4 mr-2" />
                            {isEn ? "Upload" : "上传图片"}
                        </TabsTrigger>
                        <TabsTrigger value="gallery">
                            <ImageIcon className="h-4 w-4 mr-2" />
                            {isEn ? "Gallery" : "从图库选择"}
                        </TabsTrigger>
                    </TabsList>

                    <TabsContent value="upload" className="flex-1 flex flex-col gap-4 mt-4">
                        {!previewUrl && (
                            <div className="space-y-2">
                                <Label>{translations.ui["embed-link"]}</Label>
                                <Input
                                    type="url"
                                    placeholder={translations.ui["paste-image-link"]}
                                    value={webImageUrl}
                                    onChange={(e) => setWebImageUrl(e.target.value)}
                                />
                            </div>
                        )}

                        {!webImageUrl && (
                            <div className="space-y-2">
                                <Label>{translations.ui.upload}</Label>
                                <Input
                                    type="file"
                                    accept="image/*"
                                    disabled={!options.upload?.uploadImage}
                                    title={
                                        !options.upload?.uploadImage
                                            ? isEn
                                                ? "Configure image({ upload: { uploadImage } }) to enable uploading"
                                                : "配置 image({ upload: { uploadImage } }) 后可上传"
                                            : undefined
                                    }
                                    onClick={(e) => {
                                        e.currentTarget.value = "";
                                    }}
                                    onChange={(e) => {
                                        const file = e.target.files?.[0];
                                        if (file) {
                                            if (previewUrl) URL.revokeObjectURL(previewUrl);
                                            setSelectedFile(file);
                                            setPreviewUrl(URL.createObjectURL(file));
                                        }
                                    }}
                                />
                            </div>
                        )}

                        {(previewUrl || webImageUrl) && (
                            <div className="flex flex-1 items-center justify-center rounded-lg border p-4">
                                <img
                                    src={previewUrl || webImageUrl}
                                    alt="Preview"
                                    className="max-h-[360px] max-w-full object-contain"
                                />
                            </div>
                        )}
                    </TabsContent>

                    <TabsContent value="gallery" className="flex-1 min-h-0 mt-4">
                        <ImageGalleryPicker
                            images={[...galleryImages]}
                            selectedIds={selectedGalleryIds}
                            onToggleSelection={(id) =>
                                setSelectedGalleryIds((prev) =>
                                    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                                )
                            }
                            onSelectAll={() =>
                                setSelectedGalleryIds(allSelected ? [] : galleryImages.map((image) => image.id))
                            }
                            onClearSelection={() => setSelectedGalleryIds([])}
                            onSearch={options.onSearchGalleryImages ?? (() => {})}
                            onFilter={options.onFilterGalleryImages ?? (() => {})}
                            folders={options.galleryFolders ?? null}
                            hasMore={options.hasMoreGalleryImages ?? false}
                            isFetching={options.isFetchingGalleryImages ?? false}
                            onFetchMore={options.onFetchMoreGalleryImages ?? (() => {})}
                            defaultFolderId={options.defaultGalleryFolderId}
                            defaultSource={options.defaultGallerySource}
                        />
                    </TabsContent>
                </Tabs>

                <DialogFooter>
                    <Button variant="outline" onClick={close}>
                        {isEn ? "Cancel" : "取消"}
                    </Button>
                    <Button
                        onClick={() => void handleConfirm()}
                        disabled={
                            tab === "upload" ? !selectedFile && !webImageUrl.trim() : selectedGalleryIds.length === 0
                        }
                    >
                        {tab === "upload"
                            ? translations.ui["insert-image"]
                            : isEn
                              ? `Insert ${selectedGalleryIds.length} image${selectedGalleryIds.length > 1 ? "s" : ""}`
                              : `插入 ${selectedGalleryIds.length} 张图片`}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

/** 工具栏的「插入图片」按钮与它打开的对话框 */
const ImageToolbarItem: React.FC<ToolbarItemContext & { options: ImageOptions }> = ({
    view,
    buttonClassName,
    options,
}) => {
    const translations = getEditorTranslations();
    const [dialogOpen, setDialogOpen] = useState(false);

    return (
        <>
            <button
                type="button"
                onClick={() => setDialogOpen(true)}
                title={translations.ui["insert-image"]}
                className={buttonClassName()}
            >
                <ImageIcon className="h-3.5 w-3.5" />
            </button>
            <ImageDialog open={dialogOpen} onOpenChange={setDialogOpen} view={view} options={options} />
        </>
    );
};

/**
 * 图片（含音频 / 视频）：Markdown 媒体语法所见即所得，点击用宿主的 `previewImage` 放大预览；
 * 工具栏提供上传 / 链接 / 图库三种插入方式。上传失败默认用编辑器轻提示报告，
 * 宿主可通过 `upload.onUploadError` 接管。
 */
export function image(options: ImageOptions = {}): EditorFeature {
    return defineFeature("image", {
        extension: [
            blockMatchers.of([matchImageBlock]),
            lineScanHandlers.of([renderInlineImage]),
            toolbarItems.of([
                {
                    id: "image",
                    order: 42,
                    group: 3,
                    render: (ctx) => <ImageToolbarItem {...ctx} options={options} />,
                },
            ]),
        ],
    });
}
