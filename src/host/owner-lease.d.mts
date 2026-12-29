export interface OwnerLease {
  readonly path: string;
  assert(): Promise<void>;
  release(): Promise<void>;
}
export function acquireOwnerLease(path:string):Promise<OwnerLease>;
export function acquirePackagedOwnerLease(path:string):Promise<OwnerLease | undefined>;
export function recoverOwnerLeases(root:string,options?:{confirm?:boolean}):Promise<{recovered:number;retainedEvidence:boolean;replay:boolean}>;
