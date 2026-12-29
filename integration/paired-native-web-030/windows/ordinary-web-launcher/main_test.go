package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestReviewedOrdinaryCommand(t *testing.T) {
	root := filepath.Join(t.TempDir(), "PAIR test")
	want := []string{
		filepath.Join(root, "product", "lib", "bin.js"), "--profile", "web",
		"--patch", filepath.Join(root, "product", "product.patch.yml"),
		"--patch", filepath.Join(root, "product", "pair-overlays", "10-engineering.patch.yml"),
		"--patch", filepath.Join(root, "product", "pair-overlays", "20-meeting.patch.yml"),
		"--no-open", "--host", "127.0.0.1", "--port", "0",
	}
	if got := webArgs(root); !reflect.DeepEqual(got, want) {
		t.Fatalf("unexpected Web command: %q", got)
	}
	profile := t.TempDir()
	got := childEnv(root, profile, []string{
		"Path=ordinary-tools", "Node_Options=ignored", "node_path=ignored",
		"dsh_home=ignored", "Pair_Rnd_Content_Root=ignored",
	})
	want = []string{"Path=ordinary-tools", "DSH_HOME=" + profile,
		"PAIR_RND_CONTENT_ROOT=" + filepath.Join(root, "product", "node_modules", "@deepseek-ai", "dsh-pair-skill-center", "content")}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("unexpected Web environment: %q", got)
	}
}

func TestAssetPinRejectsChangedBytes(t *testing.T) {
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "fixture.txt")
	pin := assetPin{"fixture.txt", 3, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}
	if err := os.WriteFile(path, []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := verifyAsset(root, pin); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("abd"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := verifyAsset(root, pin); err == nil {
		t.Fatal("accepted changed bytes")
	}
}
