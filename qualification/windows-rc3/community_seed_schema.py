"""Independent structural checks of the existing canonical schema-2 catalog.

Does not admit a runtime. Native producer independently verifies the actual
component versions, source, per-platform pins and every archive/member byte.
"""
import re

NAMES = ('@pair/llm-provider-canonical', '@pair/document-processing', '@pair/kb-lite', '@pair/meeting-notes', '@pair/skill-center', '@pair/llm-provider-models-ui')
HEX = re.compile(r'[0-9a-f]{64}\Z')
VERSION = re.compile(r'\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?\Z')

def require(ok, code):
    if not ok: raise ValueError(code)

def canonical_seed_rows(manifest):
    require(manifest.get('platformScope') == 'win32-x64-canonical-standard-profile-candidate' and manifest.get('releaseQualified') is False, 'SEED_SCOPE')
    d = manifest['profileStandardBundles']; files = manifest['files']
    require(d.get('schema') == 2 and set(d) == {'schema','catalog','catalogSha256','packages','modelsPair'}, 'SEED_SCHEMA')
    require(d['catalog'] == 'pair-standard-seeds/catalog.json' and HEX.fullmatch(d['catalogSha256']) and files[d['catalog']]['sha256'] == d['catalogSha256'], 'SEED_CATALOG')
    rows = d['packages']
    require([r.get('name') for r in rows] == list(NAMES), 'SEED_NAMES')
    for r in rows:
        require(set(r) == {'name','version','archive','sha256','bytes','platforms','memberRoster','memberRosterSha256','memberCount'}, 'SEED_ROW')
        stem = r['name'][6:]
        require(VERSION.fullmatch(r['version']) and r['platforms'] == ['win32-x64'], 'SEED_PLATFORM_VERSION')
        require(r['archive'] == f"pair-standard-seeds/pair-{stem}-{r['version']}.tgz" and r['memberRoster'] == f'pair-standard-seeds/{stem}.members.json', 'SEED_PATH')
        require(HEX.fullmatch(r['sha256']) and HEX.fullmatch(r['memberRosterSha256']) and type(r['bytes']) is int and r['bytes'] > 0 and type(r['memberCount']) is int and r['memberCount'] > 0, 'SEED_PIN')
        require(files[r['archive']]['sha256'] == r['sha256'] and files[r['archive']]['size'] == r['bytes'] and files[r['memberRoster']]['sha256'] == r['memberRosterSha256'], 'SEED_ARCHIVE_ROSTER')
    b,u=rows[0],rows[-1]; p=d['modelsPair']; wires=p.get('wireSha256',{})
    require(b['version']==u['version'] and set(wires)=={'providerAccount','azureSetup'} and all(HEX.fullmatch(w) for w in wires.values()), 'SEED_MODEL_WIRE')
    require(p == dict(version=b['version'],backend=b['name'],backendSha256=b['sha256'],ui=u['name'],uiSha256=u['sha256'],uiMemberRosterSha256=u['memberRosterSha256'],uiMemberCount=u['memberCount'],wireSha256=wires), 'SEED_MODELS_PAIR')
    return rows
