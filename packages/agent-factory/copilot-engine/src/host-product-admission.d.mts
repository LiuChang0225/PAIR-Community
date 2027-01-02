import type {Context} from '@deepseek-ai/cordis'
import type {HostProductCatalogueAdmission,HostProductRouteAdmission,HostProductSelection,HostProductRouteFacts} from './engine.mjs'
export function captureHostProductAdmission(ctx:Context,assertFactory:()=>void,factorySignal:AbortSignal,request:undefined,route:undefined,signal?:AbortSignal):Promise<HostProductCatalogueAdmission>
export function captureHostProductAdmission(ctx:Context,assertFactory:()=>void,factorySignal:AbortSignal,request:HostProductSelection,route:HostProductRouteFacts,signal?:AbortSignal):Promise<HostProductRouteAdmission>
