"""W1-a: fixed, ordinary synthetic transaction consistency check only.

No PAIR/KC product mount or arbitrary filesystem service. The native observer
is intentionally not a complete hostile-path/relative-handle storage provider.
A Mac run exercises transaction logic only; the Windows receipt is separate.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import runpy
import secrets
import stat
import subprocess
import sys
import threading

HERE = Path(__file__).resolve().parent
MAX_BYTES = 64 * 1024
SOURCE = "Synthetic immutable source: 工程 clearance 1.20 mm\n".encode()
SENTINEL = b"Unrelated synthetic sibling must remain unchanged."
NOTE_ZERO = "Existing approved synthetic note."
NOTE_A = "Approved synthetic note A: 测试 1.20 mm."
NOTE_B = "Approved synthetic note B: 2.30 mm."
NAMES = frozenset(("source.bin","snapshot-0.json","snapshot-1.json","CURRENT.json",
                   ".snapshot.next",".current.next",".commit.lock"))
CASE_NAMES = frozenset(("普通 workspace 空间","cancel-stale","contended","after-cancel",
                        "write-error","crash-before","crash-after","bounded-read","unavailable-read"))
OBS = runpy.run_path(str(HERE/"native_observation.py"))
Unavailable = OBS["Unavailable"]
NativeObservation = OBS["NativeObservation"]
W0_EXE_SHA = "fc50e7da042c5afdf66de615ddeb8aeea12bbfe098edd81b82340dbd9d8d0da6"


def need(ok, why):
    if not ok:
        raise ValueError(why)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def json_bytes(x):
    return (json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(",",":"))+"\n").encode("utf8")


def dump_new(path, value):
    with path.open("xb") as stream:
        stream.write(json_bytes(value))


class LogicObservation:
    """Local logic test only; dev/ino is explicitly not Windows proof."""
    def observe(self,path,directory,check_volume=False):
        try:
            status=path.lstat()
        except OSError as e:
            raise Unavailable("LOCAL_FIXTURE_UNAVAILABLE") from e
        need(not stat.S_ISLNK(status.st_mode) and (stat.S_ISDIR(status.st_mode) if directory else stat.S_ISREG(status.st_mode)),
             "LOCAL_FIXTURE_TYPE_MISMATCH")
        return {"identity":{"volumeSerial":str(status.st_dev),"fileId":str(status.st_ino)},
                "logicOnly":True}

    def from_open_file(self, fd):
        status=os.fstat(fd)
        need(stat.S_ISREG(status.st_mode),"LOCAL_FIXTURE_TYPE_MISMATCH")
        return {"volumeSerial":str(status.st_dev),"fileId":str(status.st_ino)}


def exclusive_write(path,data):
    need(len(data)<=MAX_BYTES,"BOUNDED_WRITE")
    with path.open("xb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def fixed_read(path, probe):
    # Fixture-only: positively observe the fixed ordinary member, compare the
    # opened handle identity, perform one bounded exact read and reobserve.
    before=probe.observe(path,False)
    with path.open("rb") as f:
        need(probe.from_open_file(f.fileno())==before["identity"],"OPENED_IDENTITY_MISMATCH")
        size=os.fstat(f.fileno()).st_size
        need(0<=size<=MAX_BYTES,"BOUNDED_READ")
        data=f.read(MAX_BYTES+1)
        need(len(data)==size,"READ_LENGTH_MISMATCH")
        need(probe.from_open_file(f.fileno())==before["identity"],"OPENED_IDENTITY_CHANGED")
    after=probe.observe(path,False)
    need(after["identity"]==before["identity"],"NAMED_IDENTITY_CHANGED")
    return data,before["identity"]


def fixture_token(root, probe):
    data, _ = fixed_read(root/"fixture-marker.json",probe)
    marker=json.loads(data)
    need(marker["schema"]=="pair-w1-a-synthetic-fixture/v1" and
         marker["rootIdentity"]==probe.observe(root,True,check_volume=True)["identity"] and
         isinstance(marker["token"],str) and len(marker["token"])==32,
         "FIXTURE_ROOT_MARKER_UNVERIFIED")
    return marker


class FixtureStore:
    """Only the fixed W1 synthetic names. Neither a service nor a product API."""
    def __init__(self,root,case,probe,create=False):
        need(case in CASE_NAMES,"UNREVIEWED_FIXTURE_CASE")
        self.root,self.case,self.probe=root,case,probe
        self.marker=fixture_token(root,probe)
        self.folder=root/case
        if create:
            self.folder.mkdir()
        self.identity=probe.observe(self.folder,True)["identity"]
        need(self.identity["volumeSerial"]==self.marker["rootIdentity"]["volumeSerial"],"CROSS_VOLUME_FIXTURE")
        if create:
            old={"revision":0,"sourceSha256":digest(SOURCE),"note":NOTE_ZERO,"commitId":"initial"}
            self._new("source.bin",SOURCE)
            self._new("snapshot-0.json",json_bytes(old))
            self._new("CURRENT.json",json_bytes(self._pointer(old)))
        self._scope()

    def _scope(self):
        need(fixture_token(self.root,self.probe)==self.marker,"FIXTURE_SCOPE_CHANGED")
        need(self.probe.observe(self.folder,True)["identity"]==self.identity,"FIXTURE_CASE_IDENTITY_CHANGED")
        names={x.name for x in self.folder.iterdir()}
        need(names<=NAMES,"UNREVIEWED_FIXTURE_MEMBER")
        return names

    def _path(self,n):
        need(n in NAMES,"UNREVIEWED_FIXTURE_MEMBER")
        return self.folder/n

    def _read(self,n):
        self._scope()
        return fixed_read(self._path(n),self.probe)

    def _new(self,n,data):
        self._scope()
        exclusive_write(self._path(n),data)
        actual,ident=self._read(n)
        need(actual==data,"STAGE_READBACK_MISMATCH")
        return ident

    def _remove_owned(self,n,expected,identity=None):
        data,ident=self._read(n)
        need(data==expected and (identity is None or identity==ident),"OWNED_CLEANUP_MISMATCH")
        self._path(n).unlink()
        need(n not in self._scope(),"OWNED_CLEANUP_UNVERIFIED")

    @staticmethod
    def _pointer(snapshot):
        rev=snapshot["revision"]
        return {"revision":rev,"snapshot":f"snapshot-{rev}.json",
                "snapshotSha256":digest(json_bytes(snapshot)),
                "sourceSha256":snapshot["sourceSha256"],"commitId":snapshot["commitId"]}

    def current(self):
        data,ident=self._read("CURRENT.json")
        pointer=json.loads(data)
        need(set(pointer)=={"revision","snapshot","snapshotSha256","sourceSha256","commitId"},"INVALID_POINTER")
        rev=pointer["revision"]
        need(type(rev) is int and rev in (0,1) and pointer["snapshot"]==f"snapshot-{rev}.json","INVALID_POINTER_VERSION")
        source,source_id=self._read("source.bin")
        need(source==SOURCE and digest(source)==pointer["sourceSha256"],"IMMUTABLE_SOURCE_MISMATCH")
        snapshot,snapshot_id=self._read(pointer["snapshot"])
        snap=json.loads(snapshot)
        need(digest(snapshot)==pointer["snapshotSha256"] and self._pointer(snap)==pointer,"INCOMPLETE_SNAPSHOT")
        need(snap["note"] in (NOTE_ZERO,NOTE_A,NOTE_B),"UNREVIEWED_SYNTHETIC_NOTE")
        return {"currentSha256":digest(data),"pointer":pointer,"note":snap["note"],
                "currentIdentity":ident,"snapshotIdentity":snapshot_id,"sourceIdentity":source_id}

    def baseline(self):
        now=self.current()
        old,old_id=self._read("snapshot-0.json")
        need(json.loads(old)["note"]==NOTE_ZERO,"PRIOR_SNAPSHOT_CHANGED")
        names=self._scope()
        expected={"source.bin","snapshot-0.json","CURRENT.json"}
        if now["pointer"]["revision"]==1:
            expected.add("snapshot-1.json")
        need(names==expected,"UNRESOLVED_STAGE_OR_LOCK")
        return {"current":now,"immutableOriginalSha256":digest(SOURCE),
                "priorSnapshotSha256":digest(old),"priorSnapshotIdentity":old_id,
                "physicalMembers":sorted(names)}

    def proposed(self,expected,note):
        need(note in (NOTE_A,NOTE_B),"SYNTHETIC_NOTE_REQUIRED")
        need(len(expected)==64 and all(c in "0123456789abcdef" for c in expected),"EXPECTED_PIN_REQUIRED")
        commit=digest(json_bytes({"previous":expected,"source":digest(SOURCE),"note":note}))
        snapshot={"revision":1,"sourceSha256":digest(SOURCE),"note":note,"commitId":commit}
        return snapshot,json_bytes(snapshot),json_bytes(self._pointer(snapshot))

    def commit(self,expected,note,*,approved=True,cancel=None,checkpoint=None,interrupt=None):
        if not approved:
            return {"status":"withheld"}
        cancel=cancel or (lambda:False)
        current=self.current()
        snap,snapshot,pointer=self.proposed(expected,note)
        if current["pointer"]["commitId"]==snap["commitId"]:
            return {"status":"already-committed","commitId":snap["commitId"]}
        if current["currentSha256"]!=expected or current["pointer"]["revision"]!=0:
            return {"status":"stale"}
        if cancel():
            return {"status":"canceled"}
        lock=json_bytes({"fixtureToken":self.marker["token"],"case":self.case,"commitId":snap["commitId"]})
        try:
            lock_id=self._new(".commit.lock",lock)
        except FileExistsError:
            return {"status":"busy"}  # finite: no retry, wait or lock stealing
        stage_id=current_stage_id=version_id=None
        published=False
        try:
            # Cooperative writer serialization. Confirm before staging.
            current=self.current()
            if current["currentSha256"]!=expected or current["pointer"]["revision"]!=0:
                return {"status":"stale"}
            if cancel():
                return {"status":"canceled"}
            if checkpoint:
                checkpoint("locked")
            need(not ({".snapshot.next",".current.next","snapshot-1.json"} & self._scope()),"RECOVERY_REQUIRED")
            stage_id=self._new(".snapshot.next",snapshot)
            # Exact own same-directory version rename, not an overwrite of an
            # old snapshot. Cooperative writers only; hostile mutation is not tested.
            need("snapshot-1.json" not in self._scope(),"IMMUTABLE_DESTINATION_EXISTS")
            expected_version_id=stage_id
            self._path(".snapshot.next").rename(self._path("snapshot-1.json"))
            stage_id=None
            got,version_id=self._read("snapshot-1.json")
            need(got==snapshot and version_id==expected_version_id,"VERSION_READBACK_MISMATCH")
            current_stage_id=self._new(".current.next",pointer)
            if checkpoint:
                checkpoint("prepared")
            if interrupt=="before":
                os._exit(41)  # isolated fixture worker; no automatic cleanup
            if cancel():
                return {"status":"canceled"}
            confirmed=self.current()
            need(confirmed["currentSha256"]==expected and confirmed["sourceIdentity"]==current["sourceIdentity"],
                 "COMPARE_BEFORE_PUBLISH_CHANGED")
            need(self._read(".current.next")==(pointer,current_stage_id),"POINTER_STAGE_CHANGED")
            # Single visible same-directory publication. The staged file
            # was fsync'd; no assertion of directory/power-loss durability.
            expected_current_id=current_stage_id
            os.replace(self._path(".current.next"),self._path("CURRENT.json"))
            published=True
            current_stage_id=None
            if interrupt=="after":
                os._exit(42)
            reopened=self.current()
            need(reopened["pointer"]["commitId"]==snap["commitId"] and
                 reopened["currentIdentity"]==expected_current_id and
                 reopened["currentSha256"]==digest(pointer),"PUBLICATION_REOPEN_MISMATCH")
            # Cancellation after actual publication reports a real committed
            # result; this must not be labeled retryable/canceled publication.
            return {"status":"committed","commitId":snap["commitId"],"cancelObservedAfterPublication":bool(cancel())}
        finally:
            # Cleanup only bytes and identities created in this finite
            # transaction. If an unexpected condition prevents verification,
            # raise explicitly rather than retry or remove arbitrary data.
            cleanup=[]
            if stage_id is not None:
                cleanup.append((".snapshot.next",snapshot,stage_id))
            if current_stage_id is not None:
                cleanup.append((".current.next",pointer,current_stage_id))
            if version_id is not None and not published:
                # CURRENT remains the authority. Never remove a visible version.
                need(self.current()["pointer"]["revision"]==0,"UNAPPROVED_VERSION_CLEANUP_REFUSED")
                cleanup.append(("snapshot-1.json",snapshot,version_id))
            cleanup.append((".commit.lock",lock,lock_id))
            for n,b,i in cleanup:
                self._remove_owned(n,b,i)

    def recover_exited_fixture_worker(self,expected,note,exit_code):
        """Test-only recovery after parent observed its own exact child exit.

        No process discovery, lock timeout/stealing, unknown-stage cleanup,
        permission change or product crash recovery API.
        """
        need(self.case in ("crash-before","crash-after") and exit_code in (41,42),"OWNED_WORKER_EXIT_REQUIRED")
        snapshot,data,pointer=self.proposed(expected,note)
        lock=json_bytes({"fixtureToken":self.marker["token"],"case":self.case,"commitId":snapshot["commitId"]})
        now=self.current()
        expected_visible=0 if exit_code==41 else 1
        need(now["pointer"]["revision"]==expected_visible,"PARTIAL_PUBLICATION_AFTER_EXIT")
        got,_=self._read("snapshot-1.json")
        need(got==data,"RECOVERY_SNAPSHOT_MISMATCH")
        if exit_code==41:
            need(now["currentSha256"]==expected and ".current.next" in self._scope(),"RECOVERY_PRECOMMIT_MISMATCH")
            self._remove_owned(".current.next",pointer)
            self._remove_owned("snapshot-1.json",data)
        else:
            need(now["currentSha256"]==digest(pointer) and now["pointer"]["commitId"]==snapshot["commitId"]
                 and ".current.next" not in self._scope(),"RECOVERY_POSTCOMMIT_MISMATCH")
        self._remove_owned(".commit.lock",lock)
        return {"controlledExitCode":exit_code,"visibleRevision":expected_visible,"reopened":self.baseline()}


def root_setup(work,probe):
    need(work.is_absolute() and not work.exists() and work.parent.is_dir(),"FRESH_EXPLICIT_ROOT_REQUIRED")
    parent_scope=probe.observe(work.parent,True,check_volume=True)
    work.mkdir()
    scope=probe.observe(work,True,check_volume=True)
    need(probe.observe(work.parent,True,check_volume=True)["identity"]==parent_scope["identity"] and
         scope["identity"]["volumeSerial"]==parent_scope["identity"]["volumeSerial"],
         "FIXTURE_PARENT_OR_VOLUME_CHANGED")
    exclusive_write(work/"fixture-marker.json",json_bytes({"schema":"pair-w1-a-synthetic-fixture/v1",
                    "token":secrets.token_hex(16),"rootIdentity":scope["identity"]}))
    exclusive_write(work/"unrelated-sentinel.bin",SENTINEL)
    fixed_read(work/"unrelated-sentinel.bin",probe)
    return scope


def assert_prior(s,b):
    now=s.baseline()
    need(now["current"]["currentSha256"]==b["current"]["currentSha256"] and
         now["current"]["sourceIdentity"]==b["current"]["sourceIdentity"] and
         now["priorSnapshotSha256"]==b["priorSnapshotSha256"] and
         now["priorSnapshotIdentity"]==b["priorSnapshotIdentity"],"PRIOR_APPROVED_STATE_CHANGED")
    return now


def assert_new(s,b):
    now=s.baseline()
    need(now["current"]["pointer"]["revision"]==1 and
         now["current"]["sourceIdentity"]==b["current"]["sourceIdentity"] and
         now["priorSnapshotSha256"]==b["priorSnapshotSha256"] and
         now["priorSnapshotIdentity"]==b["priorSnapshotIdentity"],"OLD_SOURCE_OR_SNAPSHOT_CHANGED")
    return now


def run_cases(work,probe,native):
    scope=root_setup(work,probe)
    report={}
    sentinel,sentinel_id=fixed_read(work/"unrelated-sentinel.bin",probe)

    s=FixtureStore(work,"普通 workspace 空间",probe,create=True)
    b=s.baseline(); expected=b["current"]["currentSha256"]
    got=s.commit(expected,NOTE_A); need(got["status"]=="committed","COMMIT_FAILED")
    reopened=FixtureStore(work,s.case,probe)
    need(reopened.commit(expected,NOTE_A)=={"status":"already-committed","commitId":got["commitId"]},"DUPLICATE_COMMIT")
    report["unicodeAndReopen"]={"before":b,"after":assert_new(reopened,b),"retry":"already-committed"}

    s=FixtureStore(work,"cancel-stale",probe,create=True); b=s.baseline(); expected=b["current"]["currentSha256"]
    for result,wanted in ((s.commit(expected,NOTE_A,approved=False),"withheld"),
                          (s.commit("0"*64,NOTE_A),"stale"),
                          (s.commit(expected,NOTE_A,cancel=lambda:True),"canceled")):
        need(result["status"]==wanted,"REFUSAL_MISMATCH");assert_prior(s,b)
    flag=threading.Event()
    def before(phase):
        if phase=="prepared":flag.set()
    need(s.commit(expected,NOTE_A,cancel=flag.is_set,checkpoint=before)["status"]=="canceled","PREPUBLICATION_CANCEL")
    report["withheldStaleAndCancel"]={"reopened":assert_prior(s,b)}

    s=FixtureStore(work,"contended",probe,create=True); b=s.baseline(); expected=b["current"]["currentSha256"]
    locked,release=threading.Event(),threading.Event()
    def hold(phase):
        if phase=="locked":
            locked.set();need(release.wait(8),"COOPERATIVE_FIXTURE_TIMEOUT")
    with ThreadPoolExecutor(max_workers=1) as ex:
        first=ex.submit(s.commit,expected,NOTE_A,checkpoint=hold)
        try:
            need(locked.wait(8),"LOCK_OBSERVATION_TIMEOUT")
            second=FixtureStore(work,s.case,probe).commit(expected,NOTE_B)
            need(second["status"]=="busy","FINITE_CONTENTION_FAILED")
        finally:
            release.set()
        result=first.result(timeout=8)
    need(result["status"]=="committed" and s.commit(expected,NOTE_B)["status"]=="stale","CONTENTION_COMMIT_MISMATCH")
    report["cooperativeContention"]={"busyThenStale":True,"reopened":assert_new(s,b)}

    s=FixtureStore(work,"after-cancel",probe,create=True); b=s.baseline(); expected=b["current"]["currentSha256"]
    # Cancellation observation is based on the actual fresh visible pointer,
    # not a synthetic claim that publication happened.
    result=s.commit(expected,NOTE_A,cancel=lambda:s.current()["pointer"]["revision"]==1)
    need(result["status"]=="committed" and result["cancelObservedAfterPublication"],"POSTPUBLICATION_CANCEL_MISMATCH")
    report["postPublicationCancel"]={"result":result,"reopened":assert_new(s,b)}

    s=FixtureStore(work,"write-error",probe,create=True);b=s.baseline();expected=b["current"]["currentSha256"]
    def simulate_failure(phase):
        if phase=="prepared":raise OSError("synthetic pre-publication operation failure")
    try:
        s.commit(expected,NOTE_A,checkpoint=simulate_failure)
    except OSError as err:
        need(str(err)=="synthetic pre-publication operation failure","UNEXPECTED_OPERATION_ERROR")
    else:
        raise AssertionError("EXPECTED_OPERATION_ERROR")
    assert_prior(s,b)
    need(s.commit(expected,NOTE_A)["status"]=="committed","RETRY_AFTER_OWNED_CLEANUP_FAILED")
    report["controlledPrepublicationError"]={"safeRetry":True,"reopened":assert_new(s,b)}

    for phase,code in (("before",41),("after",42)):
        s=FixtureStore(work,"crash-"+phase,probe,create=True);b=s.baseline()
        cmd=[sys.executable,"-I","-B","-X","utf8",str(Path(__file__).resolve()),
             "--native" if native else "--logic-only","--work",str(work),
             "--child",phase,"--marker-token",s.marker["token"],"--expected",b["current"]["currentSha256"]]
        worker=subprocess.run(cmd,capture_output=True,timeout=30)
        need(worker.returncode==code,"ISOLATED_WORKER_EXIT_UNEXPECTED")
        rec=FixtureStore(work,s.case,probe).recover_exited_fixture_worker(b["current"]["currentSha256"],NOTE_A,code)
        if phase=="before":
            assert_prior(s,b)
        else:
            assert_new(s,b)
            need(s.commit(b["current"]["currentSha256"],NOTE_A)["status"]=="already-committed","DUPLICATE_RECOVERY")
        report["processInterruption-"+phase]=rec

    # Native ordinary missing member, and an explicit bounded synthetic
    # oversize fixture. No mutation of access controls or existing hierarchy.
    s=FixtureStore(work,"bounded-read",probe,create=True)
    b=s.baseline()
    oversized=b"x"*(MAX_BYTES+1)
    with s._path(".snapshot.next").open("xb") as f:f.write(oversized)
    oversized_id=probe.observe(s._path(".snapshot.next"),False)["identity"]
    try:
        s._read(".snapshot.next")
    except ValueError as e:need(str(e)=="BOUNDED_READ","WRONG_BOUNDED_READ_ERROR")
    else:raise AssertionError("BOUNDED_READ_NOT_ENFORCED")
    need(s._path(".snapshot.next").stat().st_size==len(oversized) and
         probe.observe(s._path(".snapshot.next"),False)["identity"]==oversized_id,"OVERSIZE_FIXTURE_CHANGED")
    # This file was created specifically by this bounded-input test.
    # Remove only that observed owned fixture, never read its denied content.
    s._path(".snapshot.next").unlink()
    report["boundedRead"]={"refused":True,"byteLimit":MAX_BYTES,"syntheticOversizeBytes":len(oversized),
                           "reopened":assert_prior(s,b)}
    s=FixtureStore(work,"unavailable-read",probe,create=True)
    try:
        s._read(".snapshot.next")
    except (Unavailable,FileNotFoundError):
        report["missingMember"]={"unavailable":True,"noAlternatePath":True}
    else:raise AssertionError("MISSING_MEMBER_NOT_REFUSED")
    need(fixed_read(work/"unrelated-sentinel.bin",probe)==(sentinel,sentinel_id),"UNRELATED_SENTINEL_CHANGED")
    need(probe.observe(work,True,check_volume=True)["identity"]==scope["identity"],"FIXTURE_ROOT_CHANGED")
    return scope,report


def main():
    ap=argparse.ArgumentParser()
    mode=ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--native",action="store_true")
    mode.add_argument("--logic-only",action="store_true")
    ap.add_argument("--work",type=Path,required=True)
    ap.add_argument("--receipt",type=Path)
    ap.add_argument("--child",choices=("before","after"))
    ap.add_argument("--marker-token")
    ap.add_argument("--expected")
    ap.add_argument("--runtime",type=Path)
    args=ap.parse_args()
    work=args.work.absolute()
    if args.native:
        need(sys.platform=="win32" and sys.version_info[:3]==(3,14,11) and sys.flags.isolated and
             sys.flags.dont_write_bytecode,"EXACT_WINDOWS_W0_INTERPRETER_REQUIRED")
        if not args.child:
            need(args.runtime is not None and Path(sys.executable).resolve()==(args.runtime.resolve()/"python.exe").resolve(),
                 "OWNED_W0_INTERPRETER_REQUIRED")
        exe=Path(sys.executable).resolve()
        need(digest(exe.read_bytes())==W0_EXE_SHA and
             [Path(p).resolve() for p in sys.path]==[exe.parent/"python314.zip",exe.parent,exe.parent/"site-packages"],
             "EXACT_W0_EXECUTABLE_OR_PATH_MISMATCH")
        try:
            probe=NativeObservation()
        except Unavailable as error:
            if not args.child and args.receipt is not None and not args.receipt.exists():
                dump_new(args.receipt,{"schema":"pair-w1-a-storage-feasibility/v1",
                         "status":"native-observation-unavailable","reason":str(error),"native":True,
                         "ordinaryFixtureConsistencyObserved":False,"windowsLiteEnabled":False,
                         "releaseQualified":False,"fullW1SecurityQualified":False})
            raise
    else:
        need(sys.platform!="win32","LOGIC_ONLY_NOT_WINDOWS_ACCEPTANCE")
        probe=LogicObservation()
    if args.child:
        need(args.receipt is None and args.marker_token and args.expected and
             fixture_token(work,probe)["token"]==args.marker_token,"OWNED_WORKER_MARKER_REQUIRED")
        s=FixtureStore(work,"crash-"+args.child,probe)
        s.commit(args.expected,NOTE_A,interrupt=args.child)
        raise AssertionError("EXPECTED_CONTROLLED_WORKER_EXIT")
    need(args.receipt is not None and not args.receipt.exists(),"NEW_EXPLICIT_RECEIPT_REQUIRED")
    # For normal admission refusal, retain explicit diagnosis without claiming
    # a transaction pass, changing ACLs, or retrying in another directory.
    try:
        scope,cases=run_cases(work,probe,args.native)
    except Unavailable as error:
        dump_new(args.receipt,{"schema":"pair-w1-a-storage-feasibility/v1",
                 "status":"admission-or-member-unavailable","reason":str(error),
                 "tokenElevated":probe.elevated if args.native else None,
                 "native":args.native,"ordinaryFixtureConsistencyObserved":False,"windowsLiteEnabled":False,
                 "releaseQualified":False,"fullW1SecurityQualified":False})
        raise
    result={"schema":"pair-w1-a-storage-feasibility/v1","status":"ordinary-fixture-passed",
            "native":args.native,"platform":sys.platform,"python":".".join(map(str,sys.version_info[:3])),
            "scope":scope,"cases":cases,"sentinelUnchanged":True,
            "ordinaryFixtureConsistencyObserved":True,"nativeOrdinaryFixture":args.native,
            "windowsLiteEnabled":False,"releaseQualified":False,"fullW1SecurityQualified":False,
            "unverified":["hostile or externally mutated directory graphs","handle-relative no-follow containment provider",
                          "complete Windows effective-access and unelevated desktop qualification","sudden-power-loss durability",
                          "real Win11/corporate policy","Windows KB Lite native product, W2 and W3"]}
    dump_new(args.receipt,result)
    print("W1-a ordinary synthetic consistency passed; native="+str(args.native)+". Full W1/security/release HOLD.")


if __name__=="__main__":
    main()
