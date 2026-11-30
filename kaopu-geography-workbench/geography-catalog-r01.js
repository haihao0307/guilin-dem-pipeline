const toolbar = document.querySelector('.geo-filter');
const search = document.querySelector('#geo-search');
const empty = document.querySelector('#geo-empty');
const groups = Array.from(document.querySelectorAll('.geo-shelf section'));
const buttons = Array.from(toolbar.querySelectorAll('button'));
function refresh() {
  const category = buttons.find(button => button.getAttribute('aria-pressed') === 'true').dataset.category;
  const query = search.value.trim().toLowerCase();
  let matches = 0;
  for (const group of groups) {
    let count = 0;
    for (const card of group.querySelectorAll('.card')) {
      const show = (category === 'all' || category === group.dataset.category)
        && card.textContent.toLowerCase().includes(query);
      card.hidden = !show;
      if (show) count++;
    }
    group.hidden = count === 0;
    matches += count;
  }
  empty.hidden = matches > 0;
}
for (const button of buttons) {
  button.addEventListener('click', () => {
    for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
    refresh();
  });
}
search.addEventListener('input', refresh);

