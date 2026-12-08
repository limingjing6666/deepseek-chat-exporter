# Edge Add-ons 商店提交材料（v2.4.0 双语版）

## 扩展名称

DeepSeek Chat Exporter

---

## 中文商店详情（简体中文 / zh_CN）

DeepSeek Chat Exporter 帮助你一键将 chat.deepseek.com 上的完整对话记录导出为 Markdown，支持直接复制到剪贴板与打印导出 PDF。

功能特点：
• 三种快捷出口：下载 `.md` 文件、一键复制 Markdown 到剪贴板、无依赖矢量打印导出 PDF
• 灵活内容筛选：支持独立开关「包含思考过程（Thinking）」与「仅导出 AI 回答」
• 页面内悬浮入口：对话页右上角提供轻量「导出」胶囊按钮（可拖动位置、可随时关闭），无需频繁点击扩展栏
• 双通道采集：API 直取（完整保留全部历史）+ DOM 滚动（未登录时兜底）
• 纯本地处理零上传：所有数据仅在本地浏览器处理，无需额外登录，完全免费

使用方式：
1. 在 chat.deepseek.com 打开任意对话页面
2. 点击工具栏扩展图标或页面右上角「导出」悬浮按钮
3. 选择「导出 Markdown」「复制 Markdown」或「打印 / PDF」即可

---

## 英文商店详情（English (United States) / en）

DeepSeek Chat Exporter lets you export complete DeepSeek (chat.deepseek.com) conversations to clean Markdown, copy directly to clipboard, or print/save as PDF — 100% local, free, and zero login required.

Key Features:
• Three Export Actions: Download `.md` file, one-click Copy Markdown to clipboard, or clean Print / Save as PDF
• Flexible Filtering: Toggle "Include Thinking process" and "AI replies only" on demand
• In-Page Floating Button: Compact draggable "Export" pill button on chat.deepseek.com (can be hidden anytime)
• Dual-Channel Extraction: API direct fetch (captures full long chats) + DOM scroll fallback
• 100% Local & Private: Runs entirely in your browser; never uploads chat data to any third-party server

How to Use:
1. Open any conversation on chat.deepseek.com
2. Click the extension icon or the top-right floating "Export" button
3. Choose "Download Markdown", "Copy Markdown", or "Print / PDF"

---

## 隐私设置参考（Partner Center）

- **单一用途描述**：将用户当前打开的 DeepSeek（chat.deepseek.com）网页端对话记录在本地导出为 Markdown（.md）、复制到剪贴板或生成打印 PDF，完整保留用户提问、AI 回复、深度思考过程与附件链接。
- **activeTab 理由**：仅在用户点击扩展图标时读取当前激活标签页是否为 chat.deepseek.com 对话页，并通过消息通信触发当前对话的本地采集、剪贴板复制或打印导出。
- **主机权限理由（https://chat.deepseek.com/*）**：在 DeepSeek 对话页面注入内容脚本与可选悬浮入口，仅在用户触发导出时读取当前会话 ID 与本地认证信息请求官方历史接口（或在未登录时读取页面 DOM 节点），全部处理在本地浏览器完成，不向任何第三方服务器传输或存储用户数据。
- **是否使用远程代码**：否
- **数据使用量**：全部不勾选（不收集或上传任何用户数据）
