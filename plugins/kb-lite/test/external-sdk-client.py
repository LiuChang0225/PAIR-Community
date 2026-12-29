"""Official Python MCP ClientSession; synthetic QA data only.

Normal stdio_client mode is used by the optional POSIX connector test.
The bound-pipes mode uses SDK's symmetric stdio JSON-RPC codec directly
because the native PAIR Host (not the SDK) owns the scoped child transport.
"""
import asyncio
import json
import sys
from importlib.metadata import version
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.server.stdio import stdio_server

def payload(result):
    assert not result.isError, str(result.content)
    return result.structuredContent or json.loads(result.content[0].text)

async def check(read, write, doc, ver, source_hash):
    async with ClientSession(read, write) as client:
        initialized = await client.initialize()
        resources = await client.list_resources()
        assert len(resources.resources) == 1 and str(resources.resources[0].uri) == 'okf://vault/index.md'
        index = await client.read_resource(resources.resources[0].uri)
        assert len(index.contents) == 1 and 'delta' in index.contents[0].text.lower()
        assert 'unreferencedzzqx' not in index.contents[0].text
        catalog = payload(await client.call_tool('kc_read_note', {'path':'index.md'}))
        assert 'delta' in catalog.get('content',catalog.get('markdown','')).lower()
        summary = payload(await client.call_tool('kc_get_graph_summary', {'top_k':1}))
        assert len(summary['top_hubs']) <= 1
        tools = await client.list_tools()
        names = {t.name for t in tools.tools}
        assert {'pair_kb_lite_scope','kc_list_notes','kc_query_vault','kc_read_note','pair_kb_lite_evidence'} <= names
        assert not any(x in names for x in ('draft/approve','pair_kb_lite_approve','pair_kb_lite_import_selected'))
        scope = payload(await client.call_tool('pair_kb_lite_scope', {}))
        assert scope['docVersions'] == [{'docId':doc,'versionId':ver}]
        found = payload(await client.call_tool('kc_query_vault', {'query':'Delta socket calibration','expand_hops':0}))
        assert any('delta.md' in x.get('path',x.get('rel_path','')) for x in found['results'])
        n = payload(await client.call_tool('kc_read_note', {'path':'wiki/concepts/delta.md'}))
        assert '4.75 mm' in n.get('content',n.get('markdown',''))
        ref = n['frontmatter']['x-pair-evidence'][0]
        assert ref['docId'] == doc and ref['versionId'] == ver
        evidence = payload(await client.call_tool('pair_kb_lite_evidence', ref))
        assert evidence['sourceSha256'] == source_hash and '4.75 mm' in evidence['snippet']
        assert evidence['locatorQuality'] == 'exact'
        absent = payload(await client.call_tool('kc_query_vault', {'query':'unreferencedzzqx'}))
        assert absent['results'] == []
        return {'sdk':'official Python MCP SDK '+version('mcp'),'protocol':initialized.protocolVersion,
                'server':initialized.serverInfo.name,'tools':sorted(names),'sameSourceSha256':True,
                'indexResourceRead':True,'queryReadResolve':True,'negativeQueryEmpty':True,'noPublishTools':True}

async def main():
    if sys.argv[1]=='--bound-pipes':
        doc,ver,source_hash=sys.argv[2:]
        # Both SDK stdio transports carry the same JSON-RPC SessionMessage
        # streams. In this test Native PAIR owns the already-connected pipe;
        # ClientSession is the official actual protocol client.
        async with stdio_server() as (read,write):
            proof=await check(read,write,doc,ver,source_hash)
            print('PAIR_SDK_PROOF='+json.dumps(proof,ensure_ascii=False),file=sys.stderr,flush=True)
        return
    command, launcher, descriptor, doc, ver, source_hash = sys.argv[1:]
    parameters=StdioServerParameters(command=command,args=[launcher,descriptor])
    async with stdio_client(parameters) as (read,write):
        proof=await check(read,write,doc,ver,source_hash)
        print(json.dumps(proof,ensure_ascii=False))

asyncio.run(main())
