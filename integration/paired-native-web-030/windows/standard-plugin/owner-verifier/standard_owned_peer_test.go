package ownerverifier

import (
	"encoding/binary"
	"errors"
	"math/bits"
	"reflect"
	"testing"
	"time"
)

type ownerTCPTestRow [6]uint32

func ownerTestTable(rows ...ownerTCPTestRow) []byte {
	data := make([]byte, winTCPTableHeader+len(rows)*winTCPRowBytes)
	binary.LittleEndian.PutUint32(data[:4], uint32(len(rows)))
	for i, row := range rows {
		for j, k := range row {
			at := winTCPTableHeader + i*winTCPRowBytes + j*4
			binary.LittleEndian.PutUint32(data[at:at+4], k)
		}
	}
	return data
}

func TestStandardOwnedTCPNeedsBothExactLiveHalves(t *testing.T) {
	p := ownedTCPPair{45000, 55432, 1877, 9514}
	wirePort := func(port uint16) uint32 {
		// Windows only defines the low 16 network-order bits. The test uses
		// different high bits to prove the check is not host-endian guessing.
		return uint32(bits.ReverseBytes16(port)) | 0xa51c0000
	}
	client := ownerTCPTestRow{winTCPEstablished, winIPv4Loopback, wirePort(p.clientPort), winIPv4Loopback, wirePort(p.serverPort), p.clientPID}
	server := ownerTCPTestRow{winTCPEstablished, winIPv4Loopback, wirePort(p.serverPort), winIPv4Loopback, wirePort(p.clientPort), p.serverPID}
	unrelated := ownerTCPTestRow{winTCPEstablished, winIPv4Loopback, wirePort(p.serverPort + 1), winIPv4Loopback, wirePort(p.clientPort), p.serverPID}
	if !exactOwnedTCPPair(ownerTestTable(unrelated, server, client), p) {
		t.Fatal("exact matched client/server pair was refused")
	}
	for label, mutate := range map[string]func(*ownerTCPTestRow){
		"same-port unrelated process":     func(v *ownerTCPTestRow) { v[5]++ },
		"wrong client endpoint":           func(v *ownerTCPTestRow) { v[4] = wirePort(p.clientPort + 1) },
		"listener only":                   func(v *ownerTCPTestRow) { v[0] = 2 },
		"connection closing":              func(v *ownerTCPTestRow) { v[0] = 6 },
		"wildcard server":                 func(v *ownerTCPTestRow) { v[1] = 0 },
		"different address on 127 subnet": func(v *ownerTCPTestRow) { v[3] = 0x0200007f },
	} {
		t.Run(label, func(t *testing.T) {
			changed := server
			mutate(&changed)
			if exactOwnedTCPPair(ownerTestTable(client, changed), p) {
				t.Fatal("accepted an unrelated or stale connection")
			}
		})
	}
	if exactOwnedTCPPair(ownerTestTable(server), p) || exactOwnedTCPPair(ownerTestTable(client, server, server), p) {
		t.Fatal("missing or ambiguous half was accepted")
	}
	broken := ownerTestTable(client, server)
	binary.LittleEndian.PutUint32(broken[:4], ^uint32(0))
	if exactOwnedTCPPair(broken, p) || exactOwnedTCPPair(ownerTestTable(client, server)[:winTCPTableHeader+2], p) {
		t.Fatal("untrusted/truncated native table was accepted")
	}
	p.serverPID = p.clientPID
	if exactOwnedTCPPair(ownerTestTable(client, server), p) {
		t.Fatal("caller process cannot become the expected child")
	}
}

func TestStandardOwnedEOFUsesRealBudgetsAndNeverStopsReaderUnderLiveEngine(t *testing.T) {
	dirty := errors.New("engine did not cleanly exit")
	for _, tc := range []struct {
		name         string
		exited       bool
		engineErr    error
		readerExited bool
		want         []string
		expected     error
	}{
		{"normal", true, nil, true, []string{"engine", "reader"}, nil},
		{"engine not reaped", false, nil, true, []string{"engine"}, errOwnedStandardDrain},
		{"unclean engine exited", true, dirty, true, []string{"engine", "reader"}, dirty},
		{"reader not reaped", true, nil, false, []string{"engine", "reader"}, errOwnedStandardDrain},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var order []string
			err := orderedStandardEOF(func(max time.Duration) (bool, error) {
				if max != 35*time.Second {
					t.Fatal("engine budget:", max)
				}
				order = append(order, "engine")
				return tc.exited, tc.engineErr
			}, func(max time.Duration) (bool, error) {
				if max != 10*time.Second {
					t.Fatal("reader budget:", max)
				}
				order = append(order, "reader")
				return tc.readerExited, nil
			})
			if !errors.Is(err, tc.expected) || !reflect.DeepEqual(order, tc.want) {
				t.Fatal(err, order)
			}
		})
	}
}
