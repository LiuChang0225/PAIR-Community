PAIR Web 0.4.0-rc.2 / Pi Core - Windows x64 personal installation
Carrier revision: @PAIR_CARRIER_VERSION@ (bundled official Node.js)
Immutable runtime source: @PAIR_SOURCE_COMMIT@

1. Obtain the approved complete ZIP, verify its externally supplied SHA-256 and
   extract locally. A SharePoint web page cannot execute a local BAT. An
   authorized complete synchronized folder may be used as a read-only source.
   No launch or install writes back to it.
2. The carrier includes the unmodified official signed Node.js 24.22.3 x64 and
   its license. No Node preinstallation, download, global PATH change, admin
   rights or security-policy change. Contact IT if ordinary execution is blocked.
3. Double-click Setup.bat to open the local Web installation page in the
   default browser. The installer starts a short-lived loopback-only service
   (no external account, internet request or public listener). Select an
   approved short local NTFS directory and optional desktop shortcut. Review
   the actual installation plan and confirm. The installed version and personal
   data remain separate, and prior runtime directories are retained. Progress
   reports actual checked stages and receipts, not an invented percentage.
   Keep the installer running during installation. Closing the installation
   page does not interrupt a confirmed operation. After completion, choose
   Start explicitly or close the setup page.
4. Use the desktop icon or local Start.bat. Keep the controller window open
   while using PAIR. Stop with Ctrl+C or Stop.bat. Duplicate Start will not
   create a second instance. Normal Start checks the verified-install receipt,
   pinned launcher and startup-critical files; strict full verification remains.
   Daily Start describes service readiness separately from a browser request.
   On first startup only, the controller displays four actual profile steps
   and elapsed time, refreshed every 15 seconds while waiting. Installation
   completion is separate from personal plugin initialization and local host
   readiness; individual features may still be starting. No percentage or
   predicted completion time is estimated from these startup stage markers.
5. Update/repair by running Setup.bat from the newly approved full package.
   No automatic remote update. The GUI uses the same installer implementation
   as the command line, not a separate runtime or dependency graph.
6. To uninstall the current verified version, run local Uninstall.bat and
   confirm in the local Web uninstall page. PAIR must stop normally and enter its
   exclusive ownership lock. Only exact selected runtime inventory and matching
   owned launch files/shortcut are removed; old/unknown versions, unrelated
   files, workspace, profile/data and shared source are preserved. Local
   uninstall must keep its currently running tools (including official Node).
   To remove those matching residual tools, use Uninstall.bat from the same
   approved extracted source package. Not a complete profile purge. A partial
   uninstall must be assessed or repaired; do not delete records or directories
   by guesswork. Do not interrupt confirmed uninstall while in progress.

Local files (standard per-user base %LOCALAPPDATA%\PAIR):
  data                personal profile and workspace (preserved)
  current.json        selected verified version + installed descriptor pin
  Start.bat           ordinary launch (independent of original source)
  Stop.bat            normal graceful stop
  Uninstall.bat       local Web uninstall (keep personal data)
  last-delivery-diagnostic.json  bounded fixed stage/failure codes, no URLs/tokens

For maintainers, ordinary approved local start/stop diagnostics:
  Start.bat --full-verify        check all runtime files/aliases before start
  Start.bat --diagnostics        normal startup plus technical codes
  Stop.bat
The setup UI is the standard Node local Web installer, using the same verified
carrier operations. No PowerShell Forms wizard or hidden alternate installer.
If ordinary execution is blocked by organization policy, contact IT; do not
override security controls, remove download origin marks, or use an alternate
execution mode to circumvent a restriction.

日常使用：首次双击 Setup.bat，在本机浏览器安装页面选择位置和快捷方式，确认安装。
安装完成后点击启动；之后直接使用桌面 PAIR 图标。个人数据保留，原共享包不变。
升级及修复仍使用已批准的完整新包。卸载使用 Uninstall.bat，默认保留个人数据
及未知文件、历史版本；本机卸载工具因运行中而保留，可使用匹配的批准源包卸载。
如公司策略阻止执行，请联系 IT，不要修改或绕过安全设置。

This is an internal PAIR delivery package, not a signed corporate installer or a public
release. Follow organization-approved distribution and execution policies.
