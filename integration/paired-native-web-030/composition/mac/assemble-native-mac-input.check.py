#!/usr/bin/env python3
"""Check the packaged supervisor's exact arguments without running PAIR."""
from pathlib import Path
import importlib.util
import shutil
import subprocess
import tempfile
import unittest


class OrdinaryLaunch(unittest.TestCase):
    def test_ordinary_only(self):
        with tempfile.TemporaryDirectory(prefix="pair launch ") as q:
            root=Path(q).resolve()/"Resources"/"PAIRNEW"
            (root/"runtime").mkdir(parents=True)
            engineering=root/"product/packages/pair-rd-skill-center/content"
            engineering.mkdir(parents=True)
            unrelated=Path(q).resolve()/"outside-content"
            unrelated.mkdir()
            launcher=root/"launch-native-web.sh"
            shutil.copy2(Path(__file__).with_name(launcher.name),launcher)
            node=root/"runtime/node"
            node.write_text('#!/bin/sh\nprintf "%s\\n" "$PAIR_RND_CONTENT_ROOT" "$@"\n')
            node.chmod(0o700)
            env={"PATH":"/usr/bin:/bin","DSH_HOME":str(Path(q).resolve()/"profile"),
                 "PAIR_RND_CONTENT_ROOT":str(unrelated)}
            run=subprocess.run(["/bin/sh",launcher],env=env,capture_output=True,text=True,check=True)
            self.assertEqual(run.stdout.splitlines(),[
                str(engineering),
                str(root/"product/lib/bin.js"),"--profile","web",
                "--patch",str(root/"product.patch.yml"),
                "--patch",str(root/"product/pair-overlays/10-engineering.patch.yml"),
                "--patch",str(root/"product/pair-overlays/20-meeting.patch.yml"),
                "--no-open","--host","127.0.0.1","--port","0"])
            deny=subprocess.run(["/bin/sh",launcher,"--patch","30-knowledge.patch.yml"],
                                env=env,capture_output=True,text=True)
            self.assertEqual(deny.returncode,64)
            self.assertFalse(deny.stdout)
            missing=subprocess.run(["/bin/sh",launcher],env={"PATH":"/usr/bin:/bin"},capture_output=True,text=True)
            self.assertEqual(missing.returncode,64)
            self.assertFalse(missing.stdout)

            engineering.rmdir()
            for use_outside_link in (False,True):
                with self.subTest(use_outside_link=use_outside_link):
                    if use_outside_link:
                        engineering.symlink_to(unrelated,target_is_directory=True)
                    rejected=subprocess.run(["/bin/sh",launcher],env=env,capture_output=True,text=True)
                    self.assertEqual(rejected.returncode,78)
                    self.assertIn("Engineering content directory",rejected.stderr)
                    self.assertFalse(rejected.stdout)


class NavigationGlyphs(unittest.TestCase):
    def test_one_named_slot_only_and_source_map_column_preserved(self):
        assembler=Path(__file__).with_name("assemble-native-mac-input.py")
        spec=importlib.util.spec_from_file_location("_pair_icons_under_test",assembler)
        mod=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        originals=b"function MeetingPanelIcon(){return(0,react_jsx_runtime.jsx)(_deepseek_ai_dsh_client_ui_primitives.IconMicrophoneOutlineRegular,{size:18})}"
        capture=b";capture(_deepseek_ai_dsh_client_ui_primitives.IconMicrophoneOutlineRegular)"
        rule=mod.APPROVED_NAV["product/packages/pair-meeting-notes/lib/client.js"]
        result=mod.rewrite_nav_slots(originals+capture,rule["slots"])
        self.assertIn(b"IconListPenOutlineRegular   ,{size:18}",result)
        self.assertTrue(result.endswith(capture))
        self.assertEqual(len(result),len(originals+capture))
        with self.assertRaisesRegex(ValueError,"absent or ambiguous"):
            mod.rewrite_nav_slots(originals+originals,rule["slots"])


if __name__=="__main__":
    unittest.main()
