"""Disposable native PAIR UI invitation probe using the official MCP Python SDK.

Read a synthetic test configuration via stdin; never print command paths,
private receipt content or credentials. The operator invokes the actual user
consent UI. Keep the real local session open while the browser revokes it.
"""
import asyncio
import json
import sys
from importlib.metadata import version
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


def payload(result):
    assert not result.isError, "Native tool did not complete"
    return result.structuredContent or json.loads(result.content[0].text)


async def probe(config):
    phase = "unclaimed"
    params = StdioServerParameters(command=config["command"], args=config["args"])
    expected = config["expected"]
    try:
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as native:
                init = await native.initialize()
                names = sorted(x.name for x in (await native.list_tools()).tools)
                build = config.get("purpose") == "build"
                base_tools = [
                    "kc_get_graph_summary", "kc_lint_vault", "kc_list_notes",
                    "kc_query_vault", "kc_read_note", "pair_kb_lite_evidence",
                    "pair_kb_lite_scope",
                ]
                extra = ["pair_kb_lite_prepare_draft", "pair_kb_lite_list_draft_sources", "pair_kb_lite_read_draft_source", "pair_kb_lite_submit_draft"] if build else []
                assert names == sorted(base_tools + extra)
                scope = payload(await native.call_tool("pair_kb_lite_scope", {}))
                assert scope["docVersions"] == [{
                    "docId": expected["docId"], "versionId": expected["versionId"]
                }]
                matches = payload(await native.call_tool(
                    "kc_query_vault", {"query": "Native QA calibration", "expand_hops": 0}
                ))
                assert any((row.get("rel_path") or row.get("path")) ==
                           "wiki/concepts/native-qa.md" for row in matches["results"])
                note = payload(await native.call_tool(
                    "kc_read_note", {"path": "wiki/concepts/native-qa.md"}
                ))
                ref = note["frontmatter"]["x-pair-evidence"][0]
                assert ref["docId"] == expected["docId"]
                assert ref["versionId"] == expected["versionId"]
                original = payload(await native.call_tool("pair_kb_lite_evidence", ref))
                assert original["sourceSha256"] == expected["sha256"]
                assert original["locatorQuality"] == "exact"
                assert "2.35 mm" in original["snippet"]
                draft_id = None
                if build:
                    assert scope["prepareAvailable"] and scope["template"] == expected["template"]
                    proposed = payload(await native.call_tool("pair_kb_lite_prepare_draft", {}))
                    assert proposed["draftCommitted"] and proposed["agentHandoff"]["status"] == "external-agent-bound"
                    draft_id = proposed["draftId"]
                    source_list = payload(await native.call_tool("pair_kb_lite_list_draft_sources", {"draftId": draft_id}))
                    assert expected["docId"] in json.dumps(source_list)
                    read = payload(await native.call_tool("pair_kb_lite_read_draft_source", {"draftId": draft_id, **ref}))
                    assert "2.35 mm" in json.dumps(read)
                    markdown = "\n".join([
                        "---", 'title: "External native synthetic proposal"', "type: concept",
                        'description: "QA only external private proposal"', "status: stable",
                        "generated:", '  by: "synthetic-external-sdk"', '  at: "2026-12-25T00:00:00Z"',
                        "x-pair-product:", '  product: "Synthetic only"', '  variant: "Fixture"',
                        '  topic: "Calibration"', '  conditions: "QA only"',
                        "sources:", "  - id: source-1",
                        '    resource: "/raw/' + ref["docId"] + "/" + ref["versionId"] + '.md"',
                        "x-pair-evidence:", '  - docId: "' + ref["docId"] + '"',
                        '    versionId: "' + ref["versionId"] + '"', '    anchorId: "' + ref["anchorId"] + '"',
                        "---", "", "# External native synthetic proposal", "",
                        "Synthetic selected source states 2.35 mm. This is only a private proposed Wiki page.", ""
                    ])
                    submitted = payload(await native.call_tool("pair_kb_lite_submit_draft", {
                        "draftId": draft_id, "pages": [{"path": "wiki/concepts/external-native-build.md", "markdown": markdown}]
                    }))
                    assert submitted["draftCommitted"] and not submitted.get("committed", False)
                    assert not payload(await native.call_tool("pair_kb_lite_scope", {}))["prepareAvailable"]
                phase = "claimed"
                print(json.dumps({
                    "sdk": "official MCP Python SDK " + version("mcp"),
                    "protocol": init.protocolVersion,
                    "tools": names,
                    "queryReadResolve": True, "sameSourceSha256": True,
                    "fixtureModel": True, "actualCloudModelCalls": 0,
                    **({"draftId": draft_id, "privateCandidate": True, "onePrepare": True} if build else {}),
                }), flush=True)
                # Browser clicks actual revoke. This line is not interpreted as
                # model content, command execution or any new authority.
                await asyncio.to_thread(sys.stdin.readline)
                phase = "revoke-requested"
                await asyncio.sleep(0.75)
                try:
                    await asyncio.wait_for(native.list_tools(), timeout=3)
                except Exception:
                    print(json.dumps({"oldConnectionClosed": True}), flush=True)
                    return
                raise AssertionError("Retired connection still responded")
    except BaseException:
        if phase == "revoke-requested":
            print(json.dumps({"oldConnectionClosed": True}), flush=True)
            return
        raise


if __name__ == "__main__":
    cfg = json.loads(sys.stdin.readline())
    asyncio.run(probe(cfg))
