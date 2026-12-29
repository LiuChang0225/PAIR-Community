//go:build windows && amd64

package ownerverifier

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"os/exec"
	"syscall"
	"testing"
	"time"
	"unsafe"
)

// Go layout checked against the local Windows AMD64 SDK by a compile-only
// C probe. These declarations do not claim native execution.
var _ [112 - unsafe.Sizeof(extendedStartup{})]byte
var _ [unsafe.Sizeof(extendedStartup{}) - 112]byte
var _ [104 - unsafe.Offsetof(extendedStartup{}.attrs)]byte
var _ [unsafe.Offsetof(extendedStartup{}.attrs) - 104]byte
var _ [144 - unsafe.Sizeof(extendedJobLimits{})]byte
var _ [unsafe.Sizeof(extendedJobLimits{}) - 144]byte
var _ [16 - unsafe.Offsetof(basicJobLimits{}.flags)]byte
var _ [unsafe.Offsetof(basicJobLimits{}.flags) - 16]byte
var _ [48 - unsafe.Sizeof(basicJobAccounting{})]byte
var _ [unsafe.Sizeof(basicJobAccounting{}) - 48]byte
var _ [40 - unsafe.Offsetof(basicJobAccounting{}.active)]byte
var _ [unsafe.Offsetof(basicJobAccounting{}.active) - 40]byte

// Only the freshly compiled Go test image speaks this fixture role. No
// test-only flag or developer trust issuer exists in production code.
func TestNativeOwnerWorkerFixture(t *testing.T) {
	mode := ""
	for i, arg := range os.Args {
		if arg == "--" && i+1 == len(os.Args)-1 {
			mode = os.Args[i+1]
		}
	}
	if mode == "" {
		t.Skip("test image started as the test runner, not an owned child")
	}
	if mode == "descendant" {
		time.Sleep(time.Minute)
		os.Exit(0)
	}
	for _, stream := range []*os.File{os.Stdin, os.Stdout, os.Stderr} {
		if syscall.SetHandleInformation(syscall.Handle(stream.Fd()), syscall.HANDLE_FLAG_INHERIT, 0) != nil {
			os.Exit(2)
		}
	}
	if mode == "tree" {
		self, err := os.Executable()
		if err != nil {
			os.Exit(2)
		}
		child := exec.Command(self, "-test.run=^TestNativeOwnerWorkerFixture$", "--", "descendant")
		if child.Start() != nil {
			os.Exit(2)
		}
		// Deliberately leave an uncooperative descendant for the Job test.
	}
	pid := uint32(os.Getpid())
	if mode == "wrong-frame" {
		pid++
	}
	ready := ownerReadyFrame(pid)
	if _, err := os.Stdout.Write(ready[:]); err != nil {
		os.Exit(2)
	}
	if mode == "unexpected-exit" {
		time.Sleep(500 * time.Millisecond)
		os.Exit(17)
	}
	if _, err := io.Copy(io.Discard, os.Stdin); err != nil {
		os.Exit(2)
	}
	os.Exit(0)
}

func testOwnedImage(t *testing.T) (string, FilePin) {
	t.Helper()
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(self)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	sum := sha256.New()
	n, err := io.Copy(sum, f)
	if err != nil {
		t.Fatal(err)
	}
	return self, FilePin{n, hex.EncodeToString(sum.Sum(nil))}
}

func TestOwnerNativeFixtureGracefulAndRepeatedClose(t *testing.T) {
	self, pin := testOwnedImage(t)
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	image, err := holdWorkerImage(ctx, self, pin)
	if err != nil {
		t.Fatal(err)
	}
	w, err := startPinnedWorker(ctx, image, []string{"-test.run=^TestNativeOwnerWorkerFixture$", "--", "normal"})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = w.close() })
	if n, err := w.active(); n != 1 || err != nil {
		t.Fatal(n, err)
	}
	for i := 0; i < 2; i++ {
		if err = w.close(); err != nil {
			t.Fatal(err)
		}
	}
}

func TestOwnerNativeFixtureOnlyOwnJobIsForced(t *testing.T) {
	self, pin := testOwnedImage(t)
	other := exec.Command(self, "-test.run=^TestNativeOwnerWorkerFixture$", "--", "descendant")
	if err := other.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = other.Process.Kill(); _ = other.Wait() })
	sibling, err := syscall.OpenProcess(syscall.SYNCHRONIZE, false, uint32(other.Process.Pid))
	if err != nil {
		t.Fatal(err)
	}
	defer syscall.CloseHandle(sibling)

	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	image, err := holdWorkerImage(ctx, self, pin)
	if err != nil {
		t.Fatal(err)
	}
	w, err := startPinnedWorker(ctx, image, []string{"-test.run=^TestNativeOwnerWorkerFixture$", "--", "tree"})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = w.close() })
	if n, err := w.active(); n != 2 || err != nil {
		t.Fatal(n, err)
	}
	if err = w.close(); !errors.Is(err, errWorkerForced) || errors.Is(err, errWorkerJob) || errors.Is(err, errWorkerReap) {
		t.Fatal("forced owned descendants not reported", err)
	}
	if got, err := syscall.WaitForSingleObject(sibling, 0); got != waitTimedOut || err != nil {
		t.Fatal("unowned sibling was affected", got, err)
	}
}

func TestOwnerNativeFixtureRejectsWrongBytesAndWrongControl(t *testing.T) {
	self, pin := testOwnedImage(t)
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	bad := pin
	bad.SHA256 = a
	if _, err := holdWorkerImage(ctx, self, bad); !errors.Is(err, errWorkerImage) {
		t.Fatal(err)
	}
	image, err := holdWorkerImage(ctx, self, pin)
	if err != nil {
		t.Fatal(err)
	}
	if got, err := startPinnedWorker(ctx, image, []string{"-test.run=^TestNativeOwnerWorkerFixture$", "--", "wrong-frame"}); got != nil || !errors.Is(err, errWorkerIPC) {
		t.Fatal(got, err)
	}
}

func TestOwnerNativeFixtureUnexpectedExitIsObserved(t *testing.T) {
	self, pin := testOwnedImage(t)
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	image, err := holdWorkerImage(ctx, self, pin)
	if err != nil {
		t.Fatal(err)
	}
	w, err := startPinnedWorker(ctx, image, []string{"-test.run=^TestNativeOwnerWorkerFixture$", "--", "unexpected-exit"})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = w.close() })
	select {
	case <-w.done:
		if err := w.close(); !errors.Is(err, errWorkerExit) {
			t.Fatal("unexpected process exit not reported", err)
		}
	case <-time.After(7 * time.Second):
		t.Fatal("owner did not notice its worker exit")
	}
}
