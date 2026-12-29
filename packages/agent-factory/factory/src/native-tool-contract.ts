import type { Context } from '@deepseek-ai/cordis'
import type { ToolCallBlock, ToolSchema } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-tools'

export type NativeToolReply = Awaited<ReturnType<Context['tools']['execute']>>
export interface NativeToolBatch {
  readonly declarations: readonly ToolSchema[]
  execute(calls: readonly ToolCallBlock[]): Promise<NativeToolReply>
}
