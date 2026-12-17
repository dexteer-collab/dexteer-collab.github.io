const query = document.querySelector('#query')
const cards = Array.from(document.querySelectorAll('.item'))
const empty = document.querySelector('#empty')
function filter() {
  const clean = value => value.toLowerCase().replace(/\s/g, '')
  const term = clean(query.value)
  let count = 0
  for (const item of cards) {
    const info = item.querySelector('.game-info') || item
    item.hidden = !clean(info.textContent).includes(term)
    if (!item.hidden) count++
  }
  empty.hidden = count > 0
  document.querySelector('[role=status]').textContent = count + (count === 1 ? ' game' : ' games')
}
query.addEventListener('input', filter)
window.addEventListener('pageshow', filter)
empty.querySelector('button').addEventListener('click', () => {
  query.value = ''
  filter()
  query.focus()
})
