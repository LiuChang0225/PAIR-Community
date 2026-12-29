//go:build windows && amd64

package ownerverifier

import "unsafe"

// Compile-time checks against the local AMD64 UCRT wintrust.h/wincrypt.h.
// This is not a real WinVerifyTrust call or a signing test.
var _ [unsafe.Sizeof(trustData{}) - 80]byte
var _ [80 - unsafe.Sizeof(trustData{})]byte
var _ [unsafe.Sizeof(trustFile{}) - 32]byte
var _ [32 - unsafe.Sizeof(trustFile{})]byte
var _ [unsafe.Offsetof(trustData{}.state) - 56]byte
var _ [56 - unsafe.Offsetof(trustData{}.state)]byte
var _ [unsafe.Offsetof(trustData{}.flags) - 72]byte
var _ [72 - unsafe.Offsetof(trustData{}.flags)]byte
var _ [unsafe.Offsetof(providerCertPrefix{}.cert) - 8]byte
var _ [8 - unsafe.Offsetof(providerCertPrefix{}.cert)]byte
var _ [unsafe.Offsetof(certContextPrefix{}.size) - 16]byte
var _ [16 - unsafe.Offsetof(certContextPrefix{}.size)]byte
