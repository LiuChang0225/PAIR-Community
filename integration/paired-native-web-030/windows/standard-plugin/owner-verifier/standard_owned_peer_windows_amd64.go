//go:build windows && amd64

package ownerverifier

import (
	"context"
	"net"
	"net/netip"
	"os"
	"strconv"
	"syscall"
	"time"
	"unsafe"
)

// Borrowed from the trusted launcher's captured process and Job, not from a
// PID, port, file or network assertion. Hold the underlying Job, process and
// pinned executable alive across the entire exchange; the in-process owner
// must serialize issuing exchanges and releasing these handles.
type ownedWinPeer struct {
	image        *pinnedWorkerImage
	process, job syscall.Handle
}

func (p ownedWinPeer) pidInJob() (uint32, error) {
	if p.image == nil || p.image.file == nil || p.process == 0 || p.job == 0 ||
		!validFile(p.image.pin) || !stable(p.image.file, p.image.initial) {
		return 0, errOwnedStandardPeer
	}
	pid, _, _ := getPID.Call(uintptr(p.process))
	if pid == 0 || pid > uintptr(^uint32(0)) {
		return 0, errOwnedStandardPeer
	}
	var member uint32
	if winOK(isInJob, uintptr(p.process), uintptr(p.job), uintptr(unsafe.Pointer(&member))) != nil || member != 1 {
		return 0, errOwnedStandardPeer
	}
	return uint32(pid), nil
}

func (p ownedWinPeer) livePID() (uint32, error) {
	pid, err := p.pidInJob()
	if err != nil {
		return 0, err
	}
	status, err := syscall.WaitForSingleObject(p.process, 0)
	if err != nil || status != waitTimedOut {
		return 0, errOwnedStandardPeer
	}
	var path [32768]uint16
	capacity := uint32(len(path))
	if winOK(queryImage, uintptr(p.process), 0, uintptr(unsafe.Pointer(&path[0])), uintptr(unsafe.Pointer(&capacity))) != nil ||
		capacity == 0 || capacity >= uint32(len(path)) || syscall.UTF16ToString(path[:capacity]) != p.image.file.Name() {
		return 0, errOwnedStandardPeer
	}
	return pid, nil
}

func tcpOwnerConnections(ctx context.Context) ([]byte, error) {
	const (
		system32Only        = 0x00000800
		ownerPIDConnections = 4
		insufficientBuffer  = 122
	)
	moduleName, _ := syscall.UTF16PtrFromString("iphlpapi.dll")
	module, _, _ := loadDLL.Call(uintptr(unsafe.Pointer(moduleName)), 0, system32Only)
	if module == 0 {
		return nil, errOwnedStandardPeer
	}
	defer syscall.FreeLibrary(syscall.Handle(module))
	entry, err := syscall.GetProcAddress(syscall.Handle(module), "GetExtendedTcpTable")
	if err != nil {
		return nil, errOwnedStandardPeer
	}
	var size uint32
	r, _, _ := syscall.SyscallN(entry, 0, uintptr(unsafe.Pointer(&size)), 0, syscall.AF_INET, ownerPIDConnections, 0)
	if r != insufficientBuffer {
		return nil, errOwnedStandardPeer
	}
	// The connection table may grow between the size query and call. Do
	// not retain process/connection data or fall back to a port-only check.
	for attempt := 0; attempt < 3; attempt++ {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		if size < winTCPTableHeader || size > winTCPTableBytesMax {
			return nil, errOwnedStandardPeer
		}
		buf := make([]byte, size)
		r, _, _ = syscall.SyscallN(entry, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&size)), 0,
			syscall.AF_INET, ownerPIDConnections, 0)
		if r == 0 && size >= winTCPTableHeader && int(size) <= len(buf) {
			return buf[:size], ctx.Err()
		}
		if r != insufficientBuffer {
			break
		}
	}
	return nil, errOwnedStandardPeer
}

func localExactTCPPort(addr net.Addr) (uint16, bool) {
	a, ok := addr.(*net.TCPAddr)
	if !ok || a == nil || a.Zone != "" || a.Port < 1 || a.Port > 65535 {
		return 0, false
	}
	ip, ok := netip.AddrFromSlice(a.IP)
	if !ok || ip.Unmap() != netip.AddrFrom4([4]byte{127, 0, 0, 1}) {
		return 0, false
	}
	return uint16(a.Port), true
}

// Dial a fixed local port and return only its *same* proved connected socket.
// No wire request (not even HTTP headers or TLS) is sent until the Windows
// table identifies the accepted server endpoint as the exact retained child.
// This internal utility is not an HTTP proxy, an auth grant or a listener.
func dialOwnedStandardPeer(ctx context.Context, peer ownedWinPeer, port uint16) (_ *net.TCPConn, err error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	pid, err := peer.livePID()
	if err != nil || port < 1024 {
		return nil, errOwnedStandardPeer
	}
	raw, err := (&net.Dialer{Timeout: 2 * time.Second}).DialContext(ctx, "tcp4", net.JoinHostPort("127.0.0.1", strconv.Itoa(int(port))))
	if err != nil {
		return nil, errOwnedStandardPeer
	}
	defer func() {
		if err != nil {
			_ = raw.Close()
		}
	}()
	conn, ok := raw.(*net.TCPConn)
	if !ok {
		return nil, errOwnedStandardPeer
	}
	local, localOK := localExactTCPPort(conn.LocalAddr())
	remote, remoteOK := localExactTCPPort(conn.RemoteAddr())
	if !localOK || !remoteOK || remote != port {
		return nil, errOwnedStandardPeer
	}
	table, err := tcpOwnerConnections(ctx)
	if err != nil || !exactOwnedTCPPair(table, ownedTCPPair{local, remote, uint32(os.Getpid()), pid}) {
		return nil, errOwnedStandardPeer
	}
	still, err := peer.livePID()
	if err != nil || still != pid {
		return nil, errOwnedStandardPeer
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return conn, nil
}
