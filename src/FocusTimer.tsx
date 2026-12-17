import { useEffect, useState, useSyncExternalStore } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { changeSetting, choosePhase, clockText, pauseTimer, phaseNames, settingLimits, startTimer, timeLeft, type Phase } from './timerState'
import { getTimer, setTimer, subscribeReminders } from './reminders'
import { errorMessage } from './platform'

const phases = Object.keys(phaseNames) as Phase[]

export function FocusTimer() {
  const timer = useSyncExternalStore(subscribeReminders, getTimer)
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  const running = timer.endsAt !== null
  useEffect(() => {
    setNow(Date.now())
    if (!running) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [running])
  const left = timeLeft(timer, now)
  const total = timer.settings[timer.phase] * 60_000
  const radius = 92
  const around = 2 * Math.PI * radius

  return <section className="workspace" aria-label="Focus timer">
    <div className="panel stack timer">
      <div className="view-head"><div><h2>Focus timer</h2><p className="muted">Work in short sessions with breaks. The timer keeps going while you use other parts of Prism.</p></div>
        <div className="muted view-meta">{timer.completedToday} focus session{timer.completedToday === 1 ? '' : 's'} today</div></div>
      <div className="segmented" role="group" aria-label="Timer type">{phases.map(phase => <button type="button" key={phase} className={phase === timer.phase ? 'selected' : ''} aria-pressed={phase === timer.phase} disabled={running} onClick={() => setTimer(choosePhase(timer, phase))}>{phaseNames[phase]}</button>)}</div>
      <div className="timer-dial">
        <svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r={radius} /><circle className="timer-progress" cx="100" cy="100" r={radius} strokeDasharray={around} strokeDashoffset={around * (1 - left / total)} /></svg>
        <div className="timer-clock" role="timer" aria-label={`${phaseNames[timer.phase]}, time left`}>{clockText(left)}</div>
      </div>
      <div className="button-row">
        <button type="button" className="action" onClick={() => setTimer(running ? pauseTimer(timer, Date.now()) : startTimer(timer, Date.now()))}>{running ? <><Pause size={16} /> Pause</> : <><Play size={16} /> {left < total ? 'Resume' : 'Start'}</>}</button>
        <button type="button" className="secondary" onClick={() => setTimer(choosePhase(timer, timer.phase))} disabled={!running && left === total}><RotateCcw size={15} /> Reset</button>
      </div>
      <fieldset className="timer-settings" disabled={running}><legend>Length in minutes</legend>{phases.map(phase => <label className="field" key={phase}><span>{phaseNames[phase]}</span>
        <input key={timer.settings[phase]} type="number" min={1} max={settingLimits[phase]} defaultValue={timer.settings[phase]} onChange={event => {
          // Keep the last valid length while a value is half typed, and say what is allowed.
          try { setTimer(changeSetting(timer, phase, event.target.valueAsNumber)); setError('') } catch (error) { setError(errorMessage(error)) }
        }} /></label>)}</fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <p className="muted">After four focus sessions, the next break is a long one.</p>
    </div>
  </section>
}
