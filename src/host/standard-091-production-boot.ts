import {
  admitStandard091Production, type ReviewedStandard091Production,
} from './standard-091-production.ts';

type AdmittedStandard091 = Awaited<ReturnType<typeof admitStandard091Production>>;

export type Standard091ProductionBootRequest = Readonly<{
  resourcesRoot: string;
  // Provided to this in-process entry by the trusted launcher using a genuine
  // pre-existing, outside-app review. Never populate it from the app, profile,
  // ordinary CLI/env, HTTP requests, or a digest measured from the candidate.
  externalReview: ReviewedStandard091Production | undefined;
  hostLifetime: AbortSignal;
}>;

type Standard091ProductionBootContext = Readonly<{
  composition: AdmittedStandard091;
  hostLifetime: AbortSignal;
}>;

/**
 * The new owned entry calls this before selecting/opening a profile, acquiring
 * an owner lease, starting a child, or mounting routes. It is not a fallback for
 * Smoke, history, Lite, or the ordinary PAIR host entry.
 *
 * The continuation is trusted host code, not an external callback. It still
 * owns cleanup and must use the existing owner-generation, library-grant and
 * restricted router guards; package admission does not grant access to a library.
 */
export async function bootReviewedStandard091Production<T>(
  {resourcesRoot,externalReview,hostLifetime}:Standard091ProductionBootRequest,
  activateOwned:(context:Standard091ProductionBootContext)=>Promise<T>,
):Promise<T>{
  if(!externalReview)throw Error('KNOWLEDGE_STANDARD_091_PRODUCTION_REVIEW_REQUIRED');
  hostLifetime.throwIfAborted();
  const admission=AbortSignal.any([hostLifetime,AbortSignal.timeout(120_000)]);
  const composition=await admitStandard091Production(resourcesRoot,Object.freeze({...externalReview}),admission);
  admission.throwIfAborted();
  // The admission timeout must never become the admitted host's lifetime.
  return await activateOwned(Object.freeze({composition,hostLifetime}));
}
