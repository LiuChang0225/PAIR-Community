package ownerverifier

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

var a = strings.Repeat("a", 64)
var b = strings.Repeat("b", 64)

func example(t *testing.T) (ExternalExpectation, ManagedProfileEvidence) {
	t.Helper()
	base := t.TempDir()
	profile := filepath.Join(base, "profiles", "web")
	bundle := filepath.Join(profile, "node_modules", ".pnpm", "@pair+kb-standard@0.1.0", "node_modules", "@pair", "kb-standard")
	body := FilePin{2, a}
	launcher := SignedPEPin{body, b}
	e := ExternalExpectation{
		Platform: "win32-x64", Edition: "standard", Version: engineVersion, SourceTree: sourceTree,
		RunningLauncherPath: filepath.Join(base, "pair", "PAIR.exe"), Launcher: launcher,
		PayloadRoot: filepath.Join(base, "resources"), Engine: SignedPEPin{body, a},
		ReaderPythonPath: native + "docreader/runtime/python.exe",
		GraphConsolePath: native + "graph/neo4j/bin/neo4j.bat", GraphAdminPath: native + "graph/neo4j/bin/neo4j-admin.bat",
		ProfileDir: profile, BundleDirectory: bundle, CodeManifestSHA256: a,
		Files: make(map[string]FilePin),
	}
	for _, file := range []string{
		engineFile, standard + "LICENSE", standard + "config/config.yaml", standard + "migrations/sqlite/001.up.sql",
		standard + "jieba-dict/dict.utf8", native + "docreader/docreader-loopback.py", native + "docreader/reader-resources.json",
		e.ReaderPythonPath, e.GraphConsolePath, e.GraphAdminPath, native + "graph/java/bin/java.exe",
		native + "graph/neo4j/conf/user-logs.xml", native + "graph/neo4j/conf/server-logs.xml", native + "graph/apoc.jar",
		"dist/workbench/pair/knowledge-native/index.html", "dist/workbench/pair/wiki-native/workspace.json",
	} {
		e.Files[file] = body
	}
	return e, ManagedProfileEvidence{profileKind, profile, bundle, a, bundleVersion}
}

func TestPinnedVersionAndManagerBindingDoNotFallBack(t *testing.T) {
	e, current := example(t)
	if _, err := buildPlan(e, current); err != nil {
		t.Fatal(err)
	}
	for _, old := range []string{"0.9.0", "", "Lite"} {
		changed := e
		changed.Version = old
		if _, err := buildPlan(changed, current); !errors.Is(err, ErrReviewInvalid) {
			t.Fatal(err)
		}
	}
	for _, bad := range []ManagedProfileEvidence{
		{"copied-owner-token", current.ProfileDir, current.BundleDirectory, a, bundleVersion},
		{current.Kind, filepath.Dir(current.ProfileDir), current.BundleDirectory, a, bundleVersion},
		{current.Kind, current.ProfileDir, filepath.Join(t.TempDir(), "unmanaged"), a, bundleVersion},
		{current.Kind, current.ProfileDir, current.BundleDirectory, b, bundleVersion},
		{current.Kind, current.ProfileDir, current.BundleDirectory, a, "0.0.9"},
	} {
		if _, err := buildPlan(e, bad); !errors.Is(err, ErrProfile) {
			t.Fatalf("wrong profile accepted: %v", err)
		}
	}
	e.Engine = e.Launcher
	e.Engine.File.SHA256 = b
	if _, err := buildPlan(e, current); !errors.Is(err, ErrReviewInvalid) {
		t.Fatalf("engine mismatch: %v", err)
	}
}

func TestInventoryPinsAllFilesAndRejectsAliases(t *testing.T) {
	for _, bad := range []string{
		"../other.exe", "C:/other.exe", "file:alternate", "extra/NUL.txt", "extra/Microsoft . ", "Foo/../file",
		standard + "Config/other.yaml", standard + "config/config.yaml/under-file",
	} {
		e, current := example(t)
		e.Files[bad] = FilePin{1, b}
		if _, err := buildPlan(e, current); !errors.Is(err, ErrInventory) {
			t.Fatalf("%q: %v", bad, err)
		}
	}
	e, current := example(t)
	delete(e.Files, e.ReaderPythonPath)
	if _, err := buildPlan(e, current); !errors.Is(err, ErrInventory) {
		t.Fatal("a path substitute was accepted", err)
	}
	e, current = example(t)
	e.EmptyDirectories = []string{"extras", "extras/child"}
	if _, err := buildPlan(e, current); !errors.Is(err, ErrInventory) {
		t.Fatal("non-empty declared empty path accepted", err)
	}
	e, current = example(t)
	e.EmptyDirectories = []string{"extras"}
	p, err := buildPlan(e, current)
	if err != nil {
		t.Fatal(err)
	}
	delete(e.Files, engineFile) // plan owns an independent expected snapshot
	if p.review.Files[engineFile] != e.Engine.File {
		t.Fatal("stage mutated reviewed input snapshot")
	}

	w := newInventoryWalk(p)
	for k := range p.dirs {
		if err = w.directory(k); err != nil {
			t.Fatal(err)
		}
	}
	for k := range p.review.Files {
		if k == engineFile {
			continue
		}
		if _, err = w.file(k); err != nil {
			t.Fatal(err)
		}
	}
	if w.complete() {
		t.Fatal("missing declared engine was accepted")
	}
	if _, err = w.file("other"); !errors.Is(err, ErrInventory) {
		t.Fatal(err)
	}
	if err = w.directory("extra-directory"); !errors.Is(err, ErrInventory) {
		t.Fatal(err)
	}
	if _, err = w.file(engineFile); err != nil {
		t.Fatal(err)
	}
	if !w.complete() {
		t.Fatal("all reviewed paths should match")
	}
	if _, err = w.file(engineFile); !errors.Is(err, ErrInventory) {
		t.Fatal("duplicate path accepted", err)
	}
}

func TestReadsWholeExactFileBytes(t *testing.T) {
	sum := sha256.Sum256([]byte("abc"))
	pin := FilePin{3, hex.EncodeToString(sum[:])}
	buf := make([]byte, 2)
	if err := digestExact(context.Background(), strings.NewReader("abc"), pin, buf); err != nil {
		t.Fatal(err)
	}
	for _, s := range []string{"abb", "ab", "abcEXTRA"} {
		if err := digestExact(context.Background(), strings.NewReader(s), pin, buf); !errors.Is(err, ErrInventory) {
			t.Fatal(err)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := digestExact(ctx, strings.NewReader("abc"), pin, buf); !errors.Is(err, context.Canceled) {
		t.Fatal(err)
	}
}

func TestExplicitPublisherPinAndNonWindowsFailClosed(t *testing.T) {
	if err := publisherMatches(a, a); err != nil {
		t.Fatal(err)
	}
	for _, pin := range []string{"Publisher Ltd", b, "", strings.Repeat("0", 64)} {
		if err := publisherMatches(pin, a); !errors.Is(err, ErrPublisher) {
			t.Fatal(err)
		}
	}
	if _, err := Inspect(context.Background(), nil, ManagedProfileEvidence{}); !errors.Is(err, ErrReviewMissing) {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" || runtime.GOARCH != "amd64" {
		e, current := example(t)
		if r, err := Inspect(context.Background(), &e, current); !errors.Is(err, ErrUnsupported) || r.Kind != "" {
			t.Fatal(r, err)
		}
	}
}

func TestInstalledManifestMustNameExactManagedBundle(t *testing.T) {
	expected := []byte("{\"name\":\"@pair/kb-standard\",\"version\":\"0.1.0\",\"dsh\":{\"bundle\":{\"patch\":\"./cordis.patch.yml\"}}}")
	if !standardBundleManifest(expected) {
		t.Fatal("exact managed bundle was rejected")
	}
	for old, replacement := range map[string]string{
		"0.1.0": "0.0.9", "@pair/kb-standard": "@pair/fake-standard", "./cordis.patch.yml": "./another.patch.yml",
	} {
		if standardBundleManifest([]byte(strings.Replace(string(expected), old, replacement, 1))) {
			t.Fatalf("accepted alternate bundle %q", replacement)
		}
	}
}
