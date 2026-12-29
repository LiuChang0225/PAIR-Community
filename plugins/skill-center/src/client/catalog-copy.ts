/** Presentation copy for this release's bundled catalog. Never override local or external descriptions. */
import type { ContentItemView } from '../types.ts'
import type { Translate } from './presentation.ts'

export const summariesZh = {
  'summary.weekly-report': '把零散记录整理成进展、计划与问题，可导出 Word。',
  'summary.xlsx-processing': '读取工作表、公式与缓存值，生成或追加工作表。',
  'summary.docx-processing': '提取标题与段落、替换文字，或按公司模板生成 Word 文档。',
  'summary.pptx-processing': '从 Markdown 生成演示文稿，或提取大纲与备注。',
  'summary.pdf-processing': '提取文字与表单，合并、拆分或旋转页面。',
  'summary.requirements-parsing': '从客户邮件、RFQ 和会议纪要中提取需求与验收条件。',
  'summary.code-review': '对照工程规范和原始需求评审代码，定位遗漏和偏差。',
  'summary.tdd': '先写失败的测试，再实现功能并验证结果。',
  'summary.log-diagnosis': '对齐多份现场日志，复现故障并验证可能的原因。',
  'summary.setup-matt-pocock-skills': '配置项目的工单系统、分诊标签与领域文档目录。',
  'summary.ask-matt': '根据项目进度，选择下一步适合使用的开发技能。',
  'summary.grilling': '逐项追问设计决策，找出方案中的假设和遗漏。',
  'summary.grill-me': '通过问答打磨方案，不生成项目文档。',
  'summary.grill-with-docs': '通过问答打磨方案，并更新术语表与架构决策记录。',
  'summary.domain-modeling': '梳理业务术语与代码命名，维护领域模型和决策记录。',
  'summary.to-spec': '把对话整理成规格和验收条件，发布到已配置的工单系统。',
  'summary.to-tickets': '将规格拆成可独立演示的工单，标明依赖关系。',
  'summary.implement': '按单张工单实现功能、运行测试、评审并提交代码。',
  'summary.implement-spec': '按依赖顺序并行处理工单，汇总到集成分支并评审。',
  'summary.prototype': '用临时原型验证交互、数据模型或业务逻辑。',
  'summary.research': '核对一手资料，整理结论并将 Markdown 报告写入仓库。',
  'summary.codebase-design': '梳理模块边界、接口与适配器的设计原则。',
  'summary.improve-codebase-architecture': '定位可简化的模块接口，生成架构分析报告。',
  'summary.diagnosing-bugs': '复现代码缺陷或性能回退，逐项验证原因。',
  'summary.pr': '整理合并请求说明，展示变更前后对比和验证证据。',
  'summary.retro': '复盘开发会话，把重复错误整理成检查项与编码规范。',
  'summary.triage': '评估问题和外部合并请求，整理后续处理建议。',
  'summary.wayfinder': '把大型任务拆成决策清单，记录到工单系统。',
  'summary.wizard': '生成交互式 Bash 向导，引导完成需人工操作的步骤。',
  'summary.handoff': '将当前会话整理成交接文档，供新会话继续处理。',
  'summary.bom-check': '对比物料清单的版本、用量和疑似错料，列出核对依据。',
  'summary.filesystem-mcp': '仅允许访问你指定的本地目录。',
} as const

export const summariesEn: Record<keyof typeof summariesZh, string> = {
  'summary.weekly-report': 'Turn notes into a progress report with plans and issues, then export to Word.',
  'summary.xlsx-processing': 'Read sheets, formulas and cached values. Create or append worksheets.',
  'summary.docx-processing': 'Extract headings and paragraphs, replace text or create Word files from a company template.',
  'summary.pptx-processing': 'Create presentations from Markdown or extract outlines and speaker notes.',
  'summary.pdf-processing': 'Extract text and form data, merge files, split or rotate pages.',
  'summary.requirements-parsing': 'Extract requirements and acceptance criteria from email, RFQs and meeting notes.',
  'summary.code-review': 'Review changes against project standards and the original requirements.',
  'summary.tdd': 'Start with a failing test, implement the change and verify the result.',
  'summary.log-diagnosis': 'Align field logs, reproduce a failure and test possible causes.',
  'summary.setup-matt-pocock-skills': 'Set up issue tracking, triage labels and project documentation.',
  'summary.ask-matt': 'Choose a development skill for the current stage of your project.',
  'summary.grilling': 'Examine design decisions and uncover assumptions or gaps.',
  'summary.grill-me': 'Refine a proposal through questions without writing project files.',
  'summary.grill-with-docs': 'Refine a proposal and record terminology and architectural decisions.',
  'summary.domain-modeling': 'Align business terms with code, the domain model and decision records.',
  'summary.to-spec': 'Convert a conversation into a specification and publish it to the configured issue tracker.',
  'summary.to-tickets': 'Split a specification into demonstrable tasks and identify dependencies.',
  'summary.implement': 'Implement one issue, run tests, review the result and commit the changes.',
  'summary.implement-spec': 'Work on independent issues in parallel, integrate changes and review the result.',
  'summary.prototype': 'Test an interaction, data model or business rule in a disposable prototype.',
  'summary.research': 'Check primary sources and save the findings as Markdown in the repository.',
  'summary.codebase-design': 'Review design principles for module boundaries, interfaces and adapters.',
  'summary.improve-codebase-architecture': 'Find opportunities to simplify module interfaces and generate an architecture report.',
  'summary.diagnosing-bugs': 'Reproduce defects or performance regressions and test likely causes.',
  'summary.pr': 'Write a pull request description with before-and-after evidence.',
  'summary.retro': 'Turn recurring mistakes from a development session into checks and conventions.',
  'summary.triage': 'Assess issues and external pull requests and suggest next steps.',
  'summary.wayfinder': 'Break a large task into decisions and record them in the issue tracker.',
  'summary.wizard': 'Generate a Bash wizard for steps that need human input.',
  'summary.handoff': 'Save a handoff document so another session can continue the work.',
  'summary.bom-check': 'Compare BOM versions, quantities and potential part mismatches.',
  'summary.filesystem-mcp': 'Allow access only to local folders you specify.',
}

/** A new version or an unrelated installation keeps its publisher's original description. */
export function catalogSummary(item: ContentItemView, t: Translate): string {
  const key = `summary.${item.id}`
  const path = item.id === 'filesystem-mcp' ? 'mcp/filesystem' : `skills/${item.id}`
  const version = item.id === 'code-review' ? '0.2.0' : '0.1.0'
  return !item.local && item.version === version && item.install.path === path && Object.hasOwn(summariesZh, key)
    ? t(key as keyof typeof summariesZh) : item.description
}
