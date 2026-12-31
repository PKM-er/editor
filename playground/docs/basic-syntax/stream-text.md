# 流式文本功能文档

## 概述

流式文本功能允许在 ProseMirror 编辑器中实现文本的逐步显示，常用于 AI 对话、打字机效果等场景。

## 功能特性

- ✅ 流式文本插入
- ✅ 打字机效果（逐字符显示）
- ✅ 单词流式效果（按单词显示）
- ✅ 流式文本替换
- ✅ 流式状态管理
- ✅ 光标动画效果
- ✅ 多会话支持

## API 参考

### PkmerEditorRef 新增方法

#### `startStreamText(position?: number): string`

开始一个新的流式文本会话。

**参数：**

- `position` (可选): 插入位置，默认为当前光标位置

**返回值：**

- `string`: 流式会话ID

**示例：**

```typescript
const streamId = editorRef.current.startStreamText();
```

#### `appendStreamText(text: string, streamId?: string): void`

向流式会话追加文本。

**参数：**

- `text`: 要追加的文本
- `streamId` (可选): 流式会话ID，用于验证会话有效性

**示例：**

```typescript
editorRef.current.appendStreamText("Hello, world!");
```

#### `typeStreamText(text: string, streamId?: string): Promise<void>`

以打字机效果显示文本（逐字符）。

**参数：**

- `text`: 要显示的文本
- `streamId` (可选): 流式会话ID

**示例：**

```typescript
await editorRef.current.typeStreamText("这段文字会逐字符出现");
```

#### `streamWords(text: string, streamId?: string): Promise<void>`

以单词流的形式显示文本。

**参数：**

- `text`: 要显示的文本
- `streamId` (可选): 流式会话ID

**示例：**

```typescript
await editorRef.current.streamWords("这些 单词 会 逐个 出现");
```

#### `endStreamText(): void`

结束当前的流式文本会话。

**示例：**

```typescript
editorRef.current.endStreamText();
```

#### `replaceStreamText(newText: string): void`

替换当前流式会话的所有内容。

**参数：**

- `newText`: 新的文本内容

**示例：**

```typescript
editorRef.current.replaceStreamText("替换后的内容");
```

#### `getStreamState(): StreamState`

获取当前流式文本的状态。

**返回值：**

```typescript
interface StreamState {
    isStreaming: boolean;
    streamId: string | null;
    startPosition: number | null;
    accumulatedText: string;
}
```

**示例：**

```typescript
const state = editorRef.current.getStreamState();
console.log(state.isStreaming); // 是否正在流式输入
```

## 扩展配置

### 流式文本选项

在扩展配置中可以设置流式文本的选项：

```typescript
const extension = defineExtension({
    // 其他配置...
    streamText: {
        onStreamStart: () => {
            console.log("流式文本开始");
        },
        onStreamEnd: () => {
            console.log("流式文本结束");
        },
        onStreamChunk: (chunk: string) => {
            console.log("接收到文本块:", chunk);
        },
    },
});
```

### StreamTextManager 选项

```typescript
const manager = createStreamTextManager(editor, {
    delay: 50, // 字符间延迟（毫秒）
    autoFocus: true, // 是否自动聚焦
    onStart: () => {}, // 开始回调
    onEnd: () => {}, // 结束回调
    onChunk: (chunk, totalText) => {}, // 文本块回调
});
```

## 使用场景

### 1. AI 对话流式回复

```typescript
const simulateAIResponse = async () => {
    const streamId = editorRef.current.startStreamText();

    // 模拟 AI 响应
    const response = "这是一个模拟的AI回复，会逐字符显示...";
    await editorRef.current.typeStreamText(response, streamId);

    editorRef.current.endStreamText();
};
```

### 2. 打字机效果展示

```typescript
const showTypewriterEffect = async () => {
    const texts = [
        "欢迎使用流式文本功能！",
        "这可以创造很酷的打字机效果。",
        "文字会逐个字符地出现。",
    ];

    for (const text of texts) {
        const streamId = editorRef.current.startStreamText();
        await editorRef.current.typeStreamText(text, streamId);
        editorRef.current.endStreamText();

        // 在段落之间添加换行
        editorRef.current.insertMarkdown("\n\n");
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
};
```

### 3. 实时数据流显示

```typescript
const streamRealtimeData = () => {
    const streamId = editorRef.current.startStreamText();

    // 模拟数据流
    const interval = setInterval(() => {
        const timestamp = new Date().toLocaleTimeString();
        editorRef.current.appendStreamText(`[${timestamp}] 新数据到达\n`);
    }, 1000);

    // 10秒后停止
    setTimeout(() => {
        clearInterval(interval);
        editorRef.current.endStreamText();
    }, 10000);
};
```

## 样式自定义

流式文本的样式可以通过 CSS 自定义：

```css
/* 流式文本光标 */
.stream-text-cursor {
    display: inline-block;
    width: 2px;
    height: 1em;
    background-color: #007acc;
    animation: stream-cursor-blink 1s infinite;
}

/* 自定义光标动画 */
@keyframes stream-cursor-blink {
    0%,
    50% {
        opacity: 1;
    }
    51%,
    100% {
        opacity: 0;
    }
}

/* 流式文本高亮 */
.stream-text-highlight {
    background-color: rgba(0, 122, 204, 0.1);
    border-radius: 2px;
    padding: 0 2px;
    transition: background-color 0.3s ease;
}
```

## 注意事项

1. **性能考虑**：对于大量文本，建议使用 `streamWords` 而不是 `typeStreamText` 以提高性能。

2. **会话管理**：确保在适当的时候调用 `endStreamText()` 来释放资源。

3. **错误处理**：在使用流式文本 API 之前，请确保编辑器已正确初始化。

4. **多会话**：同一时间只能有一个活跃的流式会话，新会话会自动结束之前的会话。

5. **内存管理**：在组件卸载时，流式文本管理器会自动清理资源。

## 故障排除

### 常见问题

**Q: 流式文本没有出现？**
A: 检查编辑器是否正确初始化，确保调用了 `startStreamText()`。

**Q: 光标动画不显示？**
A: 确保引入了流式文本的 CSS 文件。

**Q: 性能问题？**
A: 调整 `delay` 参数或使用 `streamWords` 代替 `typeStreamText`。

**Q: 多个流式会话冲突？**
A: 使用返回的 `streamId` 来管理多个会话，或确保在开始新会话前结束旧会话。
