//go:build windows && amd64

package ownerverifier

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	createJob  = kernel.NewProc("CreateJobObjectW")
	setJob     = kernel.NewProc("SetInformationJobObject")
	queryJob   = kernel.NewProc("QueryInformationJobObject")
	killJob    = kernel.NewProc("TerminateJobObject")
	isInJob    = kernel.NewProc("IsProcessInJob")
	initAttrs  = kernel.NewProc("InitializeProcThreadAttributeList")
	setAttr    = kernel.NewProc("UpdateProcThreadAttribute")
	freeAttrs  = kernel.NewProc("DeleteProcThreadAttributeList")
	queryImage = kernel.NewProc("QueryFullProcessImageNameW")
	getPID     = kernel.NewProc("GetProcessId")
	resume     = kernel.NewProc("ResumeThread")
	peekPipe   = kernel.NewProc("PeekNamedPipe")
	windowsDir = kernel.NewProc("GetSystemWindowsDirectoryW")
)

const (
	createSuspended    = 0x00000004
	startupExtended    = 0x00080000
	inheritOnlyListed  = 0x00020002
	attachJobsAtCreate = 0x0002000d
	jobLimitExtended   = 9
	jobAccounting      = 1
	jobKillOnClose     = 0x00002000
	waitTimedOut       = 258
)

type extendedStartup struct {
	syscall.StartupInfo
	attrs unsafe.Pointer
}

// Exact AMD64 Windows SDK structures; checked against the local reviewed
// UCRT headers. No breakaway flags and no named/global job.
type basicJobLimits struct {
	processTime, jobTime int64
	flags                uint32
	minWS, maxWS         uintptr
	processLimit         uint32
	affinity             uintptr
	priority, scheduling uint32
}
type extendedJobLimits struct {
	basic                                          basicJobLimits
	ioCounters                                     [6]uint64
	processMemory, jobMemory, peakProcess, peakJob uintptr
}
type basicJobAccounting struct {
	totalUser, totalKernel, periodUser, periodKernel int64
	faults, total, active, terminated                uint32
}

// The worker image file and each path ancestor stay open with Windows read
// sharing only through CreateProcess and shutdown. Original verified package
// and external review are not mutable input to this primitive. This is NOT the
// storage/profile lease or a lifetime proof for other payload leaves.
type pinnedWorkerImage struct {
	file    *os.File
	initial syscall.ByHandleFileInformation
	pin     FilePin
	parents []*os.File
}

func holdWorkerImage(ctx context.Context, path string, pin FilePin) (*pinnedWorkerImage, error) {
	if !nativeLocalPath(path) || !validFile(pin) || pin.Size == 0 {
		return nil, errWorkerImage
	}
	p := &pinnedWorkerImage{pin: pin}
	var ancestors []string
	for d := filepath.Dir(path); filepath.Dir(d) != d; d = filepath.Dir(d) {
		ancestors = append(ancestors, d)
	}
	for i := len(ancestors) - 1; i >= 0; i-- {
		d, _, err := openLocal(ancestors[i], true, false)
		if err != nil {
			p.close()
			return nil, errWorkerImage
		}
		p.parents = append(p.parents, d)
	}
	var err error
	p.file, p.initial, err = openLocal(path, false, true)
	if err != nil {
		p.close()
		return nil, errWorkerImage
	}
	if err := digestHandle(ctx, p.file, p.initial, pin, make([]byte, 256*1024)); err != nil {
		p.close()
		return nil, errors.Join(errWorkerImage, err)
	}
	return p, nil
}

func (p *pinnedWorkerImage) close() {
	if p.file != nil {
		_ = p.file.Close()
	}
	for i := len(p.parents) - 1; i >= 0; i-- {
		_ = p.parents[i].Close()
	}
}

//go:uintptrescapes
func winOK(fn *syscall.LazyProc, args ...uintptr) error {
	r, _, err := fn.Call(args...)
	if r == 0 {
		return errors.Join(errWorkerJob, err)
	}
	return nil
}

func dropHandle(h *syscall.Handle) error {
	old := *h
	*h = 0
	if old == 0 {
		return nil
	}
	return syscall.CloseHandle(old)
}

func newOwnerJob() (syscall.Handle, error) {
	r, _, err := createJob.Call(0, 0)
	if r == 0 {
		return 0, errors.Join(errWorkerJob, err)
	}
	job := syscall.Handle(r)
	limits := extendedJobLimits{basic: basicJobLimits{flags: jobKillOnClose}}
	if err := winOK(setJob, r, jobLimitExtended, uintptr(unsafe.Pointer(&limits)), unsafe.Sizeof(limits)); err != nil {
		_ = dropHandle(&job)
		return 0, err
	}
	return job, nil
}

// No invoking shell, PATH lookup, environment-derived credentials. The only variables come from the OS SystemWindowsDirectory.
func ownerSystemEnvironment() ([]uint16, error) {
	var buf [32768]uint16
	n, _, _ := windowsDir.Call(uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)))
	if n == 0 || n >= uintptr(len(buf)) {
		return nil, errWorkerJob
	}
	path := syscall.UTF16ToString(buf[:n])
	if !nativeLocalPath(path) {
		return nil, errWorkerJob
	}
	env, err := syscall.UTF16FromString("SystemRoot=" + path)
	return append(env, 0), err
}

func extendedOwnerSpawn(path string, args []string, job syscall.Handle, stdin, stdout, stderr syscall.Handle) (syscall.ProcessInformation, error) {
	var pi syscall.ProcessInformation
	exe, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return pi, errWorkerImage
	}
	argv := []string{syscall.EscapeArg(path)}
	for _, arg := range args {
		argv = append(argv, syscall.EscapeArg(arg))
	}
	line, err := syscall.UTF16FromString(strings.Join(argv, " "))
	if err != nil {
		return pi, errWorkerJob
	}
	dir, err := syscall.UTF16PtrFromString(filepath.Dir(path))
	if err != nil {
		return pi, errWorkerImage
	}
	env, err := ownerSystemEnvironment()
	if err != nil {
		return pi, err
	}

	var need uintptr
	initAttrs.Call(0, 2, 0, uintptr(unsafe.Pointer(&need)))
	if need == 0 || need > 64*1024 {
		return pi, errWorkerJob
	}
	mem := make([]uintptr, (need+unsafe.Sizeof(uintptr(0))-1)/unsafe.Sizeof(uintptr(0)))
	attrs := unsafe.Pointer(&mem[0])
	if err := winOK(initAttrs, uintptr(attrs), 2, 0, uintptr(unsafe.Pointer(&need))); err != nil {
		return pi, err
	}
	handles := [...]syscall.Handle{stdin, stdout, stderr}
	// UpdateProcThreadAttribute borrows the value pointers until Delete... .
	defer func() {
		freeAttrs.Call(uintptr(attrs))
		runtime.KeepAlive(mem)
		runtime.KeepAlive(&handles)
		runtime.KeepAlive(&job)
	}()
	for _, h := range handles {
		if h == 0 {
			return pi, errWorkerIPC
		}
	}
	if err := winOK(setAttr, uintptr(attrs), 0, inheritOnlyListed,
		uintptr(unsafe.Pointer(&handles[0])), unsafe.Sizeof(handles), 0, 0); err != nil {
		return pi, err
	}
	if err := winOK(setAttr, uintptr(attrs), 0, attachJobsAtCreate,
		uintptr(unsafe.Pointer(&job)), unsafe.Sizeof(job), 0, 0); err != nil {
		return pi, err
	}

	si := extendedStartup{attrs: attrs}
	si.Cb, si.Flags = uint32(unsafe.Sizeof(si)), syscall.STARTF_USESTDHANDLES
	si.StdInput, si.StdOutput, si.StdErr = stdin, stdout, stderr
	err = syscall.CreateProcess(exe, &line[0], nil, nil, true,
		createSuspended|startupExtended|syscall.CREATE_UNICODE_ENVIRONMENT,
		&env[0], dir, &si.StartupInfo, &pi)
	if err != nil {
		// Incompatible parent enterprise Job/creation policy is terminal. No
		// breakaway, unrestricted spawn, policy modification or alternate image.
		return pi, errors.Join(errWorkerJob, err)
	}
	return pi, nil
}

func identifyWorker(pi syscall.ProcessInformation, job syscall.Handle, image *pinnedWorkerImage) error {
	if pi.ProcessId == 0 || pi.Process == 0 || pi.Thread == 0 || !stable(image.file, image.initial) {
		return errWorkerImage
	}
	pid, _, _ := getPID.Call(uintptr(pi.Process))
	var member uint32
	if pid != uintptr(pi.ProcessId) || winOK(isInJob, uintptr(pi.Process), uintptr(job), uintptr(unsafe.Pointer(&member))) != nil || member != 1 {
		return errWorkerJob
	}
	var path [32768]uint16
	n := uint32(len(path))
	if winOK(queryImage, uintptr(pi.Process), 0, uintptr(unsafe.Pointer(&path[0])), uintptr(unsafe.Pointer(&n))) != nil ||
		n == 0 || n >= uint32(len(path)) || syscall.UTF16ToString(path[:n]) != image.file.Name() {
		return errWorkerImage
	}
	return nil
}

type ownedWorker struct {
	image                    *pinnedWorkerImage
	job, process, stopWriter syscall.Handle
	done                     chan struct{}
	closeOnce                sync.Once
	closeErr                 error
}

// Process primitive, not a production entry: assumes trusted code has already
// authenticated the catalog and the caller holds the exact verified worker.
// No caller of this primitive is wired into the PAIR application. The only
// executable caller in this patch is the isolated Windows _test.go fixture.
func startPinnedWorker(lifetime context.Context, image *pinnedWorkerImage, args []string) (_ *ownedWorker, err error) {
	defer func() {
		if err != nil && image != nil {
			image.close()
		}
	}()
	if err := lifetime.Err(); err != nil {
		return nil, err
	}
	if image == nil || image.file == nil || !validFile(image.pin) || !stable(image.file, image.initial) {
		return nil, errWorkerImage
	}
	job, err := newOwnerJob()
	if err != nil {
		return nil, err
	}
	w := &ownedWorker{image: image, job: job, done: make(chan struct{})}
	var pipeReader, workerReady, workerControl, quiet syscall.Handle
	var pi syscall.ProcessInformation
	releaseChildCopies := func() error {
		return errors.Join(dropHandle(&workerControl), dropHandle(&workerReady), dropHandle(&quiet))
	}
	defer func() {
		if err != nil && w.process != 0 {
			// If identity checking failed, the child has not been allowed to
			// run. Also close the exact owned Job; never target a PID/name.
			if pi.Thread != 0 {
				_ = syscall.TerminateProcess(w.process, 1)
			}
			err = errors.Join(err, w.forceClose())
		} else if err != nil {
			_ = dropHandle(&w.stopWriter)
			_ = dropHandle(&w.job)
		}
		_ = dropHandle(&pi.Thread)
		_ = dropHandle(&pipeReader)
		_ = releaseChildCopies()
	}()

	// Pipes are anonymous, not environment variables, URLs, or files named in a
	// profile. Use the same process-creation lock during the inheritable window.
	err = func() (spawnErr error) {
		syscall.ForkLock.Lock()
		defer syscall.ForkLock.Unlock()
		defer func() {
			spawnErr = errors.Join(spawnErr, releaseChildCopies())
			if spawnErr != nil {
				_ = dropHandle(&w.stopWriter)
				_ = dropHandle(&pipeReader)
			}
		}()
		sa := syscall.SecurityAttributes{Length: uint32(unsafe.Sizeof(syscall.SecurityAttributes{})), InheritHandle: 1}
		if err := syscall.CreatePipe(&workerControl, &w.stopWriter, &sa, 4096); err != nil {
			return err
		}
		if err := syscall.SetHandleInformation(w.stopWriter, syscall.HANDLE_FLAG_INHERIT, 0); err != nil {
			return err
		}
		if err := syscall.CreatePipe(&pipeReader, &workerReady, &sa, 4096); err != nil {
			return err
		}
		if err := syscall.SetHandleInformation(pipeReader, syscall.HANDLE_FLAG_INHERIT, 0); err != nil {
			return err
		}
		null, _ := syscall.UTF16PtrFromString("NUL")
		quiet, err = syscall.CreateFile(null, syscall.GENERIC_WRITE, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE,
			&sa, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
		if err != nil {
			quiet = 0
			return err
		}
		if err := lifetime.Err(); err != nil {
			return err
		}
		pi, err = extendedOwnerSpawn(image.file.Name(), args, job, workerControl, workerReady, quiet)
		w.process = pi.Process // on any post-create error, clean up only this handle
		return err
	}()
	if err != nil {
		return nil, err
	}
	if err = identifyWorker(pi, job, image); err != nil {
		return nil, err
	}
	if err = lifetime.Err(); err != nil {
		return nil, err
	}
	count, _, _ := resume.Call(uintptr(pi.Thread))
	if uint32(count) != 1 {
		return nil, errWorkerJob
	}
	if err = dropHandle(&pi.Thread); err != nil {
		return nil, err
	}
	readyCtx, cancel := context.WithTimeout(lifetime, ownerReadyTimeout)
	defer cancel()
	if err = awaitWorkerReady(readyCtx, pipeReader, pi); err != nil {
		return nil, err
	}
	if err = lifetime.Err(); err != nil {
		return nil, err
	}
	// An independent waiting handle remains valid while close() drops the
	// primary process handle, including when the worker dies unexpectedly.
	self, err := syscall.GetCurrentProcess()
	if err != nil {
		return nil, err
	}
	var watcher syscall.Handle
	if err = syscall.DuplicateHandle(self, w.process, self, &watcher, syscall.SYNCHRONIZE, false, 0); err != nil {
		return nil, errors.Join(errWorkerJob, err)
	}
	go w.watch(lifetime, watcher)
	return w, nil
}

func (w *ownedWorker) watch(lifetime context.Context, handle syscall.Handle) {
	defer syscall.CloseHandle(handle)
	tick := time.NewTicker(75 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-w.done:
			return
		case <-lifetime.Done():
			_ = w.close()
			return
		case <-tick.C:
			status, err := syscall.WaitForSingleObject(handle, 0)
			if err != nil || status != waitTimedOut {
				_ = w.close()
				return
			}
		}
	}
}

func awaitWorkerReady(ctx context.Context, ch syscall.Handle, pi syscall.ProcessInformation) error {
	tick := time.NewTicker(ownerPoll)
	defer tick.Stop()
	for {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		status, err := syscall.WaitForSingleObject(pi.Process, 0)
		if err != nil || status != waitTimedOut {
			return errWorkerIPC
		}
		var available uint32
		if winOK(peekPipe, uintptr(ch), 0, 0, 0, uintptr(unsafe.Pointer(&available)), 0) != nil || available > ownerReadySize {
			return errWorkerIPC
		}
		if available == ownerReadySize {
			var frame [ownerReadySize]byte
			var read uint32
			// This handle has exactly one reader. Peek proved the entire frame
			// is buffered; never block waiting for a child to write more.
			if syscall.ReadFile(ch, frame[:], &read, nil) != nil || read != ownerReadySize ||
				frame != ownerReadyFrame(pi.ProcessId) {
				return errWorkerIPC
			}
			status, err = syscall.WaitForSingleObject(pi.Process, 0)
			if err != nil || status != waitTimedOut {
				return errWorkerIPC
			}
			return ctx.Err()
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-tick.C:
		}
	}
}

func (w *ownedWorker) active() (uint32, error) {
	var info basicJobAccounting
	err := winOK(queryJob, uintptr(w.job), jobAccounting, uintptr(unsafe.Pointer(&info)), unsafe.Sizeof(info), 0)
	return info.active, err
}

func (w *ownedWorker) waitJob(limit time.Duration) (uint32, error) {
	deadline := time.NewTimer(limit)
	defer deadline.Stop()
	tick := time.NewTicker(ownerPoll)
	defer tick.Stop()
	for {
		n, err := w.active()
		if err != nil {
			return 0, err
		}
		if n == 0 {
			status, err := syscall.WaitForSingleObject(w.process, 0)
			if err == nil && status == syscall.WAIT_OBJECT_0 {
				var code uint32
				err := syscall.GetExitCodeProcess(w.process, &code)
				return code, err
			}
			if err != nil || status != waitTimedOut {
				return 0, errWorkerJob
			}
		}
		select {
		case <-deadline.C:
			return 0, context.DeadlineExceeded
		case <-tick.C:
		}
	}
}

func (w *ownedWorker) terminate() error { return winOK(killJob, uintptr(w.job), 1) }

func (w *ownedWorker) forceClose() error {
	kill := w.terminate()
	_, reap := w.waitJob(ownerStopReap)
	if reap != nil {
		reap = errors.Join(errWorkerReap, reap)
	}
	return errors.Join(kill, reap, dropHandle(&w.stopWriter), dropHandle(&w.process), dropHandle(&w.job))
}

func (w *ownedWorker) close() error {
	w.closeOnce.Do(func() {
		defer close(w.done)
		defer w.image.close()
		w.closeErr = errors.Join(drainOwner(func() error { return dropHandle(&w.stopWriter) }, w.waitJob, w.terminate),
			dropHandle(&w.process), dropHandle(&w.job))
	})
	return w.closeErr
}
