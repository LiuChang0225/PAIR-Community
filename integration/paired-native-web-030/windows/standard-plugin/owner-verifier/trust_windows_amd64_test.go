//go:build windows && amd64

package ownerverifier

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"testing"
)

// Compiled here, not executed here. On a genuine Windows test host, this
// negative case reads its own test PE with its exact hash but a deliberately
// non-approved fingerprint, and must not report Authenticode evidence. It
// needs no signing certificate and starts no child, app, or Windows service.
func TestCurrentTestImageCannotSelfApprove(t *testing.T) {
	n, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	f, id, err := openLocal(n, false, true)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	size := fileSize(id)
	sum := sha256.New()
	if _, err = io.Copy(sum, io.NewSectionReader(f, 0, size)); err != nil {
		t.Fatal(err)
	}
	pin := SignedPEPin{FilePin{size, hex.EncodeToString(sum.Sum(nil))}, a}
	pub, err := inspectSignedFile(context.Background(), f, id, pin)
	if pub != "" || (!errors.Is(err, ErrTrust) && !errors.Is(err, ErrPublisher)) {
		t.Fatalf("manifest/hash input was not refused: %q %v", pub, err)
	}
}
