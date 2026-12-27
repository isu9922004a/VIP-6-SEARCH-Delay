import importlib.util
from pathlib import Path
import unittest
import numpy as np
spec=importlib.util.spec_from_file_location("chronos_run",Path(__file__).with_name("run.py"))
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
class TestNativeQuantiles(unittest.TestCase):
    def setUp(self):
        self.levels=[.001,.005]+[n/100 for n in range(1,100)]+[.995,.999]
        self.a=np.tile(np.arange(103,dtype=np.float32)+1,(1,20,1)).transpose(0,2,1)
        self.dates=[str(i) for i in range(20)]
    def test_exact_native_quantiles_and_horizons(self):
        rows=r.extract(self.a,self.levels,self.dates)
        self.assertEqual([x["horizon"] for x in rows],[1,3,5,20])
        self.assertEqual([rows[0][k] for k in ["p10","median","p90"]],[float(self.levels.index(x)+1) for x in [.1,.5,.9]])
    def test_reject_nonpositive_crossing_nan_shape(self):
        for value in [-1,0,1000,float("nan")]:
            a=self.a.copy();a[0,self.levels.index(.1),0]=value
            with self.assertRaises(ValueError):r.extract(a,self.levels,self.dates)
        with self.assertRaises(ValueError):r.extract(self.a[:,:,:19],self.levels,self.dates)
if __name__=="__main__":unittest.main()
