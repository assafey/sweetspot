// The DE1 reports tank water height in millimetres. This lookup turns it into
// millilitres; the numbers are the DE1 tank's measured volume per mm, as used by
// the original de1app (water_tank_level_to_milliliters in de1plus/vars.tcl).
const MM_TO_ML = [
  0, 16, 43, 70, 97, 124, 151, 179, 206, 233, 261, 288, 316, 343, 371, 398, 426, 453, 481, 509,
  537, 564, 592, 620, 648, 676, 704, 732, 760, 788, 816, 844, 872, 900, 929, 957, 985, 1013, 1042,
  1070, 1104, 1138, 1172, 1207, 1242, 1277, 1312, 1347, 1382, 1417, 1453, 1488, 1523, 1559, 1594,
  1630, 1665, 1701, 1736, 1772, 1808, 1843, 1879, 1915, 1951, 1986, 2022, 2058,
];

export function tankMl(mm, offsetMm = 0) {
  if (mm == null || Number.isNaN(mm)) return null;
  const v = Math.max(0, mm + offsetMm);
  const i = Math.floor(v);
  if (i >= MM_TO_ML.length - 1) return MM_TO_ML[MM_TO_ML.length - 1];
  // interpolate between whole millimetres for a smoother readout
  const f = v - i;
  return Math.round(MM_TO_ML[i] + (MM_TO_ML[i + 1] - MM_TO_ML[i]) * f);
}
