import unittest
import numpy as np
from run import forecast_rows

class TestQuantileChannels(unittest.TestCase):
    def test_q50_not_mean_and_exact_horizons(self):
        a=np.tile(np.array([50,91,92,93,94,95,96,97,98,99],dtype=np.float32),(20,1))
        rows=forecast_rows(a,[str(i) for i in range(20)])
        self.assertEqual([x["horizon"] for x in rows],[1,3,5,20])
        self.assertEqual(rows[0],dict(horizon=1,date="0",p10=91.,median=95.,p90=99.))
    def test_reject_nonpositive_unordered_nonfinite(self):
        for z in [0.,-1.,float("nan"),100.]:
            a=np.tile(np.arange(10,dtype=np.float32)+1,(20,1))
            a[0,1]=z
            with self.assertRaises(ValueError):
                forecast_rows(a,[str(i) for i in range(20)])
    def test_shape(self):
        with self.assertRaises(ValueError):forecast_rows(np.ones((19,10)),[])
if __name__=="__main__":unittest.main()
