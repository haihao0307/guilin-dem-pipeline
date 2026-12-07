import { replaceOnce } from './source-patch.mjs';

export function specializeRockShape(source, variant) {
  if (![0, 1, 2].includes(variant)) throw Error('未知石形');
  return replaceOnce(
    source,
    'uniform int uKaopuShapeVariant;',
    `const int uKaopuShapeVariant = ${variant};`,
    '岩石兼容着色器',
  );
}
