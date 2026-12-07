export function normalizeMossCoat(values = {}) {
  const amount = name => Number.isFinite(values[name]) ? Math.max(0,Math.min(1,values[name])) : 1;
  return {coverage:amount('coverage'),height:amount('height'),paleAmount:amount('paleAmount')};
}

export function colonyStrength(coverage,height) {
  return .38*coverage+.62*Math.min(1,height/.26);
}

export function colonyThreshold(coverage) {
  return .98*(1-coverage)**.66;
}
