import importlib.util
import unittest
import datetime
import os
import json
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("aligned_run",Path(__file__).with_name("run.py"))
aligned=importlib.util.module_from_spec(spec);spec.loader.exec_module(aligned)
class TestRun(unittest.TestCase):
    def test_cutoff(self):
        self.assertFalse(aligned.before_target("2000-01-01"))
        self.assertTrue(aligned.before_target("2099-01-01"))
    def test_exact_locked_model(self):
        self.assertEqual(aligned.LOCK["model"],"NeoQuasar/Kronos-small")
        self.assertEqual(len(aligned.MODEL_SHA),64)
        self.assertEqual(len(aligned.TOKENIZER_SHA),64)
    def test_reject_changed_history(self):
        c={"source":{},"historySignature":"incorrect","lookback":63,"inputStart":"2026-01-01","inputEnd":"2026-02-02","targetDates":["2099-01-01"]}
        with patch.object(aligned,"prepare_future",return_value=([{"date":"2026-01-01"}],["2099-01-01"])),patch.object(aligned,"signature",return_value="correct"):
            with self.assertRaisesRegex(ValueError,"frozen TimesFM"):
                aligned.gate(c,{})
if __name__=="__main__":unittest.main()
