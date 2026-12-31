import type {FixtureEngine,FixtureRoute} from './engine.mjs'
import type {MixedReceiptWriter,ReceiptProjection} from '@pair/session-authority/owner'
export type NativeTextWriter=Pick<MixedReceiptWriter,'header'|'engineBinding'|'mixedQualification'|'beginAttempt'|'appendReceipt'|'nativeProjection'|'receiptProjections'|'appendNative'|'flush'|'close'>
export type TextOutcome=Readonly<{state:'complete';finalContent:string;nativeMessageEventId:string;nativeBoundaryEventId:string;deltaCount:number;observedEvents:readonly unknown[]}|{state:'interrupted';decision:ReceiptProjection['decision'];observedEventTypes:readonly string[]}>
export function runNativeTextTurn(input:{engine:FixtureEngine;writer:NativeTextWriter;route:FixtureRoute;prompt:string;signal?:AbortSignal;requestId?:string;admitPrefix?:<T>(position:{turn:number;step:number},commit:(nativeContext?:readonly unknown[],systemAdmission?:Readonly<{updates:readonly unknown[];policySha256:string}>)=>Promise<T>)=>Promise<T>;admitCompletion?:<T>(commit:()=>Promise<T>)=>Promise<T>;beforeSend?:()=>void;beforePublish?:()=>void;getEngine?:()=>FixtureEngine}):Promise<TextOutcome>
export function verifyColdTextCorrelation(view:Awaited<ReturnType<NativeTextWriter['nativeProjection']>>,actualSdkHistory:readonly unknown[],attemptId:string):Readonly<{messageId:string;boundaryId:string}>

export function verifyColdContextCorrelation(view:unknown,actualSdkHistory:readonly unknown[],attemptId:string):Promise<Readonly<{messageId:string;boundaryId:string}>>
