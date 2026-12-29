# 产品仓库结构迁移与兼容边界

**候选工作：不代表当前发布的 rc.2 已更换源码或通过新版平台验收。** 基于已发布 master `5f12e89fcfb1cf74ff7a2cfa994c9c20f29df464` 与单独 Windows GUI 交付路线。此阶段只重组 PAIR 自有模块与构建输入；保持 Pi、Provider、Cordis、配置/插件 ID、运行时版本和真实用户资料边界。

| 原可用路径（rc.2 源码） | 新唯一活跃目录 |
| --- | --- |
| integration/paired-native-web-030/source-dev | apps/pair-web（入口装配）；具体模块见下 |
| source-dev/product/engineering/meeting patches、composition/base、sdk-minimal、release/mac-20261215/30-settings.patch.yml | apps/pair-web/profiles |
| source-dev/plugins | plugins |
| source-dev/build-provider、prepare-models-ui、models-ui、provider | packages/host-integration |
| root factory、锁定 compiler、build-deps、许可证与 Mac variant | packages/agent-factory（输入锁相对布局不变，Darwin 变体放 variants/darwin） |
| release/mac-20261215/assets/pair-skill-baseline | skills/default |
| source-dev 的原生补丁、逐文件前后摘要、voice | patches/dsh |
| 原 Mac 日期目录中的生产 logo patch | packages/host-integration/models-ui |

未另外拷贝这些实现，也不以新路径重新计算旧算法的预期摘要。平台 Factory 原始摘要、Provider 输出摘要、补丁前后摘要、技能及商标字节锁保持。更新 repo metadata、源码导入、装配和制品生成路径；生成的运行包内部兼容路径仍保持，不能把源码目录重命名当作运行时数据迁移。

当前仍保留旧 Standard/Cordis 连接资产及旧物理组装资料作为未挂载试验和来源凭证。历史脚本需在对应历史 Git 提交复现，而不是假定此候选仍提供旧版所有产物。旧版源码及 rc.2 的完整工作树仍由旧 tag/commit 提供；不要重新生成旧 tag 的制品。参见 [历史定位](../architecture-history.md) 和 [发布工程](release-engineering.md)。

Windows GUI 与结构候选已进入独立整合源码工作；原 GUI/载体分支的制品、测试及验收回执不被新源码冒用。见[Community release gates](release-engineering.md)。两平台必须从新共同版本生成、分别真实验收；不覆盖旧发布制品。
