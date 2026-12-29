// Package ownerverifier inspects Windows Standard release bytes. It does not
// grant an owner capability, install anything, start a process or parse user
// review/approval from a file, IPC, argv or environment.
package ownerverifier

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"path"
	"path/filepath"
	"regexp"
	"strings"
)

const (
	profileKind   = "pair-kb-standard-managed-profile-metadata-only"
	bundleName    = "@pair/kb-standard"
	bundleVersion = "0.1.0"
	engineVersion = "0.9.1"
	sourceTree    = "52d378d421c0d0167f8e8a2ab998fa09e0b6ff01"
	native        = "native-knowledge/win32-x64/"
	standard      = native + "standard-091/"
	engineFile    = standard + "weknora-standard.exe"
)

var (
	ErrReviewMissing = errors.New("PAIR_KB_WIN_EXTERNAL_REVIEW_REQUIRED")
	ErrReviewInvalid = errors.New("PAIR_KB_WIN_EXTERNAL_REVIEW_INVALID")
	ErrUnsupported   = errors.New("PAIR_KB_WIN_VERIFIER_REQUIRES_WINDOWS_AMD64")
	ErrProfile       = errors.New("PAIR_KB_WIN_MANAGED_PROFILE_MISMATCH")
	ErrInventory     = errors.New("PAIR_KB_WIN_PAYLOAD_INVENTORY_MISMATCH")
	ErrPE            = errors.New("PAIR_KB_WIN_EXECUTABLE_IDENTITY_MISMATCH")
	ErrTrust         = errors.New("PAIR_KB_WIN_AUTHENTICODE_UNVERIFIED")
	ErrPublisher     = errors.New("PAIR_KB_WIN_PUBLISHER_NOT_APPROVED")
	hexSHA256        = regexp.MustCompile("^[0-9a-f]{64}$")
	// Same portable relative-path vocabulary as the current Standard
	// production descriptor; NTFS aliases/reserved names are checked below.
	relativeMember = regexp.MustCompile("^[A-Za-z0-9_.+@ -]+(/[A-Za-z0-9_.+@ -]+)*$")
)

type FilePin struct {
	Size   int64
	SHA256 string
}

type SignedPEPin struct {
	File                       FilePin // whole *post-signing* PE, not just the Authenticode-covered digest
	PublisherCertificateSHA256 string  // SHA-256 of the verified leaf DER, not a subject name
}

// ExternalExpectation is supplied by future trusted launcher code after a
// genuine outside release review. This type does not authenticate itself; it
// is deliberately not a wire format, downloadable manifest, or capability.
// The signed release version is bound by the reviewed exact PE hash; the PE
// need not contain a Windows VERSION resource. Approval is not inferred from
// a hash measured from the candidate.
type ExternalExpectation struct {
	Platform, Edition, Version, SourceTree             string
	RunningLauncherPath                                string
	Launcher                                           SignedPEPin
	PayloadRoot                                        string
	Engine                                             SignedPEPin
	Files                                              map[string]FilePin // full physical payload; includes Engine.File at engineFile
	EmptyDirectories                                   []string           // reviewed empty directories, not a wildcard
	ReaderPythonPath, GraphConsolePath, GraphAdminPath string             // exact paths from the review
	ProfileDir, BundleDirectory, CodeManifestSHA256    string
}

// ManagedProfileEvidence is a snapshot from the existing in-process native
// profile preflight plus the approved code-manifest digest from its caller.
// Keep it in that process; a JSON object from a plugin/profile is not provenance.
type ManagedProfileEvidence struct {
	Kind, ProfileDir, BundleDirectory, CodeManifestSHA256, BundleVersion string
}

// Inspection contains read-only facts, never enough to start an owner. It
// retains no file/trust handles, installed-source authority or grant. A future
// owner must protect the same files/profile through its lease and launch.
type Inspection struct {
	Kind, StandardVersion, PatchedSourceTree       string
	PayloadFiles                                   int
	EngineSHA256, LauncherSHA256                   string
	EnginePublisherSHA256, LauncherPublisherSHA256 string
}

type plan struct {
	review ExternalExpectation
	dirs   map[string]bool
}

func digest(s string) bool {
	return hexSHA256.MatchString(s) && strings.Trim(s, "0") != ""
}

func validFile(pin FilePin) bool {
	return pin.Size >= 0 && pin.Size < 1<<62 && digest(pin.SHA256)
}

func validPEPin(pin SignedPEPin) bool {
	return validFile(pin.File) && pin.File.Size > 0 && digest(pin.PublisherCertificateSHA256)
}

func member(s string) bool {
	if !relativeMember.MatchString(s) {
		return false
	}
	for _, part := range strings.Split(s, "/") {
		if part == "." || part == ".." || strings.TrimRight(part, ". ") != part {
			return false
		}
		device, _, _ := strings.Cut(strings.ToUpper(part), ".")
		switch strings.TrimRight(device, " ") {
		case "CON", "PRN", "AUX", "NUL", "COM0", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
			"LPT0", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9":
			return false
		}
	}
	return true
}

func sameOrBeneath(child, root string) bool {
	rel, err := filepath.Rel(root, child)
	return err == nil && !filepath.IsAbs(rel) && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func managedBinding(e ExternalExpectation, current ManagedProfileEvidence) error {
	for _, p := range []string{e.ProfileDir, e.BundleDirectory, e.PayloadRoot, e.RunningLauncherPath} {
		if !filepath.IsAbs(p) || filepath.Clean(p) != p || p == filepath.VolumeName(p)+string(filepath.Separator) {
			return ErrProfile
		}
	}
	if current.Kind != profileKind || current.BundleVersion != bundleVersion || current.ProfileDir != e.ProfileDir || current.BundleDirectory != e.BundleDirectory ||
		!digest(e.CodeManifestSHA256) || current.CodeManifestSHA256 != e.CodeManifestSHA256 {
		return ErrProfile
	}
	modules := filepath.Join(e.ProfileDir, "node_modules")
	if modules == e.BundleDirectory || !sameOrBeneath(e.BundleDirectory, modules) || sameOrBeneath(e.RunningLauncherPath, e.ProfileDir) || sameOrBeneath(e.RunningLauncherPath, e.PayloadRoot) ||
		sameOrBeneath(e.ProfileDir, e.PayloadRoot) || sameOrBeneath(e.PayloadRoot, e.ProfileDir) {
		return ErrProfile
	}
	return nil
}

func buildPlan(e ExternalExpectation, current ManagedProfileEvidence) (plan, error) {
	if e.Platform != "win32-x64" || e.Edition != "standard" || e.Version != engineVersion || e.SourceTree != sourceTree ||
		!validPEPin(e.Engine) || !validPEPin(e.Launcher) || e.Engine.File != e.Files[engineFile] {
		return plan{}, ErrReviewInvalid
	}
	if err := managedBinding(e, current); err != nil {
		return plan{}, err
	}
	canonical := make(map[string]string)
	dirs := map[string]bool{".": true}
	files := make(map[string]FilePin, len(e.Files))
	add := func(part string) bool {
		fold := strings.ToLower(part)
		if seen := canonical[fold]; seen != "" && seen != part {
			return false
		}
		canonical[fold] = part
		return true
	}
	addAncestors := func(part string) bool {
		for p := path.Dir(part); p != "."; p = path.Dir(p) {
			if !add(p) {
				return false
			}
			dirs[p] = true
		}
		return true
	}
	var migration, dictionary bool
	for name, pin := range e.Files {
		if !member(name) || !validFile(pin) || !add(name) || !addAncestors(name) {
			return plan{}, ErrInventory
		}
		migration = migration || strings.HasPrefix(name, standard+"migrations/sqlite/")
		dictionary = dictionary || strings.HasPrefix(name, standard+"jieba-dict/")
		files[name] = pin
	}
	empty := map[string]bool{}
	for _, name := range e.EmptyDirectories {
		if !member(name) || !add(name) || dirs[name] || !addAncestors(name) {
			return plan{}, ErrInventory
		}
		empty[name], dirs[name] = true, true
	}
	for d := range dirs {
		for p := path.Dir(d); p != "."; p = path.Dir(p) {
			if empty[p] {
				return plan{}, ErrInventory
			}
		}
	}
	for name := range files {
		if dirs[name] {
			return plan{}, ErrInventory
		}
	}
	if !migration || !dictionary {
		return plan{}, ErrInventory
	}
	for _, name := range []string{
		standard + "LICENSE", standard + "config/config.yaml",
		native + "docreader/docreader-loopback.py", native + "docreader/reader-resources.json",
		native + "graph/java/bin/java.exe", native + "graph/apoc.jar",
		native + "graph/neo4j/conf/user-logs.xml", native + "graph/neo4j/conf/server-logs.xml",
		"dist/workbench/pair/knowledge-native/index.html", "dist/workbench/pair/wiki-native/workspace.json",
	} {
		if _, ok := files[name]; !ok {
			return plan{}, ErrInventory
		}
	}
	for _, input := range []struct{ name, root string }{
		{e.ReaderPythonPath, native + "docreader/runtime/"},
		{e.GraphConsolePath, native + "graph/neo4j/bin/"},
		{e.GraphAdminPath, native + "graph/neo4j/bin/"},
	} {
		if _, ok := files[input.name]; !ok || !strings.HasPrefix(input.name, input.root) || input.name == input.root {
			return plan{}, ErrInventory
		}
	}
	if !strings.HasSuffix(strings.ToLower(e.ReaderPythonPath), ".exe") || e.GraphConsolePath == e.GraphAdminPath {
		return plan{}, ErrInventory
	}
	// Snapshot the trusted expected table so the scan never rereads it from the
	// candidate. Do not mutate caller input or read review files on disk.
	e.Files = files
	e.EmptyDirectories = nil
	return plan{e, dirs}, nil
}

// Inspect checks the current Windows executable, full payload and exact
// publisher with the real Windows policy. There is no signature fallback and
// no dev/test trust injection here. Even on success this returns metadata
// only; the later in-process Windows owner admission is deliberately absent.
func Inspect(ctx context.Context, expected *ExternalExpectation, current ManagedProfileEvidence) (Inspection, error) {
	if expected == nil {
		return Inspection{}, ErrReviewMissing
	}
	if err := ctx.Err(); err != nil {
		return Inspection{}, err
	}
	return inspectPlatform(ctx, *expected, current)
}

func publisherMatches(required, actual string) error {
	if !digest(required) || actual != required {
		return ErrPublisher
	}
	return nil
}

type inventoryWalk struct {
	p           plan
	dirs, files map[string]bool
}

func newInventoryWalk(p plan) inventoryWalk {
	return inventoryWalk{p, map[string]bool{}, map[string]bool{}}
}

func (w *inventoryWalk) directory(key string) error {
	if !w.p.dirs[key] || w.dirs[key] {
		return ErrInventory
	}
	w.dirs[key] = true
	return nil
}

func (w *inventoryWalk) file(key string) (FilePin, error) {
	pin, ok := w.p.review.Files[key]
	if !member(key) || !ok || w.files[key] {
		return FilePin{}, ErrInventory
	}
	w.files[key] = true
	return pin, nil
}

func (w *inventoryWalk) complete() bool {
	return len(w.files) == len(w.p.review.Files) && len(w.dirs) == len(w.p.dirs)
}

func digestExact(ctx context.Context, r io.Reader, pin FilePin, buf []byte) error {
	if !validFile(pin) {
		return ErrInventory
	}
	h := sha256.New()
	read := io.LimitReader(r, pin.Size+1)
	var total int64
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		n, err := read.Read(buf)
		if n > 0 {
			total += int64(n)
			_, _ = h.Write(buf[:n])
		}
		if err == io.EOF {
			break
		}
		if err != nil || n == 0 {
			return ErrInventory
		}
	}
	if total != pin.Size || hex.EncodeToString(h.Sum(nil)) != pin.SHA256 {
		return ErrInventory
	}
	return nil
}

func standardBundleManifest(raw []byte) bool {
	var m struct {
		Name, Version string
		DSH           struct {
			Bundle struct{ Patch string }
		}
	}
	return json.Unmarshal(raw, &m) == nil && m.Name == bundleName && m.Version == bundleVersion &&
		m.DSH.Bundle.Patch == "./cordis.patch.yml"
}
