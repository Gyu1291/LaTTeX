const $ = id => document.getElementById(id)
const picker = $('picker')
const popover = $('preferences')
const model = $('model')
const effort = $('effort')
const key = 'lattex.modelPreferences'
let catalog = []

function load() {
  try { return JSON.parse(localStorage.getItem(key)) || {} }
  catch { return {} }
}

function label(value) {
  if (value === 'xhigh') return 'Extra high'
  return value.charAt(0).toUpperCase() + value.slice(1)
}

function selected() {
  return catalog.find(item => item.id === model.value)
}

export function selection() {
  const item = selected()
  if (!item) return {}
  const options = { model: item.id }
  if (item.efforts.includes(effort.value)) options.reasoningEffort = effort.value
  return options
}

function summary() {
  const name = selected()?.name ?? 'Model'
  const level = effort.value ? label(effort.value) : ''
  $('model-name').textContent = name
  $('effort-name').textContent = level
  const choice = selected() ? name + ' · ' + (level || 'Default effort') : 'Codex default'
  picker.title = 'Model and reasoning effort · ' + choice
  picker.setAttribute('aria-label', picker.title)
}

function save() {
  try { localStorage.setItem(key, JSON.stringify(selection())) }
  catch { $('model-hint').textContent = 'Chrome could not save this choice. It only applies to this panel.' }
}

function updateEfforts(preferred) {
  const item = selected()
  const levels = item?.efforts ?? []
  const fallback = item?.defaultEffort ? 'Default (' + label(item.defaultEffort) + ')' : 'Default'
  effort.replaceChildren(new Option(fallback, ''), ...levels.map(id => new Option(label(id), id)))
  if (levels.includes(preferred)) effort.value = preferred
  effort.disabled = !levels.length
  $('model-hint').textContent = !item ? 'Choose a model to set its reasoning effort.'
    : !levels.length ? 'This model uses a fixed reasoning effort.'
    : 'Higher effort can take longer and use more of your Codex allowance.'
  summary()
}

export function setModels(models, warning) {
  catalog = models
  const saved = load()
  model.replaceChildren(new Option('Codex default', ''), ...models.map(item => new Option(item.name, item.id)))
  if (models.some(item => item.id === saved.model)) model.value = saved.model
  $('choices').hidden = !models.length
  updateEfforts(saved.reasoningEffort)
  if (warning) {
    $('model-hint').textContent = warning
    return warning
  }
  if (saved.model && !selected()) return 'Your saved model is unavailable. Using the Codex default.'
  if (saved.reasoningEffort && !effort.value) return 'Your saved effort is unavailable. Using the model default.'
}

function position() {
  const offset = window.innerHeight - picker.getBoundingClientRect().top + 7
  popover.style.setProperty('--offset', offset + 'px')
}

popover.addEventListener('beforetoggle', event => {
  if (event.newState === 'open') position()
})
window.addEventListener('resize', () => {
  if (popover.matches(':popover-open')) position()
})
model.onchange = () => { updateEfforts(effort.value); save() }
effort.onchange = () => { summary(); save() }
