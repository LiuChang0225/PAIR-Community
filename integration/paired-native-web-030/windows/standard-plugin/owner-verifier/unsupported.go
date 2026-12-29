//go:build !windows || !amd64

package ownerverifier

import "context"

// No source-only / non-Windows path may report Authenticode evidence.
func inspectPlatform(context.Context, ExternalExpectation, ManagedProfileEvidence) (Inspection, error) {
	return Inspection{}, ErrUnsupported
}
