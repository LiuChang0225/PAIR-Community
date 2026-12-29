// DSH Models projection only, not an OAuth flow. Port the original PAIR
// status failure semantics: no badge is different from 'not authorized'.
export type AzureSsoIdentity = Readonly<{tenantId?:string; clientId?:string; resource?:string}>;
export type AzureStatusReply =
  | {ok:true; value:{authorized:boolean}}
  | {ok:false; error?:unknown};

export async function readAzureStatus(
  identity: AzureSsoIdentity,
  rpc: ((options:AzureSsoIdentity) => Promise<AzureStatusReply>) | undefined,
  isCurrent: () => boolean,
): Promise<boolean | undefined> {
  if (!rpc || !isCurrent()) return;
  try {
    const reply = await rpc(identity);
    if (isCurrent() && reply.ok && typeof reply.value?.authorized === 'boolean') {
      return reply.value.authorized;
    }
  } catch {
    // Older hosts and refused reads must not block the native Models page.
  }
}
