export function replaceOnce(source, before, after, label) {
  const start = source.indexOf(before);
  if (start < 0 || source.indexOf(before, start + before.length) !== -1) {
    throw Error(`${label} 的原版入口已变动（${before.split('\n')[0].slice(0, 72)}）`);
  }
  return source.slice(0, start) + after + source.slice(start + before.length);
}

export async function fetchSource(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error(`${url.pathname} · HTTP ${response.status}`);
  return response.text();
}
