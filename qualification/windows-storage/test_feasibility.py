"""Source-only tests; no claim of native Windows admission from a test double."""
from pathlib import Path
import runpy
import tempfile
import unittest

S=runpy.run_path(str(Path(__file__).resolve().parent/"synthetic_storage.py"))
Unavailable=S["Unavailable"]

class OrdinaryFailureTests(unittest.TestCase):
    def test_unavailable_parent_never_creates_fixture_or_falls_back(self):
        class UnavailableParent:
            def observe(self,*args,**kwargs):
                raise Unavailable("SYNTHETIC_UNAVAILABLE_PARENT")
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/"owned-fixture"
            with self.assertRaisesRegex(Unavailable,"SYNTHETIC_UNAVAILABLE_PARENT"):
                S["root_setup"](root,UnavailableParent())
            self.assertFalse(root.exists())

    def test_oversize_write_refused_without_creating_file(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"owned"
            with self.assertRaisesRegex(ValueError,"BOUNDED_WRITE"):
                S["exclusive_write"](p,b"x"*(S["MAX_BYTES"]+1))
            self.assertFalse(p.exists())

    def test_fixed_case_roster_rejects_unknown_case_before_observation(self):
        class NoObservation:
            def observe(self,*args,**kwargs):
                raise AssertionError("should not observe an unreviewed case")
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaisesRegex(ValueError,"UNREVIEWED_FIXTURE_CASE"):
                S["FixtureStore"](Path(d),"not-a-reviewed-case",NoObservation())
            self.assertEqual(list(Path(d).iterdir()),[])

    def test_unverified_opened_identity_is_refused_by_explicit_double(self):
        class DifferentIdentity(S["LogicObservation"]):
            def from_open_file(self,fd):
                return {"volumeSerial":"synthetic","fileId":"unverified"}
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"owned";p.write_bytes(b"synthetic")
            with self.assertRaisesRegex(ValueError,"OPENED_IDENTITY_MISMATCH"):
                S["fixed_read"](p,DifferentIdentity())
            self.assertEqual(p.read_bytes(),b"synthetic")

if __name__=="__main__":
    unittest.main()
