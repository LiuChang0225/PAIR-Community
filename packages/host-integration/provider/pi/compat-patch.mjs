// Carry forward exact behavior of the pristine DSH RC4 pi-ai@1.9.0 patch.
// Upstream Pi v1.12.0 still does not round-trip this OpenAI-compatible field.
// Ported to the exact npm source bytes; only these two verified replacements.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const beforeSha256="528d9347477e0362545abf35a84a59bb8f5e74d3627011564f77b67f28c12a1c";
export const afterSha256="b6ea6be516096191b0f7f3ae8e64727370a3262a4f9f0152fc20cfe979788d0c";
const replacements=[
  ["                            if (!block.name && name) {\n                                block.name = name;\n                            }\n                            let delta = \"\";","                            if (!block.name && name) {\n                                block.name = name;\n                            }\n                            // PAIR preserves the RC4 OpenAI-compatible Gemini tool-call signature.\n                            const geminiThoughtSignature = toolCall.extra_content?.google?.thought_signature;\n                            if (typeof geminiThoughtSignature === \"string\" && geminiThoughtSignature.length > 0) {\n                                block.thoughtSignature = geminiThoughtSignature;\n                            }\n                            let delta = \"\";"],
  ["                    return {\n                        id: tc.id,\n                        type: \"function\",\n                        function: {\n                            name: tc.name,\n                            arguments: JSON.stringify(tc.arguments),\n                        },\n                    };","                    const geminiThoughtSignature = tc.thoughtSignature && !decodeLegacyToolCallReasoningDetail(tc.thoughtSignature)\n                        ? tc.thoughtSignature\n                        : undefined;\n                    return {\n                        id: tc.id,\n                        type: \"function\",\n                        function: {\n                            name: tc.name,\n                            arguments: JSON.stringify(tc.arguments),\n                        },\n                        ...(geminiThoughtSignature && { extra_content: { google: { thought_signature: geminiThoughtSignature } } }),\n                    };"],
];
export function patchCompat(source) {
  assert.equal(sha(source),beforeSha256,'Pi-AI package is not the pinned registry source');
  let text=source.toString('utf8');
  for(const [before,after] of replacements) {
    assert.equal(text.split(before).length,2,'Pi-AI compatibility port anchor drift');
    text=text.replace(before,()=>after);
  }
  assert.equal(sha(text),afterSha256,'Pi-AI compatibility port differs from reviewed output');
  return Buffer.from(text);
}
export function verifyPatchedCompat(source) {
  assert.equal(sha(source),afterSha256,'Pi-AI compatibility port missing or modified');
}
