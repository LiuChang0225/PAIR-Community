// Ordinary local PAIR Web launcher, independently of the Standard engine.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	nodePath     = "runtime/node.exe"
	productCLI   = "product/lib/bin.js"
	basePatch    = "product/product.patch.yml"
	skillPatch   = "product/pair-overlays/10-engineering.patch.yml"
	meetingPatch = "product/pair-overlays/20-meeting.patch.yml"
	engineering  = "product/node_modules/@deepseek-ai/dsh-pair-skill-center/content"
)

type assetPin struct {
	path   string
	bytes  int64
	digest string
}

// Fixed start files from the 63f4cb14… Win64 product tree and the official
// Node 24.22.3 win-x64 ZIP. Not a substitute for checking the whole ZIP.
var startPins = []assetPin{
	{nodePath, 93944648, "86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6"},
	{"product/package.json", 6657, "3b82ff3af29ff1745456fd2cc3e66ebf95d7c98fc9600682ec568e800ff40188"},
	{productCLI, 1182, "d35e3bd512c438ff509e4b0d0a39fc63d07076d340ea9d6a2a848c3a7c7e74ce"},
	{basePatch, 206, "373c6b8f075ded2db747dda88d9f0bb3aadeb6df940ec80f46e5f05031ea2dc0"},
	{skillPatch, 216, "c46e5ef498851d71c6cb6a6b063e031a33bc81e07d8760753fab79478de18625"},
	{meetingPatch, 790, "1081601541c197833a6218f904b15c28a1be998205e47c48f70f3af5aab0fb01"},
	{engineering + "/catalog.json", 17319, "972b0b1588340efb4c4b15002dd4b1b66f56c2f280603e8d975c6e5c3a1f6ecb"},
}

func inside(root, rel string) string { return filepath.Join(root, filepath.FromSlash(rel)) }

func samePath(a, b string) bool {
	if runtime.GOOS == "windows" {
		return strings.EqualFold(a, b)
	}
	return a == b
}

func physical(path string) (os.FileInfo, error) {
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil || !samePath(resolved, path) {
		return nil, errors.New("not a physical path")
	}
	return os.Lstat(path)
}

func verifyAsset(root string, pin assetPin) error {
	path := inside(root, pin.path)
	mismatch := fmt.Errorf("approved startup file missing or changed: %s", pin.path)
	fi, err := physical(path)
	if err != nil || !fi.Mode().IsRegular() || fi.Size() != pin.bytes {
		return mismatch
	}
	f, err := os.Open(path)
	if err != nil {
		return mismatch
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !os.SameFile(fi, opened) {
		return mismatch
	}
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, pin.bytes+1))
	if err != nil || n != pin.bytes || hex.EncodeToString(h.Sum(nil)) != pin.digest {
		return mismatch
	}
	after, err := physical(path)
	if err != nil || !os.SameFile(fi, after) || fi.ModTime() != after.ModTime() {
		return mismatch
	}
	return nil
}

func localAbsolute(path string) bool {
	volume := filepath.VolumeName(path)
	return len(volume) == 2 && volume[1] == ':' && filepath.IsAbs(path)
}

func contains(parent, child string) bool {
	rel, err := filepath.Rel(parent, child)
	return err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func webArgs(root string) []string {
	return []string{
		inside(root, productCLI), "--profile", "web",
		"--patch", inside(root, basePatch),
		"--patch", inside(root, skillPatch),
		"--patch", inside(root, meetingPatch),
		"--no-open", "--host", "127.0.0.1", "--port", "0",
	}
}

func childEnv(root, profile string, inherited []string) []string {
	env := make([]string, 0, len(inherited)+2)
	for _, entry := range inherited {
		key, _, _ := strings.Cut(entry, "=")
		switch strings.ToUpper(key) {
		case "NODE_OPTIONS", "NODE_PATH", "DSH_HOME", "PAIR_RND_CONTENT_ROOT":
			continue
		}
		env = append(env, entry)
	}
	return append(env, "DSH_HOME="+profile, "PAIR_RND_CONTENT_ROOT="+inside(root, engineering))
}

func run() (int, error) {
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" || len(os.Args) != 1 {
		return 64, errors.New("start the fixed Windows x64 PAIR Web entry without arguments")
	}
	exe, err := os.Executable()
	if err != nil || !localAbsolute(exe) {
		return 78, errors.New("launch from the extracted local PAIR package")
	}
	if fi, err := physical(exe); err != nil || !fi.Mode().IsRegular() {
		return 78, errors.New("launch from the extracted local PAIR package")
	}
	root := filepath.Dir(exe)
	profile := os.Getenv("DSH_HOME")
	if !localAbsolute(profile) || filepath.Clean(profile) != profile || contains(root, profile) || contains(profile, root) {
		return 64, errors.New("set DSH_HOME to an explicit separate local profile directory")
	}
	if fi, err := physical(profile); err != nil || !fi.IsDir() {
		return 64, errors.New("create the explicit profile directory first")
	}
	for _, pin := range startPins {
		if err := verifyAsset(root, pin); err != nil {
			return 78, err
		}
	}

	cmd := exec.Command(inside(root, nodePath), webArgs(root)...)
	cmd.Dir = root
	cmd.Env = childEnv(root, profile, os.Environ())
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	// Both processes share the original console. Ctrl+C reaches native Node;
	// the launcher waits for its normal exit rather than sending a second signal.
	interrupts := make(chan os.Signal, 1)
	signal.Notify(interrupts, os.Interrupt)
	defer signal.Stop(interrupts)
	if err := cmd.Run(); err != nil {
		var status *exec.ExitError
		if errors.As(err, &status) && status.ExitCode() > 0 {
			return status.ExitCode(), nil
		}
		return 1, errors.New("bundled PAIR Web did not start or exit normally")
	}
	return 0, nil
}

func main() {
	code, err := run()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
	}
	os.Exit(code)
}
