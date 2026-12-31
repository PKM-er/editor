// 所有测试共用的 DOM 环境：jsdom 缺少 Web Animations API，Radix / CodeMirror 的交互依赖它。
import { mockAnimationsApi } from "jsdom-testing-mocks";

mockAnimationsApi();
