package ownerverifier

import (
	"encoding/binary"
	"errors"
	"math/bits"
	"time"
)

var (
	errOwnedStandardPeer  = errors.New("PAIR_KB_WIN_STANDARD_ACCEPTED_PEER_UNVERIFIED")
	errOwnedStandardDrain = errors.New("PAIR_KB_WIN_STANDARD_CHILD_DRAIN_UNCONFIRMED")
)

const (
	winTCPEstablished   = 5
	winTCPTableHeader   = 4
	winTCPRowBytes      = 24
	winIPv4Loopback     = 0x0100007f // 127.0.0.1 as the SDK's little-endian DWORD
	winTCPTableBytesMax = 8 * 1024 * 1024
	standardEngineDrain = 35 * time.Second // original Standard default 30s + supervisor margin
	standardReaderDrain = 10 * time.Second // shipped Reader uses grpc.Server.stop(8)
)

type ownedTCPPair struct {
	clientPort, serverPort uint16
	clientPID, serverPID   uint32
}

func (p ownedTCPPair) valid() bool {
	return p.clientPort != 0 && p.serverPort >= 1024 && p.clientPort != p.serverPort &&
		p.clientPID != 0 && p.serverPID != 0 && p.clientPID != p.serverPID
}

// Parse the AMD64 SDK's IPv4 owner-PID connections table. Ports are network
// byte order in a DWORD whose high word is not part of the port. Proof uses
// both exact ESTABLISHED halves in one snapshot; a listener row alone, a
// similar port, or a second process in the same Job is not the accepted peer.
func exactOwnedTCPPair(table []byte, p ownedTCPPair) bool {
	if !p.valid() || len(table) < winTCPTableHeader || len(table) > winTCPTableBytesMax {
		return false
	}
	u32 := binary.LittleEndian.Uint32
	entries := u32(table[:winTCPTableHeader])
	if entries > uint32((len(table)-winTCPTableHeader)/winTCPRowBytes) {
		return false
	}
	var clients, servers int
	for i := uint32(0); i < entries; i++ {
		from := winTCPTableHeader + int(i)*winTCPRowBytes
		row := table[from : from+winTCPRowBytes]
		if u32(row[4:8]) != winIPv4Loopback || u32(row[12:16]) != winIPv4Loopback {
			continue
		}
		local := bits.ReverseBytes16(uint16(u32(row[8:12])))
		remote := bits.ReverseBytes16(uint16(u32(row[16:20])))
		state, pid := u32(row[:4]), u32(row[20:24])
		switch {
		case local == p.clientPort && remote == p.serverPort:
			if state != winTCPEstablished || pid != p.clientPID || clients != 0 {
				return false
			}
			clients++
		case local == p.serverPort && remote == p.clientPort:
			if state != winTCPEstablished || pid != p.serverPID || servers != 0 {
				return false
			}
			servers++
		}
	}
	return clients == 1 && servers == 1
}

// Never drop Reader while a living Engine may be draining. A reported
// nonclean *observed* engine exit can still be followed by Reader cleanup,
// but that cannot turn the whole generation clean.
func orderedStandardEOF(
	engine, reader func(time.Duration) (exited bool, err error),
) error {
	exited, engineErr := engine(standardEngineDrain)
	if !exited {
		return errors.Join(errOwnedStandardDrain, engineErr)
	}
	exited, readerErr := reader(standardReaderDrain)
	if !exited {
		readerErr = errors.Join(errOwnedStandardDrain, readerErr)
	}
	return errors.Join(engineErr, readerErr)
}
