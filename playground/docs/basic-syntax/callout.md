## Callout

Callout titles preview inline Markdown such as **bold**, *italic*, `code`, and links. Click the title to edit its Markdown.

> [!note] The **reason** for why _this_ ~~is~~ `true`.
> body here

> [!tip]+ 一个在窄窗口里会自然换行的 **Callout 标题**，也包含不带空格的行内代码 `averylonginlinecodetokenforcheckingcallouttitlewrapping`。
> 缩窄窗口检查标题换行，再点击标题，确认编辑时也能折行，且不会挤到折叠按钮。

> remark-gfm and remark-math are required to use strike-through lines and math formulas

### Callout Body

Callout body can include any block element.

> [!note] title here
> The **reason** for why _this_ ~~is~~ `true` when $a=1$.
>
> - item 1
> - item 2
>
> ```js
> console.log("Hello, World!");
> ```
>
> $$
> \forall \epsilon > 0, \exists \delta > 0 \text{ s.t. } |x - a| < \delta \Rightarrow |f(x) - b| <div \epsilon
> $$
>
> > Done is better than perfect.

Callouts can also be nested recursively.

> [!note]
> Nested callout
>
> > [!info]
> > Further nested callout
> >
> > > [!warning]
> > > Even further nested callout

Foldable Callouts

You can make a callout foldable by adding a plus (+) or a minus (-) directly after the type identifier.

A plus sign expands the callout by default, and a minus sign collapses it instead.

> [!note]- title here
> body here
