// Diagnostic ONLY: actual x64 WinSDK layout and native reference call.
// Never built into or called by PAIR's runtime. Fresh hosted CI fixtures only.
// Win32: https://learn.microsoft.com/windows/win32/api/winbase/ns-winbase-file_rename_info
// Native: https://learn.microsoft.com/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_file_rename_information
// User-mode API: https://learn.microsoft.com/windows-hardware/drivers/ddi/ntifs/nf-ntifs-ntsetinformationfile
#define NOMINMAX
#define _WIN32_WINNT 0x0A00
#define WINVER 0x0A00
#include <windows.h>
#include <winternl.h>
#include <cstddef>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>
#include <stdexcept>

static_assert(sizeof(void*) == 8 && sizeof(WCHAR) == 2);
static_assert(sizeof(FILE_RENAME_INFO) == 24);
static_assert(offsetof(FILE_RENAME_INFO, RootDirectory) == 8);
static_assert(offsetof(FILE_RENAME_INFO, FileNameLength) == 16);
static_assert(offsetof(FILE_RENAME_INFO, FileName) == 20);
static_assert(sizeof(FILE_ID_INFO) == 24 && sizeof(IO_STATUS_BLOCK) == 16);

const std::wstring comparison = LR"(C:\PAIR-QA\publication-diagnostic\comparison)";
const std::wstring prefix = comparison + L"\\sdk-";
const std::wstring leaf = L"target.jsonl";
const char payload[] = "synthetic staged contents";
using NtSetInfo = NTSTATUS (NTAPI*)(HANDLE, PIO_STATUS_BLOCK, PVOID, ULONG, FILE_INFORMATION_CLASS);

static void require(bool ok, const char* label) {
    if (!ok) throw std::runtime_error(label);
}
static std::wstring extended(const std::wstring& p) { return LR"(\\?\)" + p; }

struct Handles {
    std::vector<HANDLE> owned;
    HANDLE take(HANDLE h) {
        require(h != INVALID_HANDLE_VALUE && h != nullptr, "native-open");
        owned.push_back(h);
        return h;
    }
    bool close() {
        bool ok = true;
        while (!owned.empty()) {
            if (!CloseHandle(owned.back())) ok = false;
            owned.pop_back();
        }
        return ok;
    }
    ~Handles() { close(); }
};

static FILE_ID_INFO identity(HANDLE h) {
    FILE_ID_INFO id{};
    require(GetFileInformationByHandleEx(h, FileIdInfo, &id, sizeof(id)), "native-file-id");
    require(id.VolumeSerialNumber != 0, "zero-volume");
    return id;
}
static bool sameId(const FILE_ID_INFO& a, const FILE_ID_INFO& b) {
    return a.VolumeSerialNumber == b.VolumeSerialNumber &&
        std::memcmp(a.FileId.Identifier, b.FileId.Identifier, 16) == 0;
}
static std::wstring finalName(HANDLE h) {
    wchar_t buf[32768]{};
    DWORD len = GetFinalPathNameByHandleW(h, buf, 32768, 0);
    require(len && len < 32768, "final-name");
    return std::wstring(buf, len);
}
static bool physical(HANDLE h, const std::wstring& expected, bool directory) {
    FILE_ATTRIBUTE_TAG_INFO tags{};
    FILE_STANDARD_INFO standard{};
    require(GetFileInformationByHandleEx(h, FileAttributeTagInfo, &tags, sizeof(tags)), "native-attrs");
    require(GetFileInformationByHandleEx(h, FileStandardInfo, &standard, sizeof(standard)), "native-standard");
    const DWORD forbidden = 0x400 | 0x1000 | 0x40000 | 0x400000 | 0x10000 | 0x40;
    return !(tags.FileAttributes & forbidden) && !tags.ReparseTag &&
        !standard.DeletePending && (standard.Directory != 0) == directory &&
        (directory || standard.NumberOfLinks == 1) && finalName(h) == extended(expected);
}

int wmain(int argc, wchar_t* argv[]) {
    Handles handles;
    try {
        require(argc == 3, "reference-arguments");
        std::wstring mode = argv[1], target = argv[2];
        require(mode == L"rooted-full" || mode == L"rooted-short" || mode == L"null-relative" ||
            mode == L"null-absolute" || mode == L"nt-rooted" || mode == L"nt-null-relative", "reference-mode");
        require(target == L"absent" || target == L"existing", "reference-target");
        wchar_t cwdBuf[32768]{};
        DWORD cwdLen = GetCurrentDirectoryW(32768, cwdBuf);
        require(cwdLen && cwdLen < 32768, "reference-cwd");
        std::wstring cwd(cwdBuf, cwdLen);
        const std::wstring root = prefix + mode + L"-" + target;
        // Keep cwd away from the target except for the explicit documented
        // Win32 NULL-root relative-path control. Native NULL-root same-parent
        // semantics must not accidentally depend on the process cwd.
        require(cwd == (mode == L"null-relative" ? root : comparison + L"\\neutral-cwd"), "reference-scratch-boundary");
        require(GetDriveTypeW(L"C:\\") == DRIVE_FIXED, "reference-drive");
        std::vector<std::wstring> names{L"C:\\"};
        for (size_t i = 3; i < root.size(); ++i) if (root[i] == L'\\') names.push_back(root.substr(0, i));
        names.push_back(root);
        std::vector<FILE_ID_INFO> ids;
        for (const auto& name : names) {
            HANDLE h = handles.take(CreateFileW(extended(name).c_str(), GENERIC_READ, FILE_SHARE_READ,
                nullptr, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS, nullptr));
            require(physical(h, name, true), "reference-physical-directory");
            ids.push_back(identity(h));
            require(ids.back().VolumeSerialNumber == ids.front().VolumeSerialNumber, "reference-volume-chain");
        }
        wchar_t fs[64]{};
        require(GetVolumeInformationByHandleW(handles.owned.front(), nullptr, 0, nullptr, nullptr, nullptr, fs, 64)
            && std::wstring(fs) == L"NTFS", "reference-ntfs");
        HANDLE parent = handles.owned.back();
        const std::wstring stage = root + L"\\stage.jsonl", dest = root + L"\\" + leaf;
        HANDLE h = handles.take(CreateFileW(extended(stage).c_str(), GENERIC_READ | GENERIC_WRITE | DELETE,
            FILE_SHARE_READ, nullptr, CREATE_NEW, FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_WRITE_THROUGH, nullptr));
        require(physical(h, stage, false), "reference-stage");
        const auto before = identity(h);
        DWORD written = 0;
        require(WriteFile(h, payload, sizeof(payload) - 1, &written, nullptr) &&
            written == sizeof(payload) - 1 && FlushFileBuffers(h), "reference-stage-write");
        bool rooted = mode == L"rooted-full" || mode == L"rooted-short" || mode == L"nt-rooted";
        bool native = mode == L"nt-rooted" || mode == L"nt-null-relative";
        std::wstring renameName = mode == L"null-absolute" ? dest : leaf;
        DWORD nameBytes = static_cast<DWORD>(renameName.size() * sizeof(wchar_t));
        DWORD capacity = static_cast<DWORD>((mode == L"rooted-short" ? 22 : sizeof(FILE_RENAME_INFO)) + nameBytes);
        std::vector<unsigned char> buffer(capacity, 0);
        auto info = reinterpret_cast<FILE_RENAME_INFO*>(buffer.data());
        info->ReplaceIfExists = FALSE;
        info->RootDirectory = rooted ? parent : nullptr;
        info->FileNameLength = nameBytes;
        std::memcpy(info->FileName, renameName.data(), nameBytes);
        DWORD raw = 0, ioStatus = 0;
        bool success = false;
        if (native) {
            auto call = reinterpret_cast<NtSetInfo>(GetProcAddress(GetModuleHandleW(L"ntdll.dll"), "NtSetInformationFile"));
            require(call != nullptr, "reference-native-api-unavailable");
            IO_STATUS_BLOCK ios{};
            // WDK FileRenameInformation is native class 10, not Win32 class 3.
            NTSTATUS result = call(h, &ios, info, capacity, static_cast<FILE_INFORMATION_CLASS>(10));
            raw = static_cast<DWORD>(result); ioStatus = static_cast<DWORD>(ios.Status);
            success = result == 0;
        } else {
            success = SetFileInformationByHandle(h, FileRenameInfo, info, capacity) != FALSE;
            raw = success ? 0 : GetLastError();
        }
        bool same = sameId(before, identity(h));
        bool pathMatches = physical(h, success ? dest : stage, false);
        bool parents = true;
        for (size_t i = 0; i < names.size(); ++i)
            parents = parents && physical(handles.owned[i], names[i], true) && sameId(ids[i], identity(handles.owned[i]));
        bool flushed = !success || FlushFileBuffers(h) != FALSE;
        bool cleanup = handles.close();
        std::cout << "{\"abi\":\"winsdk-x64\",\"structSize\":" << sizeof(FILE_RENAME_INFO)
            << ",\"parentOffset\":" << offsetof(FILE_RENAME_INFO, RootDirectory)
            << ",\"lengthOffset\":" << offsetof(FILE_RENAME_INFO, FileNameLength)
            << ",\"nameOffset\":" << offsetof(FILE_RENAME_INFO, FileName)
            << ",\"capacity\":" << capacity << ",\"nameBytes\":" << nameBytes
            << ",\"rooted\":" << (rooted?"true":"false")
            << ",\"native\":" << (native?"true":"false") << ",\"success\":" << (success?"true":"false")
            << ",\"raw\":" << raw << ",\"ioStatus\":" << ioStatus
            << ",\"sameId\":" << (same?"true":"false") << ",\"pathMatches\":" << (pathMatches?"true":"false")
            << ",\"parents\":" << (parents?"true":"false") << ",\"flushed\":" << (flushed?"true":"false")
            << ",\"cleanup\":" << (cleanup?"true":"false") << "}\n";
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "Reference fixture did not complete: " << e.what() << "\n";
        return 2;
    }
}
