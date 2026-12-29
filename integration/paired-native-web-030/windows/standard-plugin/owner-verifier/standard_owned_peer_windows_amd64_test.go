//go:build windows && amd64

package ownerverifier

import (
	"context"
	"errors"
	"io"
	"net"
	"os"
	"strconv"
	"syscall"
	"testing"
	"time"
)

// Only this test binary speaks this fixture role. The source patch adds no
// start action to the real worker or PAIR, no release issuer, and no TLS or
// graph look-alike.
func TestStandardOwnedPeerChildFixture(t *testing.T) {
	if len(os.Args) < 3 || os.Args[len(os.Args)-2] != "--" {
		t.Skip("not the child fixture")
	}
	port, err := strconv.Atoi(os.Args[len(os.Args)-1])
	if err != nil || port < 1024 || port > 65535 {
		os.Exit(2)
	}
	for _, stream := range []*os.File{os.Stdin, os.Stdout, os.Stderr} {
		if syscall.SetHandleInformation(syscall.Handle(stream.Fd()), syscall.HANDLE_FLAG_INHERIT, 0) != nil {
			os.Exit(2)
		}
	}
	serve, err := net.ListenTCP("tcp4", &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1), Port: port})
	if err != nil {
		os.Exit(2)
	}
	defer serve.Close()
	go func() {
		for {
			p, err := serve.Accept()
			if err != nil {
				return
			}
			// Never send the parent any fake service/graph readiness.
			_ = p.SetReadDeadline(time.Now().Add(4 * time.Second))
			_, _ = io.Copy(io.Discard, p)
			_ = p.Close()
		}
	}()
	frame := ownerReadyFrame(uint32(os.Getpid()))
	if _, err = os.Stdout.Write(frame[:]); err != nil {
		os.Exit(2)
	}
	if _, err = io.Copy(io.Discard, os.Stdin); err != nil {
		os.Exit(2)
	}
	os.Exit(0)
}

func standardPeerTestListener(t *testing.T) *net.TCPListener {
	t.Helper()
	l, err := net.ListenTCP("tcp4", &net.TCPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	return l
}

func TestStandardOwnedTCPNativePeerVersusUnrelatedListener(t *testing.T) {
	sealed, testPin := testOwnedImage(t)
	available := standardPeerTestListener(t)
	port := uint16(available.Addr().(*net.TCPAddr).Port)
	if err := available.Close(); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Second)
	defer cancel()
	image, err := holdWorkerImage(ctx, sealed, testPin)
	if err != nil {
		t.Fatal(err)
	}
	owned, err := startPinnedWorker(ctx, image, []string{"-test.run=^TestStandardOwnedPeerChildFixture$", "--", strconv.Itoa(int(port))})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = owned.close() })
	captured := ownedWinPeer{owned.image, owned.process, owned.job}
	var client *net.TCPConn
	// The kernel table can lag TCP completion. Each separate attempt must
	// prove its own fresh socket; never reuse a proof from another socket.
	for i := 0; i < 8; i++ {
		client, err = dialOwnedStandardPeer(ctx, captured, port)
		if err == nil {
			break
		}
		time.Sleep(40 * time.Millisecond)
	}
	if err != nil {
		t.Fatal("actual child's connected half was not proved", err)
	}
	_ = client.Close()

	// An unrelated process (for this case the parent test process) opens
	// another reachable loopback listener. Byte-identical endpoint shape
	// cannot make it the captured child, and no request bytes are sent.
	unowned := standardPeerTestListener(t)
	_ = unowned.SetDeadline(time.Now().Add(5 * time.Second))
	unownedPort := uint16(unowned.Addr().(*net.TCPAddr).Port)
	if got, err := dialOwnedStandardPeer(ctx, captured, unownedPort); got != nil || !errors.Is(err, errOwnedStandardPeer) {
		t.Fatal("wrong owner accepted", got, err)
	}
	service, err := unowned.AcceptTCP()
	if err != nil {
		t.Fatal(err)
	}
	defer service.Close()
	_ = service.SetReadDeadline(time.Now().Add(2 * time.Second))
	b := make([]byte, 16)
	n, readErr := service.Read(b)
	var timer net.Error
	if n != 0 || readErr == nil || (errors.As(readErr, &timer) && timer.Timeout()) {
		t.Fatal("unproved connection transmitted bytes or stayed open", n, readErr)
	}
}
