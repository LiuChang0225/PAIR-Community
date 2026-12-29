/** PAIR-owned guidance for the four published, explicitly installed document
 * Skills. The shared document component owns the qualified stock runtime
 * resolver and native tool; this layer does not discover or launch Python.
 * The existing selected Skill Markdown and Python scripts remain unchanged.
 */
import { isAbsolute } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ContentItem } from './types.ts'
import type { SkillDefinition } from '@deepseek-ai/dsh-skill'

export interface DocumentRuntimePaths {
  readonly python: string
  readonly pythonPackages: string
  readonly pythonDistributions: Readonly<Record<string,string>>
}

const documentSkills: Readonly<Record<string,string>> = Object.freeze({
  'pdf-processing': 'pypdf',
  'docx-processing': 'python-docx',
  'pptx-processing': 'python-pptx',
  'xlsx-processing': 'openpyxl',
})
const own = (value: object,key: string) => Object.hasOwn(value,key)
const normalize = (s: string) => s.toLowerCase().replace(/[-_.]+/g,'-')

/** Qualify only the genuine PAIR-published document entry, never a user's
 * custom Skill of the same name, an external Skill, or a managed connector. */
export function documentSkillDependency(item: ContentItem | undefined): string | undefined {
  if (!item || item.local === true || item.type !== 'skill' || !own(documentSkills,item.id) ||
      item.install.kind !== 'file' || item.install.path !== 'skills/'+item.id || !item.requires?.includes('python')) return
  return documentSkills[item.id]
}

/** Read only the common trusted same-process service. A missing/mismatched
 * runtime is not a reason to fall back to PATH, install modules or try another
 * interpreter. The common component independently verifies the sealed
 * product-owned runtime, architecture and package closure. */
export async function resolveDocumentRuntime(ctx: Context, signal?: AbortSignal): Promise<DocumentRuntimePaths | undefined> {
  signal?.throwIfAborted()
  try {
    const runtime = (ctx as unknown as { get(name: string, strict?: boolean): unknown }).get('pairDocumentRuntime', false)
    if (!runtime || typeof (runtime as {resolve?: unknown}).resolve !== 'function') return
    const p = await (runtime as {resolve(): Promise<DocumentRuntimePaths> | DocumentRuntimePaths}).resolve()
    signal?.throwIfAborted()
    if (!p || typeof p.python !== 'string' || !isAbsolute(p.python) || typeof p.pythonPackages !== 'string' || !isAbsolute(p.pythonPackages) ||
        !p.pythonDistributions || typeof p.pythonDistributions !== 'object' || Array.isArray(p.pythonDistributions)) return
    if (Object.keys(p.pythonDistributions).length===0 || Object.entries(p.pythonDistributions).some(([name,version]) => !name || typeof version !== 'string' || !version)) return
    return { python: p.python, pythonPackages: p.pythonPackages, pythonDistributions: { ...p.pythonDistributions } }
  } catch (error) {
    signal?.throwIfAborted()
    // The existing Skill Center readiness problem reports runtime-missing;
    // no private absolute paths or interpreter errors enter the model/UI.
    void error
    return
  }
}

export function documentRuntimeAvailable(runtime: DocumentRuntimePaths | undefined, dependency: string): boolean {
  return runtime !== undefined && Object.keys(runtime.pythonDistributions).some(name => normalize(name) === normalize(dependency))
}

/** Loaded-body adapter. Same provider, name, metadata, invocation policy and
 * actual installed resourceBase; only the PAIR-owned environment note is
 * added, like the stock Office provider's own environment note. */
export function withDocumentRuntime(skill: SkillDefinition, item: ContentItem | undefined, runtime: DocumentRuntimePaths | undefined): SkillDefinition | undefined {
  const dependency = documentSkillDependency(item)
  if (dependency === undefined) return skill
  if (skill.name !== item?.id || !documentRuntimeAvailable(runtime, dependency)) return
  return {
    ...skill,
    content: skill.content + '\n\n## PAIR 共享文档运行时（当前内置 Skill）\n\n' +
      '先调用原生工具 `load_workspace_dependencies`，使用返回的 `python` **绝对可执行文件路径**。上方示例中的裸 `python` 仅是命令示意，不是 PATH 中的解释器；实际调用时换成该绝对路径。\n\n' +
      '本 Skill 真实脚本从 native Skill resourceBase 所示的目录下 `scripts/` 加载。使用 `-E -s -B` 运行已有脚本，避免环境变量、用户 site-packages 和写入脚本缓存，同时保留合法的同目录脚本导入（例如 PDF 页面操作）。\n\n' +
      '不要另找系统/全局 Python，不要安装包或切换解释器来替代 PAIR 共享运行时。若工具或依赖不可用，明确报告当前运行时不可用。使用原有正常会话文件权限，只处理用户已授权的原始文件，遵守上方工作守则。\n\n' +
      '需要实际渲染、格式转换或公式重算时，正常加载原生 `office` Skill并使用对应的 `document_render`、`document_convert`、`document_recalculate` 工具；不要把脚本提取结果当作真实页面渲染或公式计算结果。'
  }
}
