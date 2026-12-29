package ownerverifier

import (
	"context"
	"encoding/binary"
	"errors"
	"maps"
	"slices"
	"sync/atomic"
	"time"
)

var (
	errManagerEnable = errors.New("PAIR_KB_WIN_EXPLICIT_MANAGER_ENABLE_REQUIRED")
	errWorkerImage   = errors.New("PAIR_KB_WIN_OWNED_WORKER_IMAGE_MISMATCH")
	errWorkerIPC     = errors.New("PAIR_KB_WIN_OWNED_WORKER_CONTROL_MISMATCH")
	errWorkerJob     = errors.New("PAIR_KB_WIN_OWNED_WORKER_JOB_FAILED")
	errWorkerReap    = errors.New("PAIR_KB_WIN_OWNED_WORKER_REAP_UNCONFIRMED")
	errWorkerForced  = errors.New("PAIR_KB_WIN_OWNED_WORKER_FORCED_STOP")
	errWorkerExit    = errors.New("PAIR_KB_WIN_OWNED_WORKER_UNCLEAN_EXIT")
)

// These are private to the future reviewed native host. The live Manager
// generation is an in-process object, not a UUID, a saved profile flag, or an
// unsolicited plugin-manager/changed event. No CLI, RC, or IPC route constructs
// it today. The trusted owner launcher's authenticated Manager integration is
// still required; these checks do not authenticate an external caller.
type managerLife struct{ lifetime context.Context }

type managerBundle struct {
	name, version, availability string
	installed, enabled          bool
}

func (b managerBundle) isPairKB(enabled bool) bool {
	return b == (managerBundle{bundleName, bundleVersion, "profile", true, enabled})
}

// Exact public result of the one PluginManager.setBundleEnabled operation
// issued by our trusted action, NOT a listener for similar-shaped events.
type managerChange struct {
	stage, target, application string
	enabled, changed           bool
	hasError, hasRestart       bool
}

// A pending stage is created only for that explicitly initiated enable from
// the disabled Manager row. Failed, cancelled, stale and successful replies all
// consume it; retries need a new deliberate action, not a replay of this stage.
type pendingManagerEnable struct {
	manager  *managerLife
	external ExternalExpectation
	spent    atomic.Bool
}

func stageExplicitManagerEnable(external *ExternalExpectation, manager *managerLife, before managerBundle) (*pendingManagerEnable, error) {
	if external == nil {
		return nil, ErrReviewMissing
	}
	if manager == nil || manager.lifetime == nil || manager.lifetime.Err() != nil || !before.isPairKB(false) {
		return nil, errManagerEnable
	}
	if external.Platform != "win32-x64" || external.Edition != "standard" || external.Version != engineVersion ||
		external.SourceTree != sourceTree || !digest(external.CodeManifestSHA256) || !validPEPin(external.Launcher) ||
		!validPEPin(external.Engine) || external.Files[engineFile] != external.Engine.File {
		return nil, ErrReviewInvalid
	}
	// Snapshot authenticated review intent, not trust derived from the installed
	// files. Windows still checks everything after the native enable.
	held := *external
	held.Files = maps.Clone(held.Files)
	held.EmptyDirectories = slices.Clone(held.EmptyDirectories)
	return &pendingManagerEnable{manager: manager, external: held}, nil
}

func (s *pendingManagerEnable) withdraw() {
	if s != nil {
		s.spent.Store(true)
	}
}

func (s *pendingManagerEnable) consume(manager *managerLife, outcome managerChange, after managerBundle, current ManagedProfileEvidence) error {
	if s == nil || s.spent.Swap(true) || s.manager == nil || manager != s.manager || manager.lifetime == nil || manager.lifetime.Err() != nil ||
		outcome != (managerChange{"enable", bundleName, "applied", true, true, false, false}) ||
		!after.isPairKB(true) {
		return errManagerEnable
	}
	return managedBinding(s.external, current)
}

// No test verifier injection, owner issuer or startup. This uses the exact
// genuine system verifier on the independently reviewed bytes and the actual
// native loader evidence collected AFTER that Manager operation.
func (s *pendingManagerEnable) inspectApplied(ctx context.Context, manager *managerLife, outcome managerChange, after managerBundle, current ManagedProfileEvidence) (Inspection, error) {
	// Consume even when the completion lost its caller context.
	if err := s.consume(manager, outcome, after, current); err != nil {
		return Inspection{}, err
	}
	check, cancel := context.WithCancel(ctx)
	detach := context.AfterFunc(manager.lifetime, cancel)
	defer detach()
	defer cancel()
	if err := manager.lifetime.Err(); err != nil {
		return Inspection{}, err
	}
	result, err := Inspect(check, &s.external, current)
	if err != nil {
		return Inspection{}, err
	}
	if err = manager.lifetime.Err(); err != nil {
		return Inspection{}, err
	}
	if err = ctx.Err(); err != nil {
		return Inspection{}, err
	}
	return result, nil
}

const (
	ownerReadyTimeout = 15 * time.Second
	ownerStopGrace    = 2 * time.Second
	ownerStopReap     = 2 * time.Second
	ownerPoll         = 15 * time.Millisecond
	ownerReadySize    = 8
)

func ownerReadyFrame(pid uint32) [ownerReadySize]byte {
	var out [ownerReadySize]byte
	copy(out[:], "PKB1")
	binary.LittleEndian.PutUint32(out[4:], pid)
	return out
}

// EOF on the exclusively inherited control pipe asks the worker to drain its
// own children. Check *all* members of the owned Job, not just the root. Force
// only that Job, with a second bounded reap. No timeout can report success.
func drainOwner(eof func() error, wait func(time.Duration) (uint32, error), terminate func() error) error {
	stopErr := eof()
	if stopErr == nil {
		exit, err := wait(ownerStopGrace)
		if err == nil {
			if exit != 0 {
				return errWorkerExit
			}
			return nil
		}
		stopErr = err
	}
	forceErr := terminate()
	_, reapErr := wait(ownerStopReap)
	if reapErr != nil {
		reapErr = errors.Join(errWorkerReap, reapErr)
	}
	return errors.Join(errWorkerForced, stopErr, forceErr, reapErr)
}
