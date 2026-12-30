// Hand-calculated fixtures, outside the web app. Each row contains the
// disposition, entitlement, existing adjustment and remaining delta in cents.
export const answers = Object.freeze({
  'PAY-1042': ['proposed', 4500, 0, -9000],
  'PAY-1041': ['unchanged', 4500, -9000, 0],
  'PAY-1040': ['proposed', 4500, -3000, -6000],
  'PAY-1039': ['proposed', 4500, -10000, 1000],
  'PAY-1038': ['review', 1840, null, null],
  'PAY-1037': ['proposed', 3960, 0, -7040],
  'PAY-1036': ['unchanged', 4051, 0, 0],
  'PAY-1035': ['review', 3645, 0, null],
  'PAY-1034': ['proposed', 5040, 0, -3599],
  'PAY-1033': ['unchanged', 2880, 0, 0],
  'PAY-1032': ['proposed', 10200, -5000, -12000],
  'PAY-1031': ['review', 5850, -4545, null],
  'PAY-1030': ['proposed', 14250, -19000, 9500],
  'PAY-1029': ['unchanged', 11070, 0, 0],
  'PAY-1028': ['proposed', 4000, 0, -9600],
  'PAY-1027': ['review', 9000, -13050, null],
  'PAY-1026': ['proposed', 2300, 0, -5520],
  'PAY-1025': ['unchanged', 1350, -6300, 0],
  'PAY-1024': ['review', 7650, 0, null],
  'PAY-1023': ['proposed', 0, 0, -2339],
  'PAY-1022': ['unchanged', 900, 0, 0],
  'PAY-1021': ['proposed', 8100, -7320, 2460],
  'PAY-1020': ['review', null, 0, null],
  'PAY-1019': ['unchanged', 4050, -11250, 0],
});
for (const row of Object.values(answers)) Object.freeze(row);
