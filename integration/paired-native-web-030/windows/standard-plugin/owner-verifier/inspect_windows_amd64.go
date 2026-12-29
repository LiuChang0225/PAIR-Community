//go:build windows && amd64

package ownerverifier

import (
	"context"
	"crypto/sha256"
	"crypto/x509"
	"debug/pe"
	"encoding/hex"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"
)

// kernel32.dll is already loaded by the Windows/Go loader. Load any further
// module with the Windows System32 search flag, never relative to the app.
var kernel = syscall.NewLazyDLL("kernel32.dll")
var getDriveType = kernel.NewProc("GetDriveTypeW")
var getFinalPath = kernel.NewProc("GetFinalPathNameByHandleW")
var loadDLL = kernel.NewProc("LoadLibraryExW")

func nativeLocalPath(path string) bool {
	volume := filepath.VolumeName(path)
	if len(volume) != 2 || volume[1] != ':' || !filepath.IsAbs(path) || filepath.Clean(path) != path {
		return false
	}
	drive, err := syscall.UTF16PtrFromString(volume + string(filepath.Separator))
	if err != nil {
		return false
	}
	d, _, _ := getDriveType.Call(uintptr(unsafe.Pointer(drive)))
	return d == 3 // local DRIVE_FIXED; UNC and mapped remote drives are not input locations
}

func nativePathOf(h syscall.Handle) (string, error) {
	buf := make([]uint16, 32768)
	n, _, _ := getFinalPath.Call(uintptr(h), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), 0)
	prefix := string([]byte{92, 92, 63, 92}) // normalized DOS volume prefix
	if n == 0 || n >= uintptr(len(buf)) {
		return "", ErrInventory
	}
	s := syscall.UTF16ToString(buf[:n])
	if !strings.HasPrefix(s, prefix) {
		return "", ErrInventory
	}
	return strings.TrimPrefix(s, prefix), nil
}

func openLocal(path string, directory, oneLink bool) (*os.File, syscall.ByHandleFileInformation, error) {
	var info syscall.ByHandleFileInformation
	if !nativeLocalPath(path) {
		return nil, info, ErrInventory
	}
	wide, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return nil, info, ErrInventory
	}
	flags := uint32(syscall.FILE_FLAG_OPEN_REPARSE_POINT)
	if directory {
		flags |= syscall.FILE_FLAG_BACKUP_SEMANTICS
	}
	// No write/delete sharing and not inheritable. Opening a package for
	// inspection never makes its files writable or changes a security policy.
	h, err := syscall.CreateFile(wide, syscall.GENERIC_READ, syscall.FILE_SHARE_READ, nil,
		syscall.OPEN_EXISTING, flags, 0)
	if err != nil {
		return nil, info, ErrInventory
	}
	fail := func() (*os.File, syscall.ByHandleFileInformation, error) {
		_ = syscall.CloseHandle(h)
		return nil, info, ErrInventory
	}
	if err := syscall.GetFileInformationByHandle(h, &info); err != nil {
		return fail()
	}
	kind, err := syscall.GetFileType(h)
	if err != nil || kind != 1 || info.FileAttributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 ||
		(info.FileAttributes&syscall.FILE_ATTRIBUTE_DIRECTORY != 0) != directory ||
		(!directory && oneLink && info.NumberOfLinks != 1) {
		return fail()
	}
	actual, err := nativePathOf(h)
	if err != nil || actual != path {
		return fail()
	}
	return os.NewFile(uintptr(h), path), info, nil
}

func fileSize(info syscall.ByHandleFileInformation) int64 {
	return int64(info.FileSizeHigh)<<32 | int64(info.FileSizeLow)
}

func sameFile(a, b syscall.ByHandleFileInformation) bool {
	return a.FileAttributes == b.FileAttributes && a.CreationTime == b.CreationTime &&
		a.LastWriteTime == b.LastWriteTime && a.VolumeSerialNumber == b.VolumeSerialNumber &&
		a.FileIndexHigh == b.FileIndexHigh && a.FileIndexLow == b.FileIndexLow &&
		a.FileSizeHigh == b.FileSizeHigh && a.FileSizeLow == b.FileSizeLow && a.NumberOfLinks == b.NumberOfLinks
}

func stable(f *os.File, initial syscall.ByHandleFileInformation) bool {
	var now syscall.ByHandleFileInformation
	if syscall.GetFileInformationByHandle(syscall.Handle(f.Fd()), &now) != nil || !sameFile(initial, now) {
		return false
	}
	name, err := nativePathOf(syscall.Handle(f.Fd()))
	return err == nil && name == f.Name()
}

func digestHandle(ctx context.Context, f *os.File, info syscall.ByHandleFileInformation, pin FilePin, buf []byte) error {
	if fileSize(info) != pin.Size {
		return ErrInventory
	}
	if err := digestExact(ctx, io.NewSectionReader(f, 0, pin.Size+1), pin, buf); err != nil {
		return err
	}
	if !stable(f, info) {
		return ErrInventory
	}
	return nil
}

func readPE(f *os.File, size int64) error {
	img, err := pe.NewFile(io.NewSectionReader(f, 0, size))
	if err != nil {
		return ErrPE
	}
	defer img.Close()
	header, pePlus := img.OptionalHeader.(*pe.OptionalHeader64)
	if !pePlus || header.AddressOfEntryPoint == 0 || img.Machine != pe.IMAGE_FILE_MACHINE_AMD64 ||
		img.Characteristics&pe.IMAGE_FILE_EXECUTABLE_IMAGE == 0 || img.Characteristics&pe.IMAGE_FILE_DLL != 0 {
		return ErrPE
	}
	// Require an embedded signature candidate, not a trust exception or
	// catalog-only acceptance for this independently pinned PAIR PE.
	const cert = 4
	if header.NumberOfRvaAndSizes <= cert {
		return ErrTrust
	}
	v := header.DataDirectory[cert]
	if v.VirtualAddress == 0 || v.Size == 0 || int64(v.VirtualAddress)+int64(v.Size) > size {
		return ErrTrust
	}
	return nil
}

// The DWORDs and the Win64 pointer-sized union mirror the legacy fixed prefix
// of WINTRUST_DATA as defined by this target's checked UCRT SDK.
type trustFile struct {
	cb      uint32
	path    *uint16
	handle  syscall.Handle
	subject uintptr
}
type trustData struct {
	cb                     uint32
	callback, sip          uintptr
	ui, revocation, choice uint32
	file                   *trustFile
	stateAction            uint32
	state                  syscall.Handle
	url                    *uint16
	flags, context         uint32
}
type providerCertPrefix struct {
	cb   uint32
	cert *certContextPrefix
}
type certContextPrefix struct {
	encoding uint32
	der      *byte
	size     uint32
}

var genericVerify = syscall.GUID{
	Data1: 0x00aac56b, Data2: 0xcd44, Data3: 0x11d0,
	Data4: [8]byte{0x8c, 0xc2, 0, 0xc0, 0x4f, 0xc2, 0x95, 0xee},
}

func trustFailure(status uintptr) error {
	return fmt.Errorf("%w (Windows policy 0x%08x)", ErrTrust, uint32(status))
}

func verifyEmbeddedPublisher(ctx context.Context, f *os.File, expected string) (result string, fail error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	name, _ := syscall.UTF16PtrFromString("wintrust.dll")
	h, _, _ := loadDLL.Call(uintptr(unsafe.Pointer(name)), 0, 0x00000800) // LOAD_LIBRARY_SEARCH_SYSTEM32
	if h == 0 {
		return "", ErrTrust
	}
	defer syscall.FreeLibrary(syscall.Handle(h))
	find := func(proc string) uintptr {
		addr, _ := syscall.GetProcAddress(syscall.Handle(h), proc)
		return addr
	}
	verify := find("WinVerifyTrust")
	provider := find("WTHelperProvDataFromStateData")
	signer := find("WTHelperGetProvSignerFromChain")
	certificate := find("WTHelperGetProvCertFromChain")
	if verify == 0 || provider == 0 || signer == 0 || certificate == 0 {
		return "", ErrTrust
	}
	wide, err := syscall.UTF16PtrFromString(f.Name())
	if err != nil {
		return "", ErrTrust
	}
	fi := trustFile{cb: uint32(unsafe.Sizeof(trustFile{})), path: wide, handle: syscall.Handle(f.Fd())}
	data := trustData{cb: uint32(unsafe.Sizeof(trustData{})), ui: 2, /* WTD_UI_NONE */
		revocation: 1 /* WTD_REVOKE_WHOLECHAIN */, choice: 1 /* WTD_CHOICE_FILE */, file: &fi,
		stateAction: 1 /* WTD_STATEACTION_VERIFY */, flags: 0x1000 | 0x80 /* CACHE_ONLY_URL_RETRIEVAL | REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT */}
	status, _, _ := syscall.SyscallN(verify, ^uintptr(0), uintptr(unsafe.Pointer(&genericVerify)), uintptr(unsafe.Pointer(&data)))
	defer func() {
		if data.state != 0 {
			data.stateAction = 2 // WTD_STATEACTION_CLOSE
			rc, _, _ := syscall.SyscallN(verify, ^uintptr(0), uintptr(unsafe.Pointer(&genericVerify)), uintptr(unsafe.Pointer(&data)))
			if fail == nil && uint32(rc) != 0 {
				result, fail = "", trustFailure(rc)
			}
		}
		runtime.KeepAlive(wide)
		runtime.KeepAlive(fi)
		runtime.KeepAlive(f)
	}()
	if uint32(status) != 0 {
		return "", trustFailure(status)
	} // LONG, not HRESULT success semantics
	if data.state == 0 {
		return "", ErrTrust
	}
	ps, _, _ := syscall.SyscallN(provider, uintptr(data.state))
	if ps == 0 {
		return "", ErrTrust
	}
	sg, _, _ := syscall.SyscallN(signer, ps, 0, 0, 0) // verified primary signer, never a countersigner or arbitrary alternate
	if sg == 0 {
		return "", ErrTrust
	}
	certWord, _, _ := syscall.SyscallN(certificate, sg, 0)
	if certWord == 0 {
		return "", ErrTrust
	}
	// The helper returns an OS-owned address valid until trust-state close.
	// Read the native pointer word, never retain it or read after close.
	c := *(**providerCertPrefix)(unsafe.Pointer(&certWord))
	if c.cb < uint32(unsafe.Sizeof(providerCertPrefix{})) || c.cert == nil ||
		c.cert.der == nil || c.cert.size == 0 || c.cert.size > 128*1024 {
		return "", ErrTrust
	}
	der := append([]byte(nil), unsafe.Slice(c.cert.der, int(c.cert.size))...)
	out := sha256.Sum256(der)
	actual := hex.EncodeToString(out[:])
	if err = publisherMatches(expected, actual); err != nil {
		return "", err
	}
	parsed, err := x509.ParseCertificate(der)
	if err != nil {
		return "", ErrTrust
	}
	for _, usage := range parsed.ExtKeyUsage {
		if usage == x509.ExtKeyUsageCodeSigning {
			return actual, ctx.Err()
		}
	}
	return "", ErrPublisher
}

func inspectSignedFile(ctx context.Context, f *os.File, initial syscall.ByHandleFileInformation, pin SignedPEPin) (string, error) {
	if err := digestHandle(ctx, f, initial, pin.File, make([]byte, 256*1024)); err != nil {
		return "", err
	}
	if err := readPE(f, pin.File.Size); err != nil {
		return "", err
	}
	got, err := verifyEmbeddedPublisher(ctx, f, pin.PublisherCertificateSHA256)
	if err != nil {
		return "", err
	}
	if !stable(f, initial) {
		return "", ErrPE
	}
	return got, nil
}

func checkCurrentProfile(ctx context.Context, e ExternalExpectation) error {
	for _, p := range []string{e.ProfileDir, e.BundleDirectory} {
		d, _, err := openLocal(p, true, false)
		if err != nil {
			return ErrProfile
		}
		if err = d.Close(); err != nil {
			return ErrProfile
		}
	}
	// JS preflight already checked the exact code files; re-bind the observed
	// physical manifest, without treating PNPM file hardlinks as authority.
	f, id, err := openLocal(filepath.Join(e.BundleDirectory, "package.json"), false, false)
	if err != nil {
		return ErrProfile
	}
	defer f.Close()
	if fileSize(id) < 1 || fileSize(id) > 1<<20 {
		return ErrProfile
	}
	if err = digestHandle(ctx, f, id, FilePin{fileSize(id), e.CodeManifestSHA256}, make([]byte, 4096)); err != nil {
		return ErrProfile
	}
	raw, err := io.ReadAll(io.NewSectionReader(f, 0, fileSize(id)))
	if err != nil || !stable(f, id) || !standardBundleManifest(raw) {
		return ErrProfile
	}
	return nil
}

func scanPayload(ctx context.Context, p plan) (string, error) {
	walk := newInventoryWalk(p)
	buf := make([]byte, 256*1024)
	owner := ""
	var visit func(string, string) error
	visit = func(physical, relative string) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		d, id, err := openLocal(physical, true, false)
		if err != nil {
			return err
		}
		defer d.Close()
		if err := walk.directory(relative); err != nil {
			return err
		}
		entries, err := d.ReadDir(-1)
		if err != nil {
			return ErrInventory
		}
		for _, item := range entries {
			key := item.Name()
			if relative != "." {
				key = relative + "/" + key
			}
			if !member(key) || item.Type()&os.ModeSymlink != 0 {
				return ErrInventory
			}
			target := filepath.Join(physical, item.Name())
			if item.IsDir() {
				if err = visit(target, key); err != nil {
					return err
				}
				continue
			}
			expected, err := walk.file(key)
			if err != nil {
				return err
			}
			f, initial, err := openLocal(target, false, true)
			if err != nil {
				return err
			}
			if key == engineFile {
				owner, err = inspectSignedFile(ctx, f, initial, p.review.Engine)
			} else {
				err = digestHandle(ctx, f, initial, expected, buf)
			}
			closeErr := f.Close()
			if err != nil {
				return err
			}
			if closeErr != nil {
				return ErrInventory
			}
		}
		if !stable(d, id) {
			return ErrInventory
		}
		return nil
	}
	if err := visit(p.review.PayloadRoot, "."); err != nil {
		return "", err
	}
	if !walk.complete() || owner == "" {
		return "", ErrInventory
	}
	return owner, nil
}

func inspectPlatform(ctx context.Context, e ExternalExpectation, current ManagedProfileEvidence) (Inspection, error) {
	p, err := buildPlan(e, current)
	if err != nil {
		return Inspection{}, err
	}
	self, err := os.Executable()
	if err != nil || self != p.review.RunningLauncherPath {
		return Inspection{}, ErrPE
	}
	launcher, id, err := openLocal(self, false, true)
	if err != nil {
		return Inspection{}, err
	}
	defer launcher.Close()
	pub, err := inspectSignedFile(ctx, launcher, id, p.review.Launcher)
	if err != nil {
		return Inspection{}, err
	}
	if err = checkCurrentProfile(ctx, p.review); err != nil {
		return Inspection{}, err
	}
	enginePub, err := scanPayload(ctx, p)
	if err != nil {
		return Inspection{}, err
	}
	if !stable(launcher, id) {
		return Inspection{}, ErrPE
	}
	if err = checkCurrentProfile(ctx, p.review); err != nil {
		return Inspection{}, err
	}
	if err = ctx.Err(); err != nil {
		return Inspection{}, err
	}
	return Inspection{
		Kind:            "pair-kb-win-reviewed-file-inspection-only",
		StandardVersion: p.review.Version, PatchedSourceTree: p.review.SourceTree, PayloadFiles: len(p.review.Files),
		EngineSHA256: p.review.Engine.File.SHA256, LauncherSHA256: p.review.Launcher.File.SHA256,
		EnginePublisherSHA256: enginePub, LauncherPublisherSHA256: pub,
	}, nil
}
