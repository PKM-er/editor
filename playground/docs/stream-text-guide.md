# 流式文本功能使用指南

## 概述

流式文本功能为 ProseMirror 编辑器添加了实时文本流展示能力，可以实现：

- 逐字符打字效果
- 逐词展示效果
- 实时文本追加
- 流式文本替换
- AI 聊天式的文本生成效果

## 安装和配置

### 1. 导入样式

```typescript
import "./extensions/stream-text/stream-text.css";
```

### 2. 在扩展中启用

流式文本扩展已经集成到主扩展配置中，会自动启用。

### 3. 编辑器 Props 配置

可以通过编辑器的 `ExtensionOptions` 配置流式文本选项：

```typescript
const editorOptions = {
    streamText: {
        onStreamStart: () => console.log("流式文本开始"),
        onStreamEnd: () => console.log("流式文本结束"),
        onStreamChunk: (chunk) => console.log("收到文本块:", chunk),
    },
};
```

## API 参考

### PkmerEditorRef 新增方法

#### `startStreamText(position?: number): string`

开始流式文本会话

- `position`: 可选，插入位置，默认为当前光标位置
- 返回: 流式文本会话 ID

#### `appendStreamText(text: string, streamId?: string): void`

立即追加文本到流式会话

- `text`: 要追加的文本
- `streamId`: 可选，流式会话 ID

#### `typeStreamText(text: string, streamId?: string): Promise<void>`

逐字符展示文本（打字效果）

- `text`: 要输入的文本
- `streamId`: 可选，流式会话 ID

#### `streamWords(text: string, streamId?: string): Promise<void>`

逐词展示文本

- `text`: 要展示的文本
- `streamId`: 可选，流式会话 ID

#### `endStreamText(): void`

结束当前流式文本会话

#### `replaceStreamText(newText: string): void`

替换当前流式文本内容

- `newText`: 新的文本内容

#### `getStreamState(): StreamState`

获取当前流式文本状态

```typescript
interface StreamState {
    isStreaming: boolean;
    streamId: string | null;
    startPosition: number | null;
    accumulatedText: string;
}
```

## 使用示例

### 基本使用

```typescript
import React, { useRef } from 'react';
import PkmerEditor from './editor';
import { PkmerEditorRef } from './types';

const MyComponent = () => {
  const editorRef = useRef<PkmerEditorRef>(null);

  const startStreaming = async () => {
    if (!editorRef.current) return;

    // 开始流式文本
    const streamId = editorRef.current.startStreamText();

    // 逐字符输入文本
    await editorRef.current.typeStreamText("Hello, this is streaming text!", streamId);

    // 结束流式文本
    editorRef.current.endStreamText();
  };

  return (
    <div>
      <PkmerEditor ref={editorRef} defaultValue="" readonly={false} />
      <button onClick={startStreaming}>开始流式文本演示</button>
    </div>
  );
};
```

### AI 聊天效果

```typescript
const simulateAIResponse = async (prompt: string) => {
    if (!editorRef.current) return;

    // 在编辑器末尾添加提示
    editorRef.current.insertMarkdown(`\\n\\n**用户:** ${prompt}\\n\\n**AI:** `);

    // 开始流式响应
    const streamId = editorRef.current.startStreamText();

    // 模拟 AI 逐词响应
    const response = "这是一个模拟的 AI 响应，展示流式文本效果。";
    await editorRef.current.streamWords(response, streamId);

    // 结束流式文本
    editorRef.current.endStreamText();
};
```

### 实时数据展示

```typescript
const displayRealtimeData = async (dataSource: string[]) => {
    if (!editorRef.current) return;

    const streamId = editorRef.current.startStreamText();

    for (const data of dataSource) {
        // 追加新数据
        editorRef.current.appendStreamText(`${data}\\n`, streamId);

        // 等待一段时间模拟实时更新
        await new Promise((resolve) => setTimeout(resolve, 500));
    }

    editorRef.current.endStreamText();
};
```

## 自定义配置

### 调整打字速度

创建自定义流式文本管理器：

```typescript
import { createStreamTextManager } from "./extensions/stream-text/manager";

// 在编辑器初始化后
const customStreamManager = createStreamTextManager(editor, {
    delay: 100, // 每个字符间隔 100ms
    autoFocus: true,
    onStart: () => console.log("开始"),
    onEnd: () => console.log("结束"),
    onChunk: (chunk, total) => console.log(`块: ${chunk}, 总计: ${total}`),
});
```

### 自定义样式

修改 `stream-text.css` 文件来自定义流式文本的外观：

```css
/* 自定义光标颜色 */
.stream-text-cursor {
    background-color: #ff6b6b;
    animation-duration: 0.8s;
}

/* 自定义高亮效果 */
.stream-text-highlight {
    background-color: rgba(255, 107, 107, 0.2);
    box-shadow: 0 0 5px rgba(255, 107, 107, 0.3);
}
```

## 注意事项

1. **会话管理**: 确保在适当的时候调用 `endStreamText()` 来清理流式会话
2. **性能考虑**: 对于大量文本，建议使用 `streamWords()` 而不是 `typeStreamText()`
3. **并发控制**: 同时只能有一个活跃的流式会话
4. **错误处理**: 在流式文本过程中处理可能的中断或错误

## 故障排除

### 流式文本不工作

- 检查是否正确导入了 CSS 样式
- 确认编辑器已经正确初始化
- 验证是否调用了 `startStreamText()`

### 打字效果太快/太慢

- 调整 `StreamTextManagerOptions` 中的 `delay` 参数
- 使用自定义的流式文本管理器

### 光标不显示

- 检查 CSS 样式是否正确加载
- 确认流式文本会话是否已开始

## 示例代码

完整的演示代码请参考 `StreamTextDemo.tsx` 文件，其中包含了所有功能的使用示例。
