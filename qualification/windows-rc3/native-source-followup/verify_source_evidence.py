#!/usr/bin/env python3
"""Read-only source notice integrity check. No runtime or final ZIP claims."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
raw=(HERE/'source-evidence.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='983ecf4fd9076916b74fd781baa25e12c90f60b56ff487118dd61b7be58e1fea','Reviewed source evidence bytes changed'
d=json.loads(raw)
assert d['schema']=='pair-community-native-source-followup/v1' and all(v is False for v in d['flags'].values())
prior=HERE.parent/'community-host-notice-evidence.json'
assert hashlib.sha256(prior.read_bytes()).hexdigest()==d['previousEvidenceSha256']
assert len(d['sourceRefs'])==11 and len(d['notices'])==9
for r in d['sourceRefs']:
    assert r['sourceURL']==f"https://github.com/{r['repository']}/blob/{r['commit']}/{r['path']}"
    assert len(r['sha256'])==64 and len(r['gitBlobSha1'])==40
names=set()
for row in d['notices']:
    expected_reuse='../host-notices/sherpa-root-Apache-2.0.txt'
    name=row['file'];p=HERE/name
    assert name==expected_reuse if row.get('reusesExistingExactText') else name.startswith('notices/') and p.parent==HERE/'notices'
    assert name not in names;names.add(name)
    assert p.is_file() and not p.is_symlink()
    b=p.read_bytes();assert len(b)==row['bytes'] and hashlib.sha256(b).hexdigest()==row['sha256']
    assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==row['gitBlobSha1']
    assert row['sourceURL']==f"https://github.com/{row['repository']}/blob/{row['commit']}/{row['path']}"
assert names-{'../host-notices/sherpa-root-Apache-2.0.txt'}=={'notices/'+p.name for p in (HERE/'notices').iterdir()}
s=d['sherpa'];o=s['onnx'];m=s['publisherArchive'];n=o['publisherPrebuild']
assert m['verified'] and n['verified'] and m['count']==8 and len(m['members'])==8 and m['unpackedBytes']==sum(x['bytes'] for x in m['members'])==23453246
assert n['sha256']==o['expectedSha256'] and n['bytes']==o['expectedBytes']
assert s['derivedManifest']['sha256']==next(x['sha256'] for x in m['members'] if x['name']=='package/package.json')==s['registry']['expectedManifestSha256']
assert len(o['dllCorrespondence'])==2
for row in o['dllCorrespondence']:
    a=next(x for x in m['members'] if x['name']==row['sherpaMember'])
    b=next(x for x in n['members'] if x['name']==row['onnxMember'])
    assert row['exactPublisherByteMatch'] and row['sha256']==a['sha256']==b['sha256'] and row['bytes']==a['bytes']==b['bytes']
for row in o['noticeLineEndingCorrespondence']:
    b=(HERE/row['sourceText']).read_bytes();t=b.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
    assert hashlib.sha256(b).hexdigest()==row['sourceSha256']
    target=next(x for x in n['members'] if x['name']==row['publisherNoticeMember'])
    assert len(t)==row['publisherBytes']==target['bytes'] and hashlib.sha256(t).hexdigest()==row['publisherSha256']==target['sha256']
assert not d['privacySourceCandidates']['actualFinalFindingsMatched'] and not m['actualDistributionMembershipVerified'] and not o['finalMembershipVerified'] and not d['koffi']['finalMembershipVerified']
print('Source evidence verified: 8 new original notices + 1 existing exact text; 11 source refs; 2 exact publisher DLL and 2 notice byte transforms. No final qualification/transport/distribution approval.')
