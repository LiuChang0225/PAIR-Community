/** Internal host-only workspace lifecycle seat, no RPC or second queue. */
import type {Session,SessionId} from '@deepseek-ai/dsh-session'
import type {WorkspaceId} from '@deepseek-ai/dsh-workspace'
export interface BoundTextMembership {
 readonly sessionId:SessionId
 readonly workspaceId:WorkspaceId|null
 readonly cwd:string
 readonly directory:string|null
}
export interface BoundTextAdmissionRegistry {
 captureBoundTextMembership(id:SessionId):Readonly<BoundTextMembership>
 assertBoundTextMembership(session:Session,expected:Readonly<BoundTextMembership>,signal:AbortSignal):void
 admitBoundTextCommit<T>(session:Session,expected:Readonly<BoundTextMembership>,signal:AbortSignal,commit:()=>Promise<T>):Promise<T>
}
