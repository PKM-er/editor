import { useState, useCallback, useRef, useEffect, type FC, JSX } from "react";
import { CheckCircle2, Circle, X, Search, FolderIcon, XCircle } from "lucide-react";
import { cn } from "@pkmer/extension-core";
import {
    Badge,
    Button,
    Input,
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@pkmer/extension-ui";
import type { GalleryImage, GalleryFolderMap } from "./types";

interface ImageGalleryPickerProps {
    images: GalleryImage[];
    selectedIds: string[];
    onToggleSelection: (id: string) => void;
    onSelectAll: () => void;
    onClearSelection: () => void;
    onSearch: (search: string) => void;
    onFilter: (filter: { folderId?: string; source?: string }) => void;
    folders: GalleryFolderMap | null;
    hasMore: boolean;
    isFetching: boolean;
    onFetchMore: () => void;
    defaultFolderId?: string; // 默认选中的文件夹ID
    defaultSource?: string; // 默认选中的来源
}

const SOURCE_OPTIONS = [
    { value: "all", label: "全部来源" },
    { value: "thino", label: "来自 Thino" },
    { value: "article", label: "来自 Article" },
    { value: "canvas", label: "来自 Canvas" },
    { value: "upload", label: "手动上传" },
];

// 递归渲染文件夹树
const renderFolderTree = (
    folders: GalleryFolderMap,
    folderId: string,
    level: number,
    defaultFolderId?: string,
): JSX.Element[] => {
    const folder = folders[folderId];
    if (!folder) return [];

    const items: JSX.Element[] = [];
    const indent = "　".repeat(level); // 使用全角空格缩进

    // 添加当前文件夹
    if (folderId !== "root") {
        items.push(
            <SelectItem key={folder.id} value={folder.id}>
                {indent}
                {folder.name}
                {defaultFolderId === folder.id && " 📍"}
            </SelectItem>,
        );
    }

    // 递归添加子文件夹
    if (folder.items && folder.items.length > 0) {
        folder.items.forEach((childId: string) => {
            const childItems = renderFolderTree(folders, childId, level + 1, defaultFolderId);
            items.push(...childItems);
        });
    }

    return items;
};

export const ImageGalleryPicker: FC<ImageGalleryPickerProps> = ({
    images,
    selectedIds,
    onToggleSelection,
    onSelectAll,
    onClearSelection,
    onSearch,
    onFilter,
    folders,
    hasMore,
    isFetching,
    onFetchMore,
    defaultFolderId,
    defaultSource,
}) => {
    const [searchValue, setSearchValue] = useState("");
    // 如果有默认文件夹，自动应用筛选
    const [selectedCollection, setSelectedCollection] = useState<string>(defaultFolderId || "all");
    // 如果有默认来源，自动应用筛选
    const [selectedSource, setSelectedSource] = useState<string>(defaultSource || "all");
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const observerTarget = useRef<HTMLDivElement>(null);

    // 弹窗打开挂载时主动激活一次图库数据加载（配合宿主 useEditorGallery 懒加载策略）
    useEffect(() => {
        onFilter({
            folderId: defaultFolderId && defaultFolderId !== "all" ? defaultFolderId : undefined,
            source: defaultSource || "all",
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 当默认值改变时更新选中状态
    useEffect(() => {
        if (defaultFolderId) {
            setSelectedCollection(defaultFolderId);
        }
    }, [defaultFolderId]);

    useEffect(() => {
        if (defaultSource) {
            setSelectedSource(defaultSource);
        }
    }, [defaultSource]);

    // 处理搜索
    const handleSearchChange = useCallback(
        (value: string) => {
            setSearchValue(value);
            onSearch(value);
        },
        [onSearch],
    );

    // 处理筛选
    const handleFilterChange = useCallback(
        (collection: string, source: string) => {
            const filter: { folderId?: string; source?: string } = {};
            if (collection !== "all") {
                filter.folderId = collection;
            }
            if (source !== "all") {
                filter.source = source;
            }
            onFilter(filter);
        },
        [onFilter],
    );

    // 当筛选条件改变时触发
    useEffect(() => {
        handleFilterChange(selectedCollection, selectedSource);
    }, [selectedCollection, selectedSource, handleFilterChange]);

    // 清除所有筛选条件
    const handleClearFilters = useCallback(() => {
        setSelectedCollection("all");
        setSelectedSource("all");
        setSearchValue("");
        onSearch("");
    }, [onSearch]);

    // 无限滚动
    useEffect(() => {
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore && !isFetching) {
                    onFetchMore();
                }
            },
            { threshold: 0.1 },
        );

        if (observerTarget.current) {
            observer.observe(observerTarget.current);
        }

        return () => observer.disconnect();
    }, [hasMore, isFetching, onFetchMore]);

    // 全选/取消全选
    const allSelected = images.length > 0 && images.every((img) => selectedIds.includes(img.id));

    return (
        <div className="flex flex-col gap-4 h-full">
            {/* 搜索和筛选栏 */}
            <div className="flex gap-3">
                {/* 搜索框 */}
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                        placeholder="搜索图片标题、关键词..."
                        value={searchValue}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        className="pl-9"
                    />
                </div>

                {/* 筛选器 */}
                <div className="flex gap-2 items-center">
                    {/* 文件夹筛选 */}
                    <Select value={selectedCollection} onValueChange={setSelectedCollection}>
                        <SelectTrigger className="w-[180px]">
                            <FolderIcon className="h-4 w-4 mr-2" />
                            <SelectValue placeholder="选择文件夹" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">全部文件夹</SelectItem>
                            {folders && renderFolderTree(folders, "root", 0, defaultFolderId)}
                        </SelectContent>
                    </Select>

                    {/* 来源筛选 */}
                    <Select value={selectedSource} onValueChange={setSelectedSource}>
                        <SelectTrigger className="w-[180px]">
                            <SelectValue placeholder="选择来源" />
                        </SelectTrigger>
                        <SelectContent>
                            {SOURCE_OPTIONS.map((option) => (
                                <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    {/* 清除筛选按钮 */}
                    {(selectedCollection !== "all" || selectedSource !== "all" || searchValue) && (
                        <Button variant="ghost" size="sm" onClick={handleClearFilters} className="h-9">
                            <XCircle className="h-4 w-4 mr-1" />
                            清除筛选
                        </Button>
                    )}
                </div>
            </div>

            {/* 操作栏 */}
            <div className="flex items-center justify-between">
                <div className="text-sm text-muted-foreground">
                    已选择 {selectedIds.length} 张图片
                    {images.length > 0 && ` / 当前显示 ${images.length} 张`}
                </div>
                <div className="flex gap-2">
                    {selectedIds.length > 0 && (
                        <Button variant="outline" size="sm" onClick={onClearSelection}>
                            清空选择
                        </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={onSelectAll}>
                        {allSelected ? "取消全选" : "全选当前"}
                    </Button>
                </div>
            </div>

            {/* 已选项预览 */}
            {selectedIds.length > 0 && (
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto p-2 bg-muted/30 rounded-lg">
                    {selectedIds.map((id) => {
                        const image = images.find((img) => img.id === id);
                        if (!image) return null;
                        return (
                            <Badge
                                key={id}
                                variant="secondary"
                                className="text-xs cursor-pointer hover:bg-destructive/10"
                                onClick={() => onToggleSelection(id)}
                            >
                                {image.title.length > 15 ? image.title.substring(0, 15) + "..." : image.title}
                                <X className="ml-1 h-3 w-3" />
                            </Badge>
                        );
                    })}
                </div>
            )}

            {/* 图片网格 */}
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
                {isFetching && images.length === 0 ? (
                    <div className="flex items-center justify-center h-32">
                        <p className="text-muted-foreground">加载中...</p>
                    </div>
                ) : images.length === 0 ? (
                    <div className="flex items-center justify-center h-32">
                        <p className="text-muted-foreground">没有找到图片</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                        {images.map((image) => {
                            const isSelected = selectedIds.includes(image.id);
                            // 针对 pkmer CDN 的优化处理
                            let thumbnailUrl = image.url;
                            if (thumbnailUrl.includes("cdn.thino.pkmer.cn") && !thumbnailUrl.includes("!")) {
                                thumbnailUrl = `${thumbnailUrl}!600`;
                            }

                            return (
                                <div
                                    key={image.id}
                                    onClick={() => onToggleSelection(image.id)}
                                    className={cn(
                                        "relative group cursor-pointer rounded-lg border-2 overflow-hidden transition-all",
                                        isSelected
                                            ? "border-primary shadow-md"
                                            : "border-transparent hover:border-accent",
                                    )}
                                    style={{ aspectRatio: "1" }}
                                >
                                    {/* 图片 */}
                                    <img
                                        src={thumbnailUrl}
                                        alt={image.title}
                                        className="w-full h-full object-cover"
                                        // 绕过防盗链：不发送 Referer 头
                                        referrerPolicy="no-referrer"
                                        loading="lazy"
                                    />

                                    {/* 选中标记 */}
                                    <div className="absolute top-2 right-2">
                                        {isSelected ? (
                                            <CheckCircle2 className="h-6 w-6 text-primary bg-background rounded-full" />
                                        ) : (
                                            <Circle className="h-6 w-6 text-muted-foreground bg-background/80 rounded-full opacity-0 group-hover:opacity-100 transition-opacity" />
                                        )}
                                    </div>

                                    {/* 图片信息 */}
                                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <p className="text-white text-xs truncate">{image.title}</p>
                                        <p className="text-white/70 text-xs">
                                            {image.width} × {image.height}
                                        </p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* 无限滚动触发器 */}
                {hasMore && (
                    <div ref={observerTarget} className="flex justify-center py-4">
                        <p className="text-sm text-muted-foreground">{isFetching ? "加载更多..." : "滚动加载更多"}</p>
                    </div>
                )}
            </div>
        </div>
    );
};
