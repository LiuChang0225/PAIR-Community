//go:build windows && amd64

package ownerverifier

import (
	"errors"
	"syscall"
	"time"
)

// This is assembled only by trusted code from the exact controlled
// CreateProcess handles and the paired inheritable EOF pipe. There is no
// constructor accepting a CLI PID or an arbitrary handle from a profile.
type standardEOFChild struct {
	peer        ownedWinPeer
	ownerWriter syscall.Handle
}

func (c *standardEOFChild) requestDrain(budget time.Duration) (exited bool, err error) {
	fdErr := dropHandle(&c.ownerWriter)
	event, err := syscall.WaitForSingleObject(c.peer.process, uint32(budget/time.Millisecond))
	if err != nil || event != syscall.WAIT_OBJECT_0 {
		return false, errors.Join(errOwnedStandardDrain, fdErr, err)
	}
	var code uint32
	err = syscall.GetExitCodeProcess(c.peer.process, &code)
	if fdErr != nil || err != nil || code != 0 {
		return true, errors.Join(errOwnedStandardDrain, fdErr, err)
	}
	return true, nil
}

func eofWriterIsPipe(writer syscall.Handle) bool {
	if writer == 0 {
		return false
	}
	kind, err := syscall.GetFileType(writer)
	return err == nil && kind == 3 // FILE_TYPE_PIPE; the actual launch binds the endpoints
}

// Normal order: verified Standard's EOF -> actual exit -> retained Reader's
// EOF -> actual exit. This function keeps the shared Job/graph/lease alive,
// never kills a PID or even the Job, and must run on the existing serialized
// private worker shutdown path. If the engine is still alive at deadline,
// the graph/Reader are NOT closed out from under it. The outer exact Job
// owner must contain/reap and report an unclean generation. Final clean
// product stop also requires Graph and any other Job members to be gone.
func drainOwnedStandardPair(engine, reader *standardEOFChild) error {
	if engine == nil || reader == nil || engine.peer.job == 0 || engine.peer.job != reader.peer.job ||
		!eofWriterIsPipe(engine.ownerWriter) || !eofWriterIsPipe(reader.ownerWriter) || engine.ownerWriter == reader.ownerWriter {
		return errOwnedStandardDrain
	}
	enginePID, engineErr := engine.peer.livePID()
	readerPID, readerErr := reader.peer.livePID()
	if engineErr != nil || readerErr != nil || enginePID == readerPID {
		return errOwnedStandardDrain
	}
	return orderedStandardEOF(engine.requestDrain, reader.requestDrain)
}
