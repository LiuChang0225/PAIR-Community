PAIR Web — Apple Silicon Mac (ARM64)

1. 使用获准的完整包，先核对 GitHub Release 正文中的外部 SHA-256，
   在本地解压。保留整个解包目录，不从云端占位符直接启动。
2. 双击 Start.command。包内自带原版签名 Node.js 24.22.3，无需安装系统
   Node、改 PATH 或修改 macOS 安全设置。若系统或公司策略阻止普通启动，
   请按 IT 流程处理，不绕过系统保护。
3. 保持终端窗口打开；服务就绪后使用正常浏览器入口。Ctrl+C 正常停止。
   默认个人工作目录 ~/PAIR-data，与应用文件分离；不自动迁移其他产品的数据。
   可在终端显式执行 ./Start.command --work "/绝对路径/个人数据"。
4. 更新时使用新批准的完整本地包，保留自己的工作目录。没有强制远程更新。

pair-runtime-prototype.json 是内部逐文件 SHA-256/路径清单。
release-info/ 含源码锁、原生构建回执摘要、运行依赖 SBOM。
NODE-LICENSE.txt/NODE-PROVENANCE.json 以及运行时内的上游、插件许可须保留。
