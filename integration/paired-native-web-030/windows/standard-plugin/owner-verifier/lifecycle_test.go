package ownerverifier

import (
	"context"
	"errors"
	"path/filepath"
	"reflect"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

var (
	disabledKB = managerBundle{bundleName, bundleVersion, "profile", true, false}
	enabledKB  = managerBundle{bundleName, bundleVersion, "profile", true, true}
	managedSet = managerChange{"enable", bundleName, "applied", true, true, false, false}
)

func TestManagerExplicitEnableRefusesAbsentAndImplicit(t *testing.T) {
	review, _ := example(t)
	manager := &managerLife{context.Background()}
	if _, err := stageExplicitManagerEnable(nil, manager, disabledKB); !errors.Is(err, ErrReviewMissing) {
		t.Fatal(err)
	}
	review.Launcher.PublisherCertificateSHA256 = ""
	if _, err := stageExplicitManagerEnable(&review, manager, disabledKB); !errors.Is(err, ErrReviewInvalid) {
		t.Fatal(err)
	}
	review, _ = example(t)
	for _, bad := range []managerBundle{
		enabledKB, // already selected by saved state or install is not a new click
		{bundleName, bundleVersion, "installation", true, false},
		{bundleName, bundleVersion, "profile", false, false},
		{bundleName, "0.0.9", "profile", true, false},
	} {
		if _, err := stageExplicitManagerEnable(&review, manager, bad); !errors.Is(err, errManagerEnable) {
			t.Fatal(err)
		}
	}
}

func TestManagerExplicitEnableMatchesNativeEpochAndConsumesOne(t *testing.T) {
	review, actual := example(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	manager := &managerLife{ctx}
	stage, err := stageExplicitManagerEnable(&review, manager, disabledKB)
	if err != nil {
		t.Fatal(err)
	}
	review.Files[engineFile] = FilePin{7, b}
	review.CodeManifestSHA256 = b
	if stage.external.Files[engineFile] == review.Files[engineFile] || stage.external.CodeManifestSHA256 != actual.CodeManifestSHA256 {
		t.Fatal("pending action reread mutable review")
	}

	var accepted atomic.Int32
	var racers sync.WaitGroup
	for i := 0; i < 20; i++ {
		racers.Go(func() {
			if stage.consume(manager, managedSet, enabledKB, actual) == nil {
				accepted.Add(1)
			}
		})
	}
	racers.Wait()
	if accepted.Load() != 1 {
		t.Fatal(accepted.Load())
	}
}

func TestManagerExplicitEnableDenialsAreTerminal(t *testing.T) {
	for _, typ := range []string{"install", "restart", "same", "failed", "elsewhere", "different-manager", "disposed", "withdrawn", "replaced", "still-disabled"} {
		t.Run(typ, func(t *testing.T) {
			review, current := example(t)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			manager := &managerLife{ctx}
			s, err := stageExplicitManagerEnable(&review, manager, disabledKB)
			if err != nil {
				t.Fatal(err)
			}
			caller, result, after := manager, managedSet, enabledKB
			switch typ {
			case "install":
				result.stage = "install"
			case "restart":
				result.application, result.hasRestart = "restart-required", true
			case "same":
				result.changed = false
			case "failed":
				result.application, result.hasError = "failed", true
			case "elsewhere":
				result.target = "@pair/somewhere"
			case "different-manager":
				caller = &managerLife{context.Background()}
			case "disposed":
				cancel()
			case "withdrawn":
				s.withdraw()
			case "replaced":
				current.BundleDirectory = filepath.Join(current.ProfileDir, "node_modules", "other")
			case "still-disabled":
				after.enabled = false
			}
			if err := s.consume(caller, result, after, current); err == nil {
				t.Fatal("unrelated or stale operation was consumed successfully")
			}
			if err := s.consume(manager, managedSet, enabledKB, current); !errors.Is(err, errManagerEnable) {
				t.Fatal("replay was not rejected", err)
			}
		})
	}
}

func TestManagerAppliedStillNeedsGenuinePlatformInspection(t *testing.T) {
	if runtime.GOOS == "windows" && runtime.GOARCH == "amd64" {
		t.Skip("unsigned fixture must not engage genuine release inspection on Windows")
	}
	review, current := example(t)
	manager := &managerLife{context.Background()}
	s, err := stageExplicitManagerEnable(&review, manager, disabledKB)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.inspectApplied(context.Background(), manager, managedSet, enabledKB, current); !errors.Is(err, ErrUnsupported) || got != (Inspection{}) {
		t.Fatal(got, err)
	}
}

func TestOwnerBoundedDrainStopsOnlyHeldJob(t *testing.T) {
	for _, tc := range []struct {
		name                     string
		eofErr, termErr, reapErr error
		waitExit                 uint32
		waitErr                  error
		expect                   []string
		expected                 error
	}{
		{"graceful", nil, nil, nil, 0, nil, []string{"eof", "grace"}, nil},
		{"unclean", nil, nil, nil, 7, nil, []string{"eof", "grace"}, errWorkerExit},
		{"hung", nil, nil, nil, 0, context.DeadlineExceeded, []string{"eof", "grace", "own job", "reap"}, errWorkerForced},
		{"broken pipe and force", errWorkerIPC, errWorkerJob, context.DeadlineExceeded, 0, nil, []string{"eof", "own job", "reap"}, errWorkerForced},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var order []string
			err := drainOwner(func() error {
				order = append(order, "eof")
				return tc.eofErr
			}, func(d time.Duration) (uint32, error) {
				switch d {
				case ownerStopReap:
					// Both limits may share the same length; the held Job force
					// call, not the numeric duration, distinguishes the phase.
					if len(order) > 0 && order[len(order)-1] == "own job" {
						order = append(order, "reap")
						return 0, tc.reapErr
					}
				}
				if d != ownerStopGrace {
					t.Fatalf("unexpected wait %v", d)
				}
				order = append(order, "grace")
				return tc.waitExit, tc.waitErr
			}, func() error {
				order = append(order, "own job")
				return tc.termErr
			})
			if !errors.Is(err, tc.expected) || !reflect.DeepEqual(order, tc.expect) {
				t.Fatal(err, order)
			}
			if tc.reapErr != nil && (!errors.Is(err, tc.reapErr) || !errors.Is(err, tc.termErr) || !errors.Is(err, errWorkerReap)) {
				t.Fatal("force or reap failure swallowed", err)
			}
		})
	}
}
