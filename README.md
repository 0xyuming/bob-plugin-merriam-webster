# Merriam-Webster Dictionary (merriam-webster-dictionary) for Bob 0.1.0

个人英英查词插件。支持 Merriam-Webster's Collegiate® Dictionary 与 Merriam-Webster's Learner's Dictionary 双官方 API Key（默认仅启用 Collegiate®）。

## 安装与配置
- Bob 1.21.0+，macOS 13+（Markdown 排版）。
- 双击 `.bobplugin` 或从 Bob 插件设置导入。
- 翻译 → 服务 → 文本翻译 → + → Merriam-Webster Dictionary。
- **Dictionary source**：默认 `Collegiate only (Default)`，可按需切换为 `Learner's only` 或 `Both · Collegiate + Learner's`。
- **Collegiate API Key / Learner's API Key**：对应填写自己申请的 Merriam-Webster API Key，点击“验证”即可校验**当前已启用**词典的 Key 并保存；切换为 `Both` 时两个 Key 都会校验且均须可用。
- 插件声明支持 `auto`、`en`、`zh-Hans`、`zh-Hant`，方便中文用户在默认翻译策略下直接触发英英查词；若输入非英文内容或源语言非英语，插件会返回 `unsupportedLanguage` 让 Bob 自动折叠本服务视图。

## 显示设置与功能特性
- **双词典支持**：
  - Collegiate® 使用 MW 自有记音法。
  - Learner's 支持原生 IPA 音标（`ipa`）、`altprs` 备选发音（如英式 `Brit`）、`snote` 补充说明、`sphrasev`/`phrasev` 短语变体、`meta.app-shortdef` 回退释义。
  - 同时启用双词典（`Both`）时并行请求两家接口：Rich 模式按 `Collegiate®` 与 `Learner's` 分节展示；Native 模式以词典简称区分词性并优先采用 Learner's 的 IPA 音标。
- **Rich（默认）**：Markdown 标题、同形词角标区分、音标与音频链接、紧凑编排的义项与例句（保留例句关键词斜体）、词形与交叉引用；查词结果底部保持纯净，不附带额外页脚、大图或外链。
- **Native**：仅输出 Bob 原生词典 `toDict` 结构（保留美式/英式发音标识与音频 URL、纯词形列表、带编号例句），不附带底部 `content` 文本。
- **详情与例句**：Compact 每条目最多 5 个义项；Extended 最多 20 个。例句可关闭，每义项最多 2 条。
- **词典解析**：支持常见义项结构与层级继承（`sen` / `bs` / `pseq`）、`sgram` 语法标签、`uns` 用法说明、`ca` 别名、`cxs` 拼写变体交叉引用（如英式拼写）、`dros` 短语词条及 `uros` 派生词提示，并按查询词自动过滤无关复合词条；支持学术常见重音拉丁词（如 `naïve`、`vis-à-vis`）、缩写（如 `e.g.`、`et al.`、`Ph.D.`）、连字符规范化与常见上/下标符号还原。
- **图标说明**：`icon.png`（官方 240×240 LightBG 标志）仅用作 Bob 插件图标，不会插入到查词结果正文中。
- **网络请求说明**：每次有效查词会向当前已启用的每个官方接口各发送一次 GET 请求（默认仅 1 次至 Collegiate），验证也会向当前已启用的每个接口消耗一次请求。无自动重试、持久缓存或其他后台进程。音频另有相应官方媒体资源请求。无密钥写入源码，无日志输出。

## 代码结构与打包
插件按功能拆分为纯 ES5 CommonJS 模块（供 Bob JavaScriptCore 环境通过 `require` 加载）：

- `info.json`：插件元信息与配置项定义
- `icon.png`：Bob 插件图标
- `main.js`：Bob 入口文件（导出全局 `supportLanguages`、`translate`、`pluginValidate`）
- `config.js`：词典源定义与配置读取
- `text.js`：输入规范化、标记清洗与 Markdown 转义
- `parser.js`：Collegiate / Learner's JSON 解析与过滤
- `format.js`：Rich Markdown、Native `toDict` 与拼写建议排版
- `client.js`：API 请求、错误分类与双源并发调度

运行 `node test.js` 执行离线模拟测试（不需要 API key）。打包时从目录内执行：

```bash
zip -j merriam-webster-dictionary.bobplugin info.json icon.png main.js config.js text.js parser.js format.js client.js
```

## 限制
未在真实 Bob/macOS 或真实 API key 上联调；实际安装与原生词典效果需在 Bob 内实测。当前不完整呈现词源（`et`）等其余字典板块。

## 参考与许可
- Bob: https://bobtranslate.com/plugin/object/translateresult.html
- MW JSON: https://www.dictionaryapi.com/products/json
- MW terms: https://dictionaryapi.com/info/terms-of-service
- MW branding: https://dictionaryapi.com/info/branding-guidelines
- 个人非商业用途，遵守 API 许可；插件不是官方产品。不得共享自己的 API Key。
