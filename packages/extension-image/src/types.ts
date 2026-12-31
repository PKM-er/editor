/** 图库图片（只声明编辑器读取的字段） */
export interface GalleryImage {
    id: string;
    url: string;
    title: string;
    width: number;
    height: number;
    folderId?: string[];
    source?: string;
}

/** 图库文件夹 */
export interface GalleryFolderItem {
    id: string;
    name: string;
    items: string[];
}

/** 文件夹 id → 文件夹 */
export type GalleryFolderMap = Record<string, GalleryFolderItem>;
