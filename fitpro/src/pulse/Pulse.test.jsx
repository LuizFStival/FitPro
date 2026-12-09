// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import Pulse from './Pulse.jsx'
import { KEY_STORAGE, STORAGE } from './sync.js'
import { DAY } from './analysis.js'
let container, root
const now = Date.now()
const exercises = [{ index: 0, exercise_template_id: 'leg', title: 'Leg Press 45° (Máquina)', sets: [{ type: 'normal', weight_kg: 100, reps: 10 }] },
  { index: 1, exercise_template_id: 'abs', title: 'Abdominal (Máquina)', sets: [{ type: 'normal', weight_kg: 40, reps: 15 }] }]
const snapshot = { syncedAt: now, routines: [{ id: 'b', title: 'Treino B', exercises }], workouts: [10, 7, 4, 1].map((ago, i) => ({ id: String(i), routine_id: 'b', title: 'Treino B', start_time: new Date(now - ago * DAY).toISOString(), exercises })) }
beforeEach(() => {
  history.replaceState(null, '', '/')
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  vi.stubGlobal('fetch', vi.fn(async url => { const resource = new URL(url, 'http://localhost').searchParams.get('resource'); return { ok: true, json: async () => ({ [resource]: resource === 'routines' ? snapshot.routines : resource === 'workouts' ? snapshot.workouts : [], page_count: 1 }) } }))
  window.scrollTo = vi.fn()
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear() })
async function mount() { await act(async () => { root.render(<Pulse />) }) }
async function click(text) { const button = [...container.querySelectorAll('button')].find(b => b.textContent === text); expect(button).toBeTruthy(); await act(async () => button.click()) }

it('shows last load and total reps while collapsed and moves name editing exclusively to settings', async () => {
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot, preferences: {} }))
  await mount(); await click('Treinos')
  const exercise = container.querySelector('details.exercise')
  expect(exercise.open).toBe(false)
  expect(exercise.querySelector('.exercise-last').textContent).toContain('100 kg')
  expect(exercise.querySelector('.exercise-last').textContent).toContain('10 reps')
  expect(container.querySelector('input[name="name"]')).toBeNull()
  expect(container.textContent).not.toContain('ID Hevy:')
  expect(exercise.querySelector('.performance-value').textContent).toContain('1 × 10reps · 100 kg')
  await click('Config')
  expect(container.textContent).toContain('ID Hevy: leg')
  const form = container.querySelector('.exercise-name-form')
  form.querySelector('input').value = 'Meu leg press'
  await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(container.textContent).toContain('Nome salvo neste aparelho.')
  expect(JSON.parse(localStorage.getItem(STORAGE)).preferences.names.leg).toBe('Meu leg press')
  await click('Treinos')
  expect(container.querySelector('details.exercise summary strong').textContent).toBe('Meu leg press')
  expect(container.querySelector('.exercise-last').textContent).toContain('100 kg')
})

it('explains mixed progress when maximum load rises but total volume falls', async () => {
  const workouts = [7, 1].map((ago, i) => ({ id: `mixed-${i}`, routine_id: 'b', start_time: new Date(now - ago * DAY).toISOString(), exercises: [{ ...exercises[0], sets: (i ? [55, 55, 40, 40] : [50, 50, 50, 50]).map(weight_kg => ({ type: 'normal', weight_kg, reps: i ? 8 : 10 })) }] }))
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot: { ...snapshot, workouts }, preferences: {} }))
  await mount(); await click('Treinos')
  const exercise = container.querySelector('details.exercise')
  expect(exercise.querySelector('.exercise-last').textContent).toContain('32 reps')
  expect(exercise.querySelector('.mixed-progress').textContent).toContain('2.000 para 1.520 kg')
  expect(exercise.querySelectorAll('.compact-sets li')).toHaveLength(4)
  expect(exercise.querySelector('.progress-change').textContent).toContain('+5 kg máx. · -8 reps')
})

it('automatically consults Hevy with a remembered key and opens exercises in routine order', async () => {
  localStorage.setItem(KEY_STORAGE, 'fake-testing-key'); await mount()
  expect(fetch).toHaveBeenCalledTimes(4)
  expect(container.textContent).toContain('2 em atenção')
  await click('Treinos')
  expect([...container.querySelectorAll('details.exercise > summary strong')].map(e => e.textContent)).toEqual(exercises.map(e => e.title))
  expect(container.textContent).toContain('Próxima sessão #5')
  expect(container.querySelectorAll('details[open]')).toHaveLength(0)
  expect(container.textContent).toContain('3 sessões sem progresso')
  await click('Início')
  await click('Ver estagnação por treino →')
  expect(container.querySelectorAll('details.exercise')).toHaveLength(2)
  expect(container.textContent).toContain('Treino B')
})

it('refreshes on app resume but not on every navigation tab', async () => {
  localStorage.setItem(KEY_STORAGE, 'fake-testing-key')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  await mount()
  expect(fetch).toHaveBeenCalledTimes(4)
  await click('Treinos')
  await click('Estatísticas')
  await click('Config')
  expect(fetch).toHaveBeenCalledTimes(4)
  clock.mockReturnValue(now + 61000)
  await act(async () => window.dispatchEvent(new Event('focus')))
  expect(fetch).toHaveBeenCalledTimes(8)
})

it('loads the execution player only on request and removes it when the exercise closes', async () => {
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot, preferences: {} }))
  await mount(); await click('Treinos')
  expect(container.querySelector('iframe')).toBeNull()
  const exercise = container.querySelectorAll('details.exercise')[1]
  await act(async () => { exercise.open = true; exercise.dispatchEvent(new Event('toggle')) })
  const play = exercise.querySelector('.execution-play')
  expect(play.textContent).toContain('Ver execução')
  await act(async () => play.click())
  const player = exercise.querySelector('iframe')
  expect(player.src).toContain('https://www.youtube-nocookie.com/embed/5uTPwcdt4gQ')
  expect(player.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin')
  expect(player.title).toContain('Abdominal (Máquina)')
  expect(exercise.querySelector('.execution a')).toBeNull()
  expect(exercise.querySelector('.progress-status').compareDocumentPosition(player) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(exercise.querySelector('.stagnation-meter').getAttribute('aria-label')).toContain('3 sessões')
  expect(exercise.querySelector('.stagnation-meter').textContent).toContain('3 sem progresso')
  expect(exercise.querySelectorAll('.stagnation-meter-bars .filled')).toHaveLength(3)
  expect(exercise.querySelector('.exercise-extra').open).toBe(false)
  expect(exercise.querySelector('.progress-advice').textContent).toContain('mesma carga')
  await act(async () => { exercise.open = false; exercise.dispatchEvent(new Event('toggle')) })
  expect(container.querySelector('iframe')).toBeNull()
})

it('unifies plan and workout in Treinos while keeping A/B/C consistent in statistics', async () => {
  const routines = ['b', 'c', 'a'].map(id => ({ id, title: `Treino ${id.toUpperCase()}`, exercises }))
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot: { ...snapshot, routines }, preferences: {} }))
  await mount()
  expect([...container.querySelectorAll('nav button')].map(e => e.textContent)).toEqual(['Início', 'Treinos', 'Estatísticas', 'Config'])
  expect(container.textContent).not.toContain('Agenda semanal')
  await click('Treinos')
  expect([...container.querySelectorAll('.routine-choice > strong')].map(e => e.textContent)).toEqual(['Treino A', 'Treino B', 'Treino C'])
  await click('Estatísticas')
  expect([...container.querySelectorAll('[aria-label="Rotina da evolução"] button')].map(e => e.textContent)).toEqual(['Treino A', 'Treino B', 'Treino C'])
  expect(container.textContent).not.toContain('Esforço no treino')
  const rows = container.querySelectorAll('.og-plateau-row')
  expect(rows[1].textContent).toContain('2 em atenção')
  await act(async () => rows[1].click())
  expect(container.querySelector('.routine-choice[aria-pressed=true]').getAttribute('aria-label')).toBe('Treino B')
})

it('keeps last-good data and timestamp when a refresh fails', async () => {
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot, preferences: {} }))
  localStorage.setItem(KEY_STORAGE, 'fake-testing-key')
  fetch.mockResolvedValue({ ok: false, status: 429 }); await mount()
  expect(container.textContent).toContain('A Hevy limitou')
  expect(container.textContent).toContain('Treino B')
  expect(JSON.parse(localStorage.getItem(STORAGE)).snapshot.syncedAt).toBe(now)
})

it('filters routines without erasing history and persists the visibility setting', async () => {
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot, preferences: {} })); await mount()
  await click('Config')
  const checkbox = container.querySelector('.routine-toggle input')
  await act(async () => checkbox.click())
  await click('Início')
  await click('Ver estagnação por treino →')
  expect(container.textContent).toContain('Sem alertas recentes')
  const saved = JSON.parse(localStorage.getItem(STORAGE))
  expect(saved.preferences.active.b).toBe(false); expect(saved.snapshot.workouts).toHaveLength(4)
})

it('does not fetch without a key and disconnect removes only Pulse data', async () => {
  localStorage.setItem('gym_state_v1', 'untouched')
  await mount(); expect(fetch).not.toHaveBeenCalled()
  expect(container.textContent).toContain('Conecte seus treinos')
  expect(localStorage.getItem('gym_state_v1')).toBe('untouched')
})

it('replaces the inactive connection form with an exit link in demo mode', async () => {
  await act(async () => root.render(<Pulse previewSnapshot={snapshot} />))
  await click('Config')
  expect(container.querySelector('input[type="password"]')).toBeNull()
  const link = [...container.querySelectorAll('a')].find(a => a.textContent.includes('Sair da demonstração'))
  expect(link?.getAttribute('href')).toBe('./#settings')
  expect(fetch).not.toHaveBeenCalled()
  expect(localStorage.getItem(KEY_STORAGE)).toBeNull()
})


it('closes the other exercise and its player when a new exercise opens', async () => {
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot, preferences: {} }))
  await mount(); await click('Treinos')
  const [first, second] = container.querySelectorAll('details.exercise')
  await act(async () => { second.open = true; second.dispatchEvent(new Event('toggle')) })
  await act(async () => second.querySelector('.execution-play').click())
  expect(second.querySelector('iframe')).toBeTruthy()
  await act(async () => { first.open = true; first.dispatchEvent(new Event('toggle')) })
  expect(first.open).toBe(true)
  expect(second.open).toBe(false)
  expect(container.querySelector('iframe')).toBeNull()
  await act(async () => { const nested = first.querySelector('.exercise-extra'); nested.open = true; nested.dispatchEvent(new Event('toggle', { bubbles: true })) })
  expect(first.open).toBe(true)
})

it('shows per-routine past sessions with sets, reps and actual elapsed duration', async () => {
  const workouts = snapshot.workouts.map(w => ({ ...w, end_time: new Date(Date.parse(w.start_time) + 55 * 60000).toISOString() }))
  localStorage.setItem(STORAGE, JSON.stringify({ version: 1, snapshot: { ...snapshot, workouts }, preferences: {} }))
  await mount(); await click('Treinos')
  const history = container.querySelector('.workout-history')
  expect(container.querySelector('.routine-history > summary').textContent).toContain('4 sessões')
  expect(history.querySelector('summary').textContent).toContain('Sessão #4')
  expect(history.querySelector('summary').textContent).toContain('2 séries · 25 reps')
  expect(history.querySelector('summary').textContent).toContain('55 min')
  expect(history.querySelector('.past-exercise').textContent).toContain('100 kg × 10')
  await click('Estatísticas')
  expect(container.textContent).toContain('Tempo de treino')
})


it('keeps the gym view compact, with comparison details hidden and visual routine switching', async () => {
  const routines = ['a', 'b', 'c'].map(id => ({ id, title: `Treino ${id.toUpperCase()}`, exercises }))
  const workouts = [7, 1].map((ago, i) => ({ id: `up-${i}`, routine_id: 'a', start_time: new Date(now - ago * DAY).toISOString(), exercises: [{ ...exercises[0], sets: Array.from({ length: 4 }, () => ({ type: 'normal', weight_kg: 45, reps: i ? 12 : 11 })) }] }))
  const templates = [{ id: 'leg', primary_muscle_group: 'quadriceps', secondary_muscle_groups: [] }]
  await act(async () => root.render(<Pulse previewSnapshot={{ ...snapshot, routines, workouts, templates }} />))
  await click('Treinos')
  expect(container.querySelector('.routine-choice small').textContent).toContain('Quadríceps')
  expect(container.querySelector('.routine-history').open).toBe(false)
  const exercise = container.querySelector('details.exercise')
  await act(async () => { exercise.open = true; exercise.dispatchEvent(new Event('toggle')) })
  expect(exercise.querySelector('.exercise-last')).toBeNull()
  expect(exercise.querySelector('.performance-value').textContent).toContain('4 × 12reps · 45 kg')
  expect(exercise.querySelector('.progress-change').textContent).toContain('Mesma carga · +4 reps')
  expect(exercise.querySelector('.stagnation-meter').textContent).toContain('0 sem progresso')
  expect(exercise.querySelectorAll('.stagnation-meter-bars .filled')).toHaveLength(0)
  expect(exercise.querySelector('.exercise-extra').open).toBe(false)
  expect(exercise.querySelector('.exercise-extra table').textContent).toContain('48')
  expect(exercise.querySelector('.progress-rule').closest('details')).toBe(exercise.querySelector('.exercise-extra'))
  await act(async () => container.querySelectorAll('.routine-choice')[1].click())
  expect(container.querySelector('.routine-choice[aria-pressed=true]').getAttribute('aria-label')).toBe('Treino B')
  expect(container.querySelector('details.exercise[open]')).toBeNull()
  expect(container.querySelector('.progress-change')).toBeNull()
  expect(container.querySelector('.progress-advice').textContent).toContain('Use a execução anterior como referência')
})

it('shows Hevy cardio time, distance and speed instead of reporting no comparable sets', async () => {
  const cardio = { index: 0, exercise_template_id: 'cardio', title: 'Treadmill', sets: [{ type: 'normal', distance_meters: 3600, duration_seconds: 1800 }] }
  const routines = [{ id: 'c', title: 'Treino C', exercises: [cardio] }]
  const workouts = [7, 1].map((ago, i) => ({ id: `cardio-${i}`, routine_id: 'c', title: 'Treino C', start_time: new Date(now - ago * DAY).toISOString(), end_time: new Date(now - ago * DAY + 45 * 60000).toISOString(), exercises: [{ ...cardio, sets: [{ type: 'normal', distance_meters: i ? 3600 : 3000, duration_seconds: 1800 }] }] }))
  const templates = [{ id: 'cardio', title: 'Treadmill', primary_muscle_group: 'cardio' }]
  await act(async () => root.render(<Pulse previewSnapshot={{ syncedAt: now, routines, workouts, templates }} />))
  await click('Treinos')
  const exercise = container.querySelector('details.exercise')
  expect(exercise.querySelector('.exercise-last').textContent).toContain('3,6 km')
  expect(exercise.querySelector('.exercise-last').textContent).toContain('30 min')
  await act(async () => { exercise.open = true; exercise.dispatchEvent(new Event('toggle')) })
  expect(exercise.querySelector('.performance-value').textContent).toContain('3,6 kmem 30 min')
  expect(exercise.querySelector('.progress-change').textContent).toContain('3 km → 3,6 km')
  expect(exercise.querySelector('.progress-status').textContent).toContain('7,2 km/h')
  expect(exercise.querySelector('.exercise-extra').textContent).toContain('Distância')
  expect(container.textContent).not.toContain('Sem séries comparáveis')
  await click('Estatísticas')
  expect(container.querySelector('[aria-label="Métrica de evolução"]').textContent).toContain('DistânciaTempoVelocidade')
  expect(container.querySelector('.og-chart-summary').textContent).toContain('3,6 km')
})

it('shows the same exercise across current and removed routines for the selected period', async () => {
  const chartNow = +new Date(2026, 10, 25, 12)
  vi.spyOn(Date, 'now').mockReturnValue(chartNow)
  const workouts = [100, 48, 12, 4].map(ago => ({
    id: `chart-${ago}`,
    routine_id: ago === 4 ? 'b' : 'removed-b',
    title: ago === 4 ? 'Treino B' : 'Treino B antigo',
    start_time: new Date(chartNow - ago * DAY).toISOString(),
    exercises: [{ ...exercises[0], sets: [{ ...exercises[0].sets[0], weight_kg: ago === 100 ? 6 : ago === 4 ? 12 : 10 }] }],
  }))
  workouts.push({
    id: 'other-exercise',
    routine_id: 'removed-b',
    title: 'Treino B antigo',
    start_time: new Date(chartNow - 8 * DAY).toISOString(),
    exercises: [{ ...exercises[0], exercise_template_id: 'different-template' }],
  })
  await act(async () => root.render(<Pulse previewSnapshot={{ ...snapshot, syncedAt: chartNow, workouts }} />))
  await click('Estatísticas')
  const chart = container.querySelector('.og-progress')
  const period = chart.querySelector('[aria-label="Período da evolução"]')
  const choosePeriod = async text => act(async () => {
    [...period.querySelectorAll('button')].find(button => button.textContent === text).click()
  })
  expect(period.querySelector('[aria-pressed=true]').textContent).toBe('30 dias')
  expect(chart.textContent).toContain('2 sessões · toque')
  expect(chart.querySelector('.og-chart-summary strong').textContent).toContain('12 kg')
  await act(async () => chart.querySelector('.chart-i').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 34 })))
  expect(chart.querySelector('.ctip').textContent).toContain('10 kg · Treino B antigo')
  await choosePeriod('Semana')
  expect(chart.querySelector('.og-chart-summary')).toBeNull()
  expect(chart.textContent).toContain('no período selecionado')
  await click('Repetições')
  await choosePeriod('90 dias')
  expect(chart.textContent).toContain('3 sessões · toque')
  expect(chart.querySelector('.og-chart-summary strong').textContent).toContain('10 reps')
  expect(chart.querySelector('[aria-label="Métrica de evolução"] [aria-pressed=true]').textContent).toBe('Repetições')
  await choosePeriod('Desde o início')
  expect(chart.textContent).toContain('4 sessões · toque')
  await click('Carga')
  await act(async () => chart.querySelector('.chart-i').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 34 })))
  expect(chart.querySelector('.ctip').textContent).toContain('6 kg · Treino B antigo')
  await click('Só esta rotina')
  expect(chart.textContent).toContain('1 sessão · toque')
  expect(chart.textContent).toContain('Status nesta rotina · Primeira referência')
  expect(chart.querySelector('.chart-i polyline')).toBeNull()
})

it('shows the last comparable load from a removed routine on a fresh workout card', async () => {
  const previousWorkout = { ...snapshot.workouts.at(-1), routine_id: 'old-b', title: 'Treino B antigo' }
  localStorage.setItem(STORAGE, JSON.stringify({
    version: 1,
    snapshot: { ...snapshot, workouts: [previousWorkout] },
    preferences: {},
  }))
  await mount()
  await click('Treinos')
  const exercise = container.querySelector('details.exercise')
  expect(exercise.querySelector('summary').textContent).toContain('Referência de outro treino')
  expect(exercise.querySelector('.exercise-last').textContent).toContain('Treino B antigo')
  expect(exercise.querySelector('.exercise-last').textContent).toContain('100 kg')
  await act(async () => { exercise.open = true; exercise.dispatchEvent(new Event('toggle')) })
  expect(exercise.querySelector('.performance-value').textContent).toContain('1 × 10')
  const meter = exercise.querySelector('.stagnation-meter')
  expect(meter.textContent).toContain('Aguardando comparação')
  expect(meter.textContent).toContain('0 comparações')
  expect(meter.textContent).toContain('3 · atenção')
  expect(meter.textContent).toContain('6 · persistente')
  expect(meter.querySelectorAll('.stagnation-meter-bars .filled')).toHaveLength(0)
  expect(exercise.querySelector('.exercise-extra').textContent).toContain('100 kg máx. · 1 séries · 10 reps totais')
})

it('offers weekly, monthly and custom CSV exports from settings', async () => {
  await act(async () => root.render(<Pulse previewSnapshot={snapshot} />))
  await click('Config')
  const section = container.querySelector('.csv-export')
  expect(section.textContent).toContain('CSV para análise')
  expect(section.textContent).toContain('Esta semanaEste mêsPersonalizado')
  expect(section.textContent).toContain('séries para exportar')
  const custom = [...section.querySelectorAll('button')].find(button => button.textContent === 'Personalizado')
  await act(async () => custom.click())
  expect(section.querySelectorAll('input[type="date"]')).toHaveLength(2)
  expect(section.textContent).toContain('sem incluir sua chave da Hevy')
})

it('configures an equivalent variation and exposes its combined history in Treinos', async () => {
  const machine = { index: 0, exercise_template_id: 'machine', title: 'Supino Sentado (Máquina)', sets: [{ type: 'normal', weight_kg: 40, reps: 10 }] }
  const barbell = { index: 0, exercise_template_id: 'barbell', title: 'Bench Press', sets: [{ type: 'normal', weight_kg: 45, reps: 10 }] }
  const routines = [{ id: 'a', title: 'Treino A', exercises: [machine] }]
  const workouts = [
    { id: 'a1', routine_id: 'a', title: 'Treino A', start_time: new Date(now - 7 * DAY).toISOString(), exercises: [machine] },
    { id: 'a2', routine_id: 'a', title: 'Treino A', start_time: new Date(now - DAY).toISOString(), exercises: [barbell] },
  ]
  const templates = [{ id: 'machine', title: machine.title, primary_muscle_group: 'chest' }, { id: 'barbell', title: barbell.title, primary_muscle_group: 'chest' }]
  await act(async () => root.render(<Pulse previewSnapshot={{ syncedAt: now, routines, workouts, templates }} />))
  await click('Treinos')
  const exercise = container.querySelector('details.exercise')
  await act(async () => { exercise.open = true; exercise.dispatchEvent(new Event('toggle')) })
  await click('Marcar variação equivalente…')
  const section = container.querySelector('.exercise-equivalences')
  expect(section.querySelector('select').value).toBe('a')
  expect(section.querySelectorAll('select')[1].value).toBe('machine')
  expect(section.textContent).toContain('Supino Reto')
  await act(async () => section.querySelector('.equivalence-options input').click())
  await act(async () => section.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(section.textContent).toContain('Equivalências salvas neste aparelho.')
  await click('Treinos')
  expect(container.querySelector('.equivalence-badge').textContent).toContain('Supino Reto')
  expect(container.querySelector('.exercise-last').textContent).toContain('45 kg')
})
