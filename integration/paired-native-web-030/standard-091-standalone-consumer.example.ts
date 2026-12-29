// Source example only. It is not a release issuer, CLI or network endpoint.
import {
  bootReviewedStandard091Production,
  type Standard091ProductionBootRequest,
} from '../../src/host/standard-091-production-boot.ts';
import {
  bootReviewedFreshStandard091,
  bootReviewedResumeStandard091,
} from '../../src/host/standard-091-fresh-owner.ts';

export type EmptyStoreEnrollment = Readonly<{directory: string; storeId: string}>;
export type EmptyStoreSelection =
  | Readonly<{mode: 'initialize-new-store'; emptyDirectory: string}>
  | Readonly<{mode: 'resume-owned-empty-store'; enrollment: EmptyStoreEnrollment}>;

type TrustedLaunch = Omit<Standard091ProductionBootRequest, 'externalReview'> &
  Readonly<{externalReview: NonNullable<Standard091ProductionBootRequest['externalReview']>}>;
type OwnedRun = Awaited<ReturnType<typeof bootReviewedFreshStandard091>>;
type StandaloneOwner = Pick<OwnedRun, 'opened' | 'lifetime' | 'current' | 'close' | 'verifyEmptyCatalog'> &
  Readonly<{enrollment: EmptyStoreEnrollment}>;

function selectedOwner(directory: string, run: OwnedRun): StandaloneOwner {
  return Object.freeze({
    enrollment: Object.freeze({directory, storeId: run.storeId}),
    opened: run.opened, lifetime: run.lifetime, current: run.current,
    close: run.close, verifyEmptyCatalog: run.verifyEmptyCatalog,
  });
}

/**
 * The caller supplies trusted release inputs and a deliberate store choice.
 * Only the admitted continuation can create/select app-private storage.
 * After successful initialization, persist the returned enrollment atomically.
 * Always await close(), including when persisting that record fails.
 */
export async function openStandaloneEmptyStandard091(
  launch: TrustedLaunch,
  selectStore: () => EmptyStoreSelection | Promise<EmptyStoreSelection>,
): Promise<StandaloneOwner> {
  return await bootReviewedStandard091Production(launch, async ({composition, hostLifetime}) => {
    const target = await selectStore();
    hostLifetime.throwIfAborted();
    switch (target.mode) {
      case 'initialize-new-store': {
        const run = await bootReviewedFreshStandard091(composition, {
          mode: target.mode, emptyDirectory: target.emptyDirectory, lifetime: hostLifetime,
        });
        return selectedOwner(target.emptyDirectory, run);
      }
      case 'resume-owned-empty-store': {
        const {directory, storeId} = target.enrollment;
        const run = await bootReviewedResumeStandard091(composition, {
          mode: target.mode, ownedDirectory: directory, expectedStoreId: storeId, lifetime: hostLifetime,
        });
        return selectedOwner(directory, run);
      }
    }
  });
}
