"""Read-only bounded audit of the exact outer carrier, never upload approval.

Run after native lifecycle/final receipt verification. Reuses sealed package,
Office and seed evidence; independently hashes the actual final envelope and
recursively inspects physical bytes, including magic/file types and anonymous
review IDs. Nothing extracted or executed. Raw paths/secret matches are never
emitted. A structural refusal is fatal; unclassified content is explicit and
requires independent human review. No output authorizes transport/publication.
"""
import collections
import gzip
import hashlib
import io
import json
import os
import re
import stat
import sys
import tarfile
import tempfile
import zipfile
from contextlib import contextmanager
from pathlib import Path
from community_seed_schema import canonical_seed_rows

CHUNK = 1024*1024
MAX_FILE = 256*CHUNK
MAX_ZIP = 1024*CHUNK
MAX_TOTAL = 4*1024*CHUNK
MAX_ROWS = 20000
MAX_MEMBERS = 200000
MAX_DEPTH = 5
RE_HEX = re.compile(r"[0-9a-f]{64}\Z")
RE_REV = re.compile(r"[0-9a-f]{40}\Z")
BAD_NAME = re.compile(r"(?:^|/)(?:@anthropic-ai[+/](?:claude-agent-sdk|claude-code)(?:@|-|/|$)|@openai[+/]codex(?:@|-|/|$)|@deepseek-ai[+/]dsh-subagent-(?:codex|claude-code)(?:@|-|/|$)|(?:codex|claude)(?:\.(?:exe|cmd|bat|app))?$)", re.I)
PRIVATE_EXT = re.compile(r"(?:^|/)(?:\.env(?:\..*)?|credentials\.(?:json|ya?ml)|id_(?:rsa|ed25519|ecdsa)|\.git-credentials|.*\.(?:pfx|p12|kdbx))$",re.I)
SECRET = (("private-key-marker",re.compile(br"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----")),
          ("github-token-format", re.compile(br"(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{40,255})")),
          ("api-token-format",re.compile(br"(?:sk-proj-[A-Za-z0-9_-]{40,255}|sk-ant-api[0-9]+-[A-Za-z0-9_-]{40,255})")),
          ("aws-key-format",re.compile(br"(?:AKIA|ASIA)[A-Z0-9]{16}")))

# Exact known public SDK documentation examples inspected in the locked
# canonical Provider archive. Keep them visible as classified findings; do
# not suppress other paths, changed bytes, or different pattern classes.
PUBLIC_DOCS = {
 ('private-key-marker','6a0d99d1677a35922bce0cb97b23fc0787b454f1ef2f1562a6836e80762ea104'):'/package/node_modules/@azure/identity/node_modules/@azure/msal-node/src/config/Configuration.ts',
 ('private-key-marker','0d9b0b2b9b82e97786f86efc07cf62b74dc46bfcb4d90387cd306cd0aa2516ed'):'/package/node_modules/@azure/identity/node_modules/@azure/msal-node/types/config/Configuration.d.ts',
 ('aws-key-format','3d7ab66995737862524d4d9d43da48e60a915fc673042f644dc24db5b0cd03fe'):'/package/node_modules/@earendil-works/pi-ai/node_modules/@aws-sdk/nested-clients/dist-types/submodules/sts/commands/AssumeRoleCommand.d.ts',
 ('aws-key-format','fcd637ca89b240cc3a7271fcffdbf58c33c87489d92348135d8147649f3bc0b7'):'/package/node_modules/@earendil-works/pi-ai/node_modules/@aws-sdk/nested-clients/dist-types/submodules/sts/commands/AssumeRoleWithWebIdentityCommand.d.ts'
}
SOURCE_ASSET_NOTICES = {
 'dsh-montserrat':({'da25f1327eb1dcc70c193897b5d7e00d31821d9518c0a49e073ff50d97a3f10a','8a81ca6f05cb6831d5487e4b287ce5a625a718c39226b736f155900adc394166','0f4a15e29a9535af580a64db967929a8d6b202fad9a467be390619a591d2c4c5'}, {'861d64229728cd65a98d119612c12769582574d1a092f0b63c8b0fd474e7065f'}),
 'official-pinned-skill-shadcn':({'1296f069e825de7933de7e8ac63672495cacce3f88f2dc45554dbcddbcbca60f'}, {'1564074e13439397221ffd522e2e504d56561994a23d371aa5e3ad43e4f5423f','bc6b3af2f331cbc7fb0da1344efb2cbe5877a31498b4d70dbc7000f3405a1362'})
}

class Refused(Exception): pass

# Public CI may report only these fixed categories and a bounded member ordinal.
# Never serialize raw exceptions, file names, data, tokens or paths.
AUDIT_PHASES=frozenset((
    'arguments','delivery-receipt','runtime-manifest','manifest-path-inventory','office-source-lock','w0-source-lock',
    'outer-input','outer-hash','outer-directory','outer-descriptor','outer-members','inner-materialize',
    'inner-directory','inner-manifest','inner-members','nested-archive','nested-member','outer-final-hash','package-review','package-provenance','write-receipt','summary'
))
AUDIT_REFUSALS=frozenset((
    'ANCESTRY_LIMIT','ARGS','AUDIT_PIN','CANDIDATE_IDENTITY','CARRIER_PIN','CASE_OR_DUPLICATE','DEPTH_LIMIT',
    'DIR_MEMBER','DUPLICATE_JSON_KEY','EXPANDED_LIMIT','FILE_DIR_OR_CASE_COLLISION','FORBIDDEN_PAYLOAD_NAME','GZIP_LIMIT',
    'INNER_CLOSURE','INNER_LIMIT','INNER_PIN','INPUT_CHANGED','INPUT_LIMIT','JSON_LIMIT','LINK_OR_SPECIAL',
    'MANIFEST_MEMBER','MANIFEST_PATH','MANIFEST_PIN','MEMBER_LIMIT','MEMBER_SIZE','OFFICE_SOURCE_PIN','OUTER_CHANGED',
    'OUTER_CLOSURE','OUTER_PIN','PACKAGE_AUDIT','PACKAGE_REVIEW_METADATA','PROVENANCE_MEMBER_MISSING','PROVENANCE_MEMBER_BOUND','PROVENANCE_CURRENT_SOURCE_OR_MEMBER','PATH','PHYSICAL_INPUT','PHYSICAL_OUTPUT',
    'REPARSE_MEMBER','REVIEW_ROW_LIMIT','SCAN_LIMIT','SEALED_MEMBER_MISMATCH','SEED_COUNT','SOURCE','TAR_COUNT',
    'TAR_HEADER','TAR_LIMIT','TAR_READ','TAR_SIZE','TAR_SPECIAL','W0_SOURCE_PIN','ZIP_LIMIT','ZIP_METADATA','ZIP_NAME_METADATA'
))
class AuditDiagnostic:
    def __init__(self):self.phase='arguments';self.ordinal=None
    def mark(self,phase,ordinal=None):
        self.phase=phase if isinstance(phase,str) and phase in AUDIT_PHASES else 'unclassified'
        self.ordinal=ordinal if type(ordinal) is int and 0<ordinal<=MAX_MEMBERS else None
    def failure(self,error):
        if isinstance(error,Refused):
            raw=error.args[0] if len(error.args)==1 and isinstance(error.args[0],str) else None
            code=raw if raw in AUDIT_REFUSALS else 'UNCLASSIFIED_REFUSAL'
        elif isinstance(error,json.JSONDecodeError):code='INVALID_JSON'
        elif isinstance(error,zipfile.BadZipFile):code='INVALID_ZIP'
        elif isinstance(error,tarfile.TarError):code='INVALID_TAR'
        elif isinstance(error,EOFError):code='UNEXPECTED_EOF'
        elif isinstance(error,OSError):code='OS_ERROR'
        elif isinstance(error,(KeyError,TypeError,ValueError,AttributeError,IndexError)):code='INVALID_STRUCTURE'
        elif isinstance(error,MemoryError):code='RESOURCE_ERROR'
        else:code='UNCLASSIFIED_ERROR'
        result={'phase':self.phase,'code':code,'releaseQualified':False,'publicTransportAuthorized':False,'redistributionAuthorized':False}
        if self.ordinal is not None:result['memberOrdinal']=self.ordinal
        return result

def require(ok,code):
    if not ok: raise Refused(code)

def sha(b): return hashlib.sha256(b).hexdigest()
def stream_hash(f):
    h=hashlib.sha256(); size=0
    for chunk in iter(lambda:f.read(CHUNK),b''):
        size+=len(chunk);require(size<=MAX_ZIP,'ZIP_LIMIT');h.update(chunk)
    return size,h.hexdigest()
def ordinary_file_view(s):
    return stat.S_ISREG(s.st_mode) and not getattr(s,'st_file_attributes',0)&0x400 and s.st_nlink==1 and s.st_ino>0

def full_file_view(s,windows):
    common=(s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns,s.st_nlink,s.st_mode)
    return common+(s.st_birthtime_ns,getattr(s,'st_file_attributes',0)) if windows else common

def cross_file_identity(s,windows):
    # CPython 3.12's Windows path lstat/stat copy CreationTime into
    # deprecated st_ctime; fstat uses FILE_BASIC_INFO.ChangeTime. They
    # differ on unchanged files whose metadata changed *before* the read.
    # Compare each view's own ctime before/after, and use the same physical
    # identity and common timestamps across the two views.
    common=(s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_nlink)
    return common+(s.st_birthtime_ns,) if windows else common+(s.st_ctime_ns,s.st_mode)

def stable_file_views(path_before,handle_before,path_after,handle_after,windows):
    views=(path_before,handle_before,path_after,handle_after)
    return (all(ordinary_file_view(s) for s in views)
            and full_file_view(path_before,windows)==full_file_view(path_after,windows)
            and full_file_view(handle_before,windows)==full_file_view(handle_after,windows)
            and all(cross_file_identity(s,windows)==cross_file_identity(path_before,windows) for s in views))

@contextmanager
def physical_file(p,bound):
    p=p.absolute();st=p.lstat();windows=os.name=='nt'
    require(p.resolve(strict=True)==p and ordinary_file_view(st),'PHYSICAL_INPUT')
    require(0<=st.st_size<=bound,'INPUT_LIMIT')
    with p.open('rb') as f:
        opened=os.fstat(f.fileno())
        require(ordinary_file_view(opened) and cross_file_identity(opened,windows)==cross_file_identity(st,windows),'INPUT_CHANGED')
        yield f
        end=os.fstat(f.fileno());current=p.lstat()
        require(p.resolve(strict=True)==p and stable_file_views(st,opened,current,end,windows),'INPUT_CHANGED')
def bounded_bytes(p,bound=64*CHUNK):
    with physical_file(p,bound) as f:
        b=f.read(bound+1);require(len(b)<=bound,'INPUT_LIMIT');return b
def load_json(b, bound=64*CHUNK):
    require(len(b)<=bound,'JSON_LIMIT')
    def pairs(items):
        o={}
        for k,v in items:
            require(k not in o,'DUPLICATE_JSON_KEY');o[k]=v
        return o
    return json.loads(b,object_pairs_hook=pairs)
def path_key(name):
    require(isinstance(name,str) and 0<len(name)<=4096 and not name.startswith('/'),'PATH')
    for p in name.split('/'):
        require(p not in ('','.','..') and not re.search(r'[\\<>:"|?*\x00-\x1f]',p) and not p.endswith((' ','.')),'PATH')
        require(not re.match(r'^(CON|CONIN\$|CONOUT\$|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)',p,re.I),'PATH')
    require(not BAD_NAME.search(name),'FORBIDDEN_PAYLOAD_NAME')
    return name.upper()

class PathRoster:
    def __init__(self):self.paths={};self.explicit=set()
    def add(self,name,directory):
        key=path_key(name);parts=name.split('/')
        require(key not in self.explicit,'CASE_OR_DUPLICATE');self.explicit.add(key)
        for i in range(1,len(parts)):
            parent='/'.join(parts[:i]);self._put(parent,True)
        self._put(name,directory)
    def _put(self,name,directory):
        key=path_key(name);row=(name,directory)
        require(key not in self.paths or self.paths[key]==row,'FILE_DIR_OR_CASE_COLLISION')
        self.paths[key]=row
        require(len(self.paths)<=MAX_MEMBERS,'ANCESTRY_LIMIT')

def zip_metadata(z):
    # A ZIP comment/header extra or bytes outside its ordinary terminal
    # record are not regular file members. Never expose their raw contents.
    f=z.fp;pos=f.tell();f.seek(0);prefix=f.read(4);f.seek(0,2);size=f.tell()
    f.seek(max(0,size-65557));tail=f.read();f.seek(pos)
    end=len(tail)-len(z.comment)-22
    ordinary_end=end>=0 and tail[end:end+4]==b'PK\x05\x06' and int.from_bytes(tail[end+20:end+22],'little')==len(z.comment) and tail[end+22:]==z.comment
    return bool(prefix not in (b'PK\x03\x04',b'PK\x05\x06') or z.comment or not ordinary_end or any(i.extra or i.comment for i in z.infolist()))

def zlist(z, allow_dirs=False,strict_metadata=False,diagnostic=None,phase=None):
    roster=PathRoster();files={};total=0
    infos=z.infolist();require(len(infos)<=MAX_MEMBERS,'MEMBER_LIMIT')
    if strict_metadata:require(not zip_metadata(z),'ZIP_METADATA')
    for ordinal,i in enumerate(infos,1):
        if diagnostic:diagnostic.mark(phase,ordinal)
        require(i.orig_filename==i.filename,'ZIP_NAME_METADATA')
        name=i.filename[:-1] if i.is_dir() else i.filename
        roster.add(name,i.is_dir())
        ft=stat.S_IFMT(i.external_attr>>16)
        require(not i.flag_bits&1 and i.compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED),'ZIP_METADATA')
        require(not (i.create_system==0 and i.external_attr&0x400),'REPARSE_MEMBER')
        if i.is_dir():
            require(allow_dirs and ft in (0,stat.S_IFDIR) and i.file_size==0,'DIR_MEMBER');continue
        require(ft in (0,stat.S_IFREG),'LINK_OR_SPECIAL');files[name]=i;total+=i.file_size
        require(total<=MAX_TOTAL,'EXPANDED_LIMIT')
    return files

def zip_member(z,info,limit=MAX_FILE):
    require(info.file_size<=limit,'MEMBER_SIZE');b=z.read(info);require(len(b)==info.file_size,'MEMBER_SIZE');return b

def row_match(data,row,size_key):
    require(isinstance(row,dict) and len(data)==row[size_key] and sha(data)==row['sha256'],'SEALED_MEMBER_MISMATCH')

def fmt(b):
    if b.startswith(b'MZ'): return 'pe-or-mz'
    if b.startswith(b'\x7fELF'):return 'elf'
    if b[:4] in (b'\xcf\xfa\xed\xfe',b'\xfe\xed\xfa\xcf',b'\xce\xfa\xed\xfe',b'\xfe\xed\xfa\xce',b'\xca\xfe\xba\xbe',b'\xbe\xba\xfe\xca'):return 'mach-o-or-class'
    if b.startswith(b'\0asm'):return 'wasm'
    if b[:4] in (b'wOFF',b'wOF2',b'OTTO',b'\0\1\0\0',b'ttcf',b'true'):return 'font'
    if b[:4] in (b'PK\x03\x04',b'PK\x05\x06',b'PK\x07\x08'):return 'zip'
    if b.startswith(b'\x1f\x8b'):return 'gzip'
    if len(b)>262 and b[257:262]==b'ustar':return 'tar'
    if b.startswith((b'7z\xbc\xaf\x27\x1c',b'Rar!',b'BZh',b'\xfd7zXZ\x00',b'MSCF',b'!<arch>\n',b'\x28\xb5\x2f\xfd')):return 'opaque-container'
    if b.startswith(b'%PDF-'):return 'pdf-document'
    return None

class Scan:
    def __init__(self,known,owner,diagnostic=None):
        self.diagnostic=diagnostic;self.known=known;self.owner=owner;self.rows=[];self.observed=collections.Counter();self.flags=collections.Counter();self.kinds=collections.Counter();self.count=0;self.total=0
    def record_digest(self,scope,digest,size,kind,reason):
        self.flags[reason]+=1
        require(len(self.rows)<MAX_ROWS,'REVIEW_ROW_LIMIT')
        self.rows.append({'id':sha(scope.encode()),'sha256':digest,'bytes':size,'type':kind,'reason':reason,'provenance':self.owner(scope,digest)})
    def record(self,scope,data,kind,reason):self.record_digest(scope,sha(data),len(data),kind,reason)
    def scan(self,scope,data,depth=0):
        self.count+=1;self.total+=len(data)
        if depth and self.diagnostic:self.diagnostic.mark('nested-member',self.count)
        require(self.count<=MAX_MEMBERS and self.total<=MAX_TOTAL and len(data)<=MAX_FILE,'SCAN_LIMIT')
        require(depth<=MAX_DEPTH,'DEPTH_LIMIT')
        # Exact nested names checked before calling this function; do not print them.
        if PRIVATE_EXT.search(scope): self.record(scope,data,'path','potential-private-file')
        dg=sha(data);self.observed[dg]+=1
        for reason,pattern in SECRET:
            if pattern.search(data):
                documented=PUBLIC_DOCS.get((reason,dg))
                # An exact public file match alone is not a privacy waiver.
                # Annotate only the locked path, exact bytes and comment context.
                if documented and scope.endswith('!'+documented) and all(line.lstrip().startswith((b'*',b'//')) for line in data.splitlines() if pattern.search(line)):
                    self.record(scope,data,'content','public-documentation-pattern:'+reason)
                else:self.record(scope,data,'content',reason)
        k=fmt(data)
        if not k:return
        self.kinds[k]+=1
        origin=self.known(scope,sha(data))
        if k in ('pe-or-mz','elf','mach-o-or-class','wasm','font','pdf-document'):
            self.record(scope,data,k,'known-byte-source-review' if origin else 'unclassified-binary-or-document')
            if k in ('pe-or-mz','elf','mach-o-or-class','wasm') and re.search(br'Claude Code|codex-cli|@openai/codex|@anthropic-ai/claude-agent-sdk',data,re.I):
                self.record(scope,data,k,'potential-disallowed-binary-identity')
        if k=='opaque-container':
            self.record(scope,data,k,'opaque-container-review');return
        if k=='zip':
            if self.diagnostic:self.diagnostic.mark('nested-archive',self.count)
            self.record(scope,data,k,'known-container-recursed' if origin else 'nested-container-review')
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if zip_metadata(z):self.record(scope,data,k,'container-metadata-review')
                for name,i in zlist(z,True,diagnostic=self.diagnostic,phase='nested-archive').items():self.scan(scope+'!/'+name,zip_member(z,i),depth+1)
        elif k in ('tar','gzip'):
            if self.diagnostic:self.diagnostic.mark('nested-archive',self.count)
            self.record(scope,data,k,'known-container-recursed' if origin else 'nested-container-review')
            raw=data
            if k=='gzip':
                with gzip.GzipFile(fileobj=io.BytesIO(data)) as f:raw=f.read(MAX_FILE+1)
                require(len(raw)<=MAX_FILE,'GZIP_LIMIT')
            if fmt(raw)!='tar':
                if k=='gzip':self.scan(scope+'!/gzip-payload',raw,depth+1);return
                raise Refused('TAR_HEADER')
            roster=PathRoster();total=0;metadata=False
            with tarfile.open(fileobj=io.BytesIO(raw),mode='r:') as t:
                for ordinal,m in enumerate(t,1):
                    if self.diagnostic:self.diagnostic.mark('nested-archive',ordinal)
                    name=m.name.rstrip('/') if m.isdir() else m.name
                    roster.add(name,m.isdir());require(len(roster.explicit)<=MAX_MEMBERS,'TAR_COUNT')
                    metadata=metadata or bool(m.pax_headers)
                    if m.isdir():continue
                    require(m.isfile() and not m.issparse() and m.size<=MAX_FILE,'TAR_SPECIAL')
                    total+=m.size;require(total<=MAX_TOTAL,'TAR_LIMIT');f=t.extractfile(m);require(f is not None,'TAR_READ')
                    b=f.read(MAX_FILE+1);require(len(b)==m.size,'TAR_SIZE');self.scan(scope+'!/'+name,b,depth+1)
                metadata=metadata or bool(t.pax_headers) or len(raw)-t.offset<1024 or any(memoryview(raw)[t.offset:])
            if metadata:self.record(scope,data,k,'container-metadata-review')

# Keep exact locations local; safe report emits hashes or fixed source-family labels.
def audits(outer,manifest_file,delivery_file,source,diagnostic=None):
    diagnostic=diagnostic or AuditDiagnostic()
    require(RE_REV.fullmatch(source) is not None,'SOURCE')
    diagnostic.mark('delivery-receipt');receipt=load_json(bounded_bytes(delivery_file))
    diagnostic.mark('runtime-manifest');mb=bounded_bytes(manifest_file);manifest=load_json(mb)
    require(receipt['sourceRevision']==manifest['pair']==source and manifest['releaseQualified'] is False,'CANDIDATE_IDENTITY')
    require(receipt['release']['manifestSha256']==sha(mb),'MANIFEST_PIN')
    files=manifest['files'];diagnostic.mark('manifest-path-inventory')
    for i,name in enumerate(files,1):
        diagnostic.mark('manifest-path-inventory',i);require(path_key(name),'MANIFEST_PATH')
    diagnostic.mark('office-source-lock');office_bytes=bounded_bytes(Path(__file__).resolve().parent/'community-office-upstream-roster.json')
    require(sha(office_bytes)=='0fe4a809d9c352019b415145df9a8d1e772d676608c4d6677b7ec7f55987bb44','OFFICE_SOURCE_PIN')
    office=load_json(office_bytes)
    office_hashes={row['sha256'] for p in office['packages'] for row in p['files'].values()}
    known_node={'86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'}
    diagnostic.mark('w0-source-lock');w0_bytes=bounded_bytes(Path(__file__).resolve().parent.parent/'windows-document-runtime/inputs.lock.json')
    require(sha(w0_bytes)=='15097d47763485a9e4d67584ab1810500e94fbbb361d4366c51b8a23c327ef2e','W0_SOURCE_PIN')
    w0=load_json(w0_bytes)
    w0_original_hashes=set(w0['interpreter']['originalMembers'].values())
    source_assets={
        'da25f1327eb1dcc70c193897b5d7e00d31821d9518c0a49e073ff50d97a3f10a':'dsh-montserrat',
        '8a81ca6f05cb6831d5487e4b287ce5a625a718c39226b736f155900adc394166':'dsh-montserrat',
        '0f4a15e29a9535af580a64db967929a8d6b202fad9a467be390619a591d2c4c5':'dsh-montserrat',
        '1296f069e825de7933de7e8ac63672495cacce3f88f2dc45554dbcddbcbca60f':'official-pinned-skill-shadcn'
    }
    # Byte-proven source identity differs from the path scope of the
    # independently sealed W0/seed roster or expected Office/Node location.
    def known(scope,digest):
        return digest in office_hashes|known_node|w0_original_hashes or digest in source_assets
    def owner(scope,digest):
        if digest in source_assets:return source_assets[digest]
        if digest in office_hashes:return 'verified-office-upstream-byte'
        if digest in known_node:return 'verified-official-node-byte'
        if digest in w0_original_hashes:return 'verified-w0-original-byte'
        if scope.startswith('payload.zip!/native/document-processing/'):return 'sealed-w0-path-scope'
        if scope.startswith('payload.zip!/upstream/') and ('libreoffice-kit' in scope):return 'office-path-scope'
        if scope in ('node.exe','payload.zip!/bin/node.exe'):return 'node-path-scope'
        if scope in seed_names:return 'sealed-seed-archive'
        if any(scope.startswith(s+'!/') for s in seed_names):return 'sealed-seed-member-scope'
        return 'sealed-candidate-member'
    canonical=manifest.get('platformScope')=='win32-x64-canonical-standard-profile-candidate'
    require(canonical or manifest['profileStandardBundles'].get('schema',1)==1,'SEED_COUNT')
    try:
        seed_rows=canonical_seed_rows(manifest) if canonical else manifest['profileStandardBundles']['packages']
    except (ValueError, TypeError, KeyError, AttributeError):
        raise Refused('SEED_COUNT')
    seed_names={'payload.zip!/'+p['archive'] for p in seed_rows}
    scan=Scan(known,owner,diagnostic)
    diagnostic.mark('outer-input')
    with physical_file(outer,MAX_ZIP) as outer_file:
        diagnostic.mark('outer-hash');outer_size,outer_sha=stream_hash(outer_file);require(outer_size==receipt['delivery']['bytes'] and outer_sha==receipt['delivery']['sha256'],'OUTER_PIN');outer_file.seek(0)
        diagnostic.mark('outer-directory')
        with zipfile.ZipFile(outer_file) as z:
            oz=zlist(z,diagnostic=diagnostic,phase='outer-directory')
            diagnostic.mark('outer-descriptor');desc=load_json(zip_member(z,oz['carrier.json']))
            if zip_metadata(z):scan.record_digest('outer-carrier',outer_sha,outer_size,'zip','container-metadata-review')
            require(desc['carrierSourceRevision']==source and desc['release']==receipt['release'] and desc['files']==receipt['files'],'CARRIER_PIN')
            require(set(oz)=={'carrier.json',*desc['files']},'OUTER_CLOSURE')
            scan.scan('carrier.json',zip_member(z,oz['carrier.json']))
            for ordinal,(name,i) in enumerate(oz.items(),1):
                diagnostic.mark('outer-members',ordinal)
                if name in ('carrier.json','payload.zip'):continue
                b=zip_member(z,i);row_match(b,desc['files'][name],'bytes');scan.scan(name,b)
            diagnostic.mark('inner-materialize')
            with tempfile.TemporaryFile() as inner,z.open(oz['payload.zip']) as inp:
                h=hashlib.sha256();num=0
                for chunk in iter(lambda:inp.read(CHUNK),b''):
                    num+=len(chunk);require(num<=MAX_ZIP,'INNER_LIMIT');h.update(chunk);inner.write(chunk)
                pin=desc['files']['payload.zip'];require(num==pin['bytes'] and h.hexdigest()==pin['sha256']==desc['release']['archiveSha256'],'INNER_PIN');inner.seek(0)
                diagnostic.mark('inner-directory')
                with zipfile.ZipFile(inner) as n:
                    entries=zlist(n,strict_metadata=True,diagnostic=diagnostic,phase='inner-directory');require(set(entries)=={'pair-runtime-prototype.json',*files},'INNER_CLOSURE')
                    diagnostic.mark('inner-manifest');require(zip_member(n,entries['pair-runtime-prototype.json'])==mb,'MANIFEST_MEMBER')
                    scan.scan('payload.zip!/pair-runtime-prototype.json',mb)
                    audit=None
                    provenance_check=None
                    provenance_inputs={}
                    if canonical:
                        from community_notice_provenance import (ExactSource, verify_sealed_provenance, PROOF_MEMBER,
                            AUDIT_MEMBER, REVIEW_MEMBER, DELIVERY_NOTICE_SOURCES)
                        diagnostic.mark('package-provenance')
                        require(PROOF_MEMBER in entries and REVIEW_MEMBER in entries, 'PROVENANCE_MEMBER_MISSING')
                        needed={PROOF_MEMBER,AUDIT_MEMBER,REVIEW_MEMBER,seed_rows[0]['archive'],seed_rows[0]['memberRoster'],
                                *DELIVERY_NOTICE_SOURCES}
                        needed.update('upstream/'+p['path']+'/package.json' for p in manifest['packages'])
                    for ordinal,(name,i) in enumerate(entries.items(),1):
                        diagnostic.mark('inner-members',ordinal)
                        if name=='pair-runtime-prototype.json':continue
                        b=zip_member(n,i);row_match(b,files[name],'size')
                        if name=='release-info/community-binary-notice-audit.json':audit=load_json(b)
                        if canonical and name in needed:provenance_inputs[name]=b
                        scan.scan('payload.zip!/'+name,b)
                    require(audit and audit['sourceRevision']==source and audit['releaseQualified'] is False and audit['redistributionAuthorized'] is False,'AUDIT_PIN')
                    if canonical:
                        diagnostic.mark('package-provenance')
                        # Artifact bytes were already scanned/pinned above. Read
                        # only additional small source notice members as needed.
                        # The one bounded portable Provider is reclassified from
                        # its already captured bytes, not another full ZIP scan.
                        def source_member(name):
                            if name in provenance_inputs:return provenance_inputs[name]
                            require(name in files and files[name]['size']<=16*1024*1024,'PROVENANCE_MEMBER_BOUND')
                            value=zip_member(n,entries[name]);row_match(value,files[name],'size');return value
                        try:
                            provenance_check=verify_sealed_provenance(ExactSource(Path(__file__).resolve().parents[2],source),manifest,source_member,receipt['verifiedAssemblyManifestSha256'])
                        except (OSError,ValueError,TypeError,KeyError,AttributeError,tarfile.TarError):
                            raise Refused('PROVENANCE_CURRENT_SOURCE_OR_MEMBER')
        diagnostic.mark('outer-final-hash');outer_file.seek(0);require(stream_hash(outer_file)==(outer_size,outer_sha),'OUTER_CHANGED')
    diagnostic.mark('package-review');require(len(audit['embeddedStandardArchives'])==len(seed_names)==(6 if canonical else 5),'SEED_COUNT')
    if canonical:
        require(audit.get('schema')=='pair-community-candidate-notice-audit/v2' and audit.get('profileSchema')==2,'SEED_COUNT')
        for row, observed in zip(seed_rows, audit['embeddedStandardArchives']):
            require(all(observed.get(k)==row[v] for k,v in [('name','name'),('version','version'),('archive','archive'),('archiveSha256','sha256'),('memberRosterSha256','memberRosterSha256'),('verifiedMembers','memberCount')]),'SEED_COUNT')
    components=[*audit['runtimePackages'],*(c for seed in audit['embeddedStandardArchives'] for c in seed['components'])]
    # Report hash-indexed unresolved package rows, no potentially private names,
    # paths, metadata text or secret values. Review against separately authorized local source.
    unresolved=[]
    allowed_reasons={'unclassified-package-identity','missing-or-unclassified-license-declaration','license-expression-or-special-terms-review','no-package-local-notice-located','unclassified-nested-package-manifest'}
    for c in components:
        require(RE_HEX.fullmatch(c['manifestSha256']) and set(c['unresolved'])<=allowed_reasons and all(RE_HEX.fullmatch(n['sha256']) for n in c['noticeFiles']),'PACKAGE_REVIEW_METADATA')
        if c['unresolved']:
            unresolved.append({'id':sha((c['manifest']+'\0'+str(c.get('name'))+'\0'+str(c.get('version'))).encode()),'manifestSha256':c['manifestSha256'],'reasonCodes':c['unresolved'],'noticeSha256':[n['sha256'] for n in c['noticeFiles']]})
    require(len(unresolved)==audit['unresolvedPackageCount'] and len(unresolved)<=MAX_ROWS,'PACKAGE_AUDIT')
    source_asset_inventory={name:{'matchingAssets':sum(scan.observed[h] for h in assets),'matchingNotices':sum(bool(scan.observed[h]) for h in notes),'expectedNotices':len(notes),'sourceNoticePresentWhenUsed':not any(scan.observed[h] for h in assets) or all(scan.observed[h] for h in notes)} for name,(assets,notes) in SOURCE_ASSET_NOTICES.items()}
    return {'sourceAssetInventory':source_asset_inventory,'schema':'pair-community-exact-final-byte-audit/v2' if canonical else 'pair-community-exact-final-byte-audit/v1',**({'profileSchema':2,'noticeProvenance':provenance_check} if canonical else {}),'sourceRevision':source,'outerSha256':outer_sha,'outerBytes':outer_size,'innerSha256':desc['release']['archiveSha256'],'manifestSha256':sha(mb),'outerMembers':len(oz),'innerMembers':len(entries),'recursiveScannedMembers':scan.count,'recursiveExpandedBytes':scan.total,'magicCounts':dict(sorted(scan.kinds.items())),'findingCounts':dict(sorted(scan.flags.items())),'findings':scan.rows,'packageUnresolved':unresolved,'sourceAndTermsReviewOutstanding':True,'nonFileArchiveMetadataReviewOutstanding':True,'publicTransportAuthorized':False,'redistributionAuthorized':False,'releaseQualified':False}

if __name__=='__main__':
    diagnostic=AuditDiagnostic()
    try:
        require(len(sys.argv)==6,'ARGS')
        outer,manifest,receipt,source,out=sys.argv[1:];result=audits(Path(outer),Path(manifest),Path(receipt),source,diagnostic)
        diagnostic.mark('write-receipt');out_path=Path(out).absolute();require(out_path.parent.resolve(strict=True)==out_path.parent,'PHYSICAL_OUTPUT')
        with out_path.open('x',encoding='utf-8') as f: json.dump(result,f,sort_keys=True,separators=(',',':'));f.write('\n')
        diagnostic.mark('summary');print(json.dumps({k:result[k] for k in ('schema','sourceRevision','outerSha256','outerBytes','manifestSha256','recursiveScannedMembers','magicCounts','findingCounts','sourceAssetInventory','publicTransportAuthorized','redistributionAuthorized','releaseQualified')},separators=(',',':')))
    except Exception as error:
        print('Community exact-byte audit refused: '+json.dumps(diagnostic.failure(error),separators=(',',':')),file=sys.stderr);sys.exit(1)
