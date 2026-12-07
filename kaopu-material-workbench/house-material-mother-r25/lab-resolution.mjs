const precisionEdges = Object.freeze({ '2K': 2560, '4K': 3840 });

export function frameForPrecision(preset, width, height) {
  if (preset === 'native') return null;
  if (preset === 'display') {
    const scale=globalThis.devicePixelRatio||1;
    return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
  }
  const edge = precisionEdges[preset];
  if (!edge) throw new RangeError('未知观察精度');
  width = Math.max(1, width);
  height = Math.max(1, height);
  const scale = edge / Math.max(width,height);
  return {width:Math.max(1,Math.round(width*scale)), height:Math.max(1,Math.round(height*scale))};
}
