import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { demoPassword, demoEmail, demoRoles, signIn, type Role } from './demo-auth'
import { applyAction, canAct, dateLabel, due, money, nameOf, pharmacyStatus, roles, seedDemo, summary, visibleRows, type Action, type Area, type Entry, type RecordData, type Store } from './hospital-demo'
import { actions, fieldsFor, mainAction, rowActions, success } from './hospital-forms'

const paths = {
  pulse: 'M2 12h5l3-7 4 14 3-7h5',
  mail: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm-2 3 10 6L22 8',
  lock: 'M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zm2 0V7a4 4 0 1 1 8 0v4m-4 4v2',
  eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  hidden: 'm3 3 18 18M10 6.2c.6-.1 1.3-.2 2-.2 6.4 0 10 6 10 6a16 16 0 0 1-2.7 3.1M6.3 7.6A17 17 0 0 0 2 12s3.6 6 10 6c1.4 0 2.7-.3 3.8-.7',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  external: 'M6 18 18 6M8 6h10v10',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM9 9a3 3 0 1 1 4 2.8c-.7.4-1 1-1 2.2m0 3h.01',
  shield: 'm12 22 5-3.5a8 8 0 0 0 3-6.5V6l-8-4-8 4v6a8 8 0 0 0 3 6.5zM9 12l2 2 4-4',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  people: 'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-7-7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zm5-3a3.5 3.5 0 0 1 0 7',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2zm2-2v4m10-4v4M3 10h18',
  file: 'M14 3H5v18h14V8zm0 0v5h5M8 12h8m-8 4h8',
  bed: 'M3 6v14m18 0v-8a2 2 0 0 0-2-2h-6v6m-10 0h18M6 10h4v3H6z',
  search: 'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-2 4 6 6',
  close: 'm6 6 12 12M18 6 6 18',
  exit: 'M10 4H4v16h6m-1-8h12m-4-4 4 4-4 4',
  menu: 'M3 6h18M3 12h18M3 18h18',
} as const

type IconName = keyof typeof paths
function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d={paths[name]} /></svg>
}

function Brand() {
  return <div className="flex items-center gap-3">
    <span className="grid size-11 place-items-center rounded-[13px] bg-primary text-white shadow-sm"><Icon name="pulse" size={27} /></span>
    <div><div className="text-[21px] leading-6 font-bold tracking-[-.045em] text-ink">CarePoint<span className="text-primary">.</span></div><div className="mt-0.5 text-sm leading-4 text-muted">Hospital Management</div></div>
  </div>
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title" onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose() }} className="m-auto max-h-[90dvh] w-[min(92vw,460px)] overflow-y-auto rounded-2xl border border-line bg-white p-6 text-ink shadow-2xl backdrop:bg-[#101f35]/55 sm:p-7">
    <div className="mb-4 flex items-center justify-between gap-4"><h2 id="dialog-title" className="text-xl font-semibold tracking-tight">{title}</h2><button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-canvas"><Icon name="close" /></button></div>
    {children}
  </dialog>
}

const control = 'flex h-[52px] w-full items-center gap-3 rounded-[9px] border border-[#dce3eb] bg-white px-3.5 text-muted shadow-[0_1px_2px_#14294107] focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20'
const primary = 'flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[9px] bg-primary px-4 py-3 text-sm font-semibold text-white shadow-[0_2px_4px_#0f6cbd27] transition-colors hover:bg-[#0b589d] disabled:cursor-not-allowed disabled:bg-[#526b83]'

function Login({ onEnter, attempts, setAttempts }: { onEnter: (role: Role) => void; attempts: Record<string, number>; setAttempts: (value: Record<string, number>) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState<'demo' | 'help' | 'password' | null>(null)
  const [role, setRole] = useState<Role>('Admin')
  const [imageFailed, setImageFailed] = useState(false)
  const locked = (attempts[email.trim().toLowerCase()] ?? 0) >= 5

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = signIn(email, password, attempts)
    if (result.ok) return onEnter(result.role)
    setAttempts(result.attempts)
    setError(result.message)
  }

  function enterPreview() {
    setEmail(demoEmail(role))
    setPassword(demoPassword)
    setError('')
    setDialog(null)
  }

  return <main className="grid min-h-dvh bg-white lg:grid-cols-[47%_53%]">
    <section className="flex min-h-dvh min-w-0 flex-col px-6 sm:px-10 lg:px-12 xl:px-[60px]">
      <header className="flex items-center pt-7 sm:pt-9 lg:pt-[42px]"><Brand /></header>
      <div className="flex flex-1 items-center justify-center py-12 lg:py-8">
        <div className="w-full max-w-[400px]">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-[#eaf4fc] px-3 py-1.5 text-xs font-semibold tracking-[.075em] text-[#105e9e] uppercase"><span className="size-1.5 rounded-full bg-primary" /> Workspace sign-in</div>
          <h1 className="text-[38px] leading-[1.08] font-bold tracking-[-.055em] text-ink sm:text-[42px]">Welcome back</h1>
          <p className="mt-3 text-[15px] leading-6 text-muted">Sign in to your CarePoint workspace.</p>
          <form onSubmit={submit} className="mt-8">
            <label htmlFor="email" className="mb-2 block text-sm font-semibold text-ink">Email address</label>
            <div className={control}><Icon name="mail" size={18} /><input id="email" type="email" autoComplete="username" required maxLength={254} placeholder="you@hospital.org" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted" /></div>
            <div className="mt-3 flex items-center justify-between gap-2"><label htmlFor="password" className="text-sm font-semibold text-ink">Password</label><button type="button" onClick={() => setDialog('password')} className="min-h-11 rounded text-right text-sm font-semibold text-primary hover:underline">Forgot password?</button></div>
            <div className={`${control} pr-1`}><Icon name="lock" size={18} /><input id="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} placeholder="Enter your password" value={password} onChange={(e) => { setPassword(e.target.value); setError('') }} className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none! placeholder:text-muted" /><button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'} className="grid size-11 place-items-center rounded-lg hover:bg-canvas"><Icon name={visible ? 'hidden' : 'eye'} size={18} /></button></div>
            {(error || locked) && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-[#B91C1C]">{error || 'This demo account is locked for this page session.'}</p>}
            <button type="submit" disabled={locked} className={`${primary} mt-6`}>Sign in <Icon name="arrow" size={18} /></button>
          </form>
          <div className="my-[22px] flex items-center gap-3 text-sm text-muted"><span className="h-px flex-1 bg-line" /> Just exploring? <span className="h-px flex-1 bg-line" /></div>
          <button type="button" onClick={() => setDialog('demo')} className="flex min-h-12 w-full items-center justify-center gap-2.5 rounded-[9px] border border-[#dce3eb] px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-canvas"><Icon name="grid" size={16} /> Try a demo account <Icon name="external" size={15} /></button>
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-x-4 border-t border-line py-3 text-sm text-muted lg:mb-3">
        <span>© {new Date().getFullYear()} CarePoint</span>
        <button type="button" onClick={() => setDialog('help')} className="flex min-h-11 items-center gap-2 rounded font-medium text-[#43566d] hover:text-primary"><Icon name="help" size={17} /> Need help?</button>
      </footer>
    </section>
    <aside aria-label="About CarePoint" className="relative isolate mx-4 mb-4 flex min-h-[510px] flex-col justify-between overflow-hidden rounded-[24px] bg-[#092541] p-8 text-white sm:p-11 lg:my-4 lg:ml-0 lg:mr-4 lg:min-h-[calc(100dvh-2rem)] xl:p-12">
      {!imageFailed && <img src={`${import.meta.env.BASE_URL}carepoint-corridor.png`} alt="" onError={() => setImageFailed(true)} className="absolute inset-0 -z-20 size-full object-cover object-[center_42%]" />}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(5,25,47,.30),transparent_29%,rgba(5,24,46,.14)_46%,rgba(6,26,48,.95)_88%,#081c34)]" />
      <div className="self-start rounded-full border border-white/35 bg-[#112c46]/90 px-3.5 py-2 text-xs font-semibold tracking-[.1em] uppercase"><span className="mr-2 inline-block size-2 rounded-full bg-[#65e7ce]" /> Connected hospital workspace</div>
      <div className="mt-40 max-w-[560px]">
        <div className="mb-5 h-1 w-10 rounded-full bg-[#60dac2]" />
        <h2 className="text-[clamp(2.35rem,3.45vw,3.55rem)] leading-[1.06] font-semibold tracking-[-.052em]">Better care starts<br />with a <span className="text-[#80e5d1]">connected team.</span></h2>
        <p className="mt-4 max-w-[420px] text-[15px] leading-[1.7] text-[#e1ebf5]">One workspace for patients, clinicians, and hospital operations, from the first appointment to discharge.</p>
        <div className="mt-7 flex items-center gap-2.5 border-t border-white/25 pt-5 text-sm font-medium text-[#e1ebf5]"><Icon name="shield" size={19} /> Designed around your role</div>
      </div>
    </aside>
    {dialog === 'demo' && <Dialog title="Try a demo account" onClose={() => setDialog(null)}>
      <p className="text-sm leading-6 text-muted">Choose a role to fill the sign-in form with sample credentials. No data is saved.</p>
      <label htmlFor="demo-role" className="mt-5 mb-2 block text-sm font-semibold">Workspace role</label>
      <select id="demo-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="mb-5 min-h-12 w-full rounded-lg border border-line bg-white px-3 text-sm">{demoRoles.map((item) => <option key={item}>{item}</option>)}</select>
      <button type="button" onClick={enterPreview} className={primary}>Use demo credentials <Icon name="arrow" size={17} /></button>
    </Dialog>}
    {dialog === 'password' && <Dialog title="Forgot your password?" onClose={() => setDialog(null)}><p className="text-sm leading-6 text-muted">This prototype doesn’t send reset emails. Use a demo account to fill in sample credentials, or reload the page to clear a demo lockout.</p><button type="button" className={`${primary} mt-5`} onClick={() => setDialog('demo')}>Choose a demo account</button></Dialog>}
    {dialog === 'help' && <Dialog title="Using the CarePoint demo" onClose={() => setDialog(null)}><p className="text-sm leading-6 text-muted">Select a demo role, fill the sample credentials, and sign in to explore the workspace. Role access and the five-attempt lockout are simulated on this page. Don’t enter real credentials or patient information.</p><button type="button" className={`${primary} mt-5`} onClick={() => setDialog('demo')}>Choose a demo account</button></Dialog>}
  </main>
}

type Page = 'Overview' | Area | 'Reports'
const pages: Record<Page, { icon: IconName; description: string; noun: string }> = {
  Overview: { icon: 'grid', description: 'A live view of your sample hospital workspace.', noun: 'Overview' },
  Users: { icon: 'shield', description: 'Manage staff profiles, workspace roles, and demo account status.', noun: 'Staff directory' },
  Patients: { icon: 'people', description: 'Register patients and review their visit history.', noun: 'Patient directory' },
  Doctors: { icon: 'people', description: 'Browse clinician profiles and manage working hours.', noun: 'Medical staff' },
  Appointments: { icon: 'calendar', description: 'Book, review, and cancel visits without double booking.', noun: 'Appointment schedule' },
  Consultations: { icon: 'file', description: 'Record assessments and send prescriptions or lab orders to the right team.', noun: 'Consultation log' },
  Nursing: { icon: 'pulse', description: 'Record and review patient vital signs.', noun: 'Vitals log' },
  Lab: { icon: 'file', description: 'Track test orders and publish results to the patient portal.', noun: 'Lab orders and results' },
  Pharmacy: { icon: 'file', description: 'Review stock, monitor expiry, and dispense prescriptions.', noun: 'Pharmacy records' },
  Admissions: { icon: 'bed', description: 'Manage bed availability, patient transfers, and discharges.', noun: 'Ward and bed management' },
  Billing: { icon: 'file', description: 'Create bills, record full or partial payments, and review receipts.', noun: 'Billing records' },
  Reports: { icon: 'grid', description: 'Review revenue and bed occupancy across the demo workspace.', noun: 'Operational summary' },
}
const navGroups: { label: string; items: Page[] }[] = [
  { label: 'Workspace', items: ['Overview', 'Patients', 'Doctors', 'Appointments'] },
  { label: 'Clinical care', items: ['Consultations', 'Nursing', 'Lab', 'Pharmacy', 'Admissions'] },
  { label: 'Administration', items: ['Billing', 'Reports', 'Users'] },
]
const segments: Partial<Record<Area, string[]>> = { Pharmacy: ['Stock', 'Order'], Admissions: ['Bed', 'History'], Billing: ['Bill', 'Receipt'] }
const segmentLabels: Record<string, string> = { Stock: 'Inventory', Order: 'Dispensing', Bed: 'Bed board', History: 'Admission history', Bill: 'Invoices', Receipt: 'Receipts' }
const patientLabels: Partial<Record<Page, string>> = { Overview: 'Patient portal', Appointments: 'My appointments', Lab: 'My lab reports', Billing: 'My bills' }
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold text-ink hover:bg-canvas'
const inputClass = 'min-h-11 w-full rounded-lg border border-[#dce3eb] bg-white px-3 py-2 text-sm text-ink'
const panel = 'rounded-xl border border-line bg-white shadow-[0_1px_2px_#14294108]'

function Badge({ value }: { value: string }) {
  const color = ['Pending', 'Expiring', 'Part paid', 'Low stock', 'Occupied'].includes(value) ? 'bg-amber-50 text-[#92400e]' : ['Cancelled', 'Locked', 'Expired', 'Out of stock'].includes(value) ? 'bg-red-50 text-[#B91C1C]' : 'bg-[#e8f5ed] text-[#166534]'
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{value}</span>
}

function describe(db: Store, area: Area, row: Entry): [string, string][] {
  const d = row.data
  const person = nameOf(db, 'Patients', d.patient)
  const date = d.date ? dateLabel(d.date) : ''
  switch (area) {
    case 'Users': return [['Role', d.role], ['Email', d.email]]
    case 'Patients': return [['Email', d.email], ['Phone', d.phone], ['Date of birth', dateLabel(d.dob)]]
    case 'Doctors': return [['Specialty', d.specialty], ['Working days', d.days], ['Hours', `${d.start}–${d.end}`]]
    case 'Appointments': return [['Patient', person], ['Visit', `${date} · ${d.time}`], ['Doctor', nameOf(db, 'Doctors', d.doctor)]]
    case 'Consultations': return [['Patient', person], ['Diagnosis', d.diagnosis], ['Visit date', date], ['Notes', d.notes], ['Prescription', d.prescription], ['Lab order', d.lab]]
    case 'Nursing': return [['Patient', person], ['Blood pressure', `${d.pressure} mmHg`], ['Recorded', date], ['Pulse', `${d.pulse} bpm`], ['Temperature', `${d.temperature} °C`], ['Oxygen saturation', `${d.oxygen}%`]]
    case 'Lab': return [['Patient', person], ['Ordered', date], ['Result notes', d.result], ['Consultation', d.consultation]]
    case 'Pharmacy': return d.kind === 'Stock' ? [['Quantity', `${d.quantity} units`], ['Expires', dateLabel(d.expiry)], ['Batch', d.batch]] : [['Patient', person], ['Item', nameOf(db, 'Pharmacy', d.stock)], ['Quantity', `${d.quantity} units`], ['Dispensed on', date]]
    case 'Admissions': return d.kind === 'Bed' ? [['Ward', d.ward], ['Patient', d.patient ? person : 'Unassigned'], ['Admitted', date]] : [['Patient', person], ['Date', date], ['From bed', d.from], ['To bed', d.to]]
    case 'Billing': return d.kind === 'Bill' ? [['Patient', person], ['Balance due', money(due(row))], ['Total', money(Number(d.total))], ['Paid', money(Number(d.paid))], ['Date', date]] : [['Patient', person], ['Amount', money(Number(d.amount))], ['Method', d.method], ['Invoice', d.bill], ['Date', date]]
  }
}

function downloadCsv(filename: string, rows: string[][]) {
  const text = rows.map((row) => row.map((cell) => `"${(/^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell).replaceAll('"', '""')}"`).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function RecordTable({ db, area, rows, onOpen }: { db: Store; area: Area; rows: Entry[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="p-6 text-sm text-muted">No records match this view. Try clearing your search or changing the filter.</p>
  const columns = describe(db, area, rows[0])
  return <table className="w-full table-fixed text-left text-sm">
    <thead className="bg-canvas text-muted"><tr><th scope="col" className="w-[39%] p-3 font-medium sm:w-[32%] sm:p-4">Record</th><th scope="col" className="w-[35%] p-3 font-medium sm:w-[24%] sm:p-4">{columns[0][0]}</th><th scope="col" className="hidden w-[24%] p-4 font-medium sm:table-cell">{columns[1][0]}</th><th scope="col" className="p-2 font-medium sm:p-4">Status</th></tr></thead>
    <tbody>{rows.map((row) => {
      const info = describe(db, area, row)
      return <tr key={row.id} className="border-t border-line hover:bg-[#fcfdff]"><td className="px-3 py-1 wrap-anywhere sm:px-4"><button type="button" className="min-h-11 rounded py-2 text-left font-semibold text-primary hover:underline" onClick={() => onOpen(row.id)}>{row.name}<span className="mt-0.5 block text-sm font-normal text-muted">{row.id}</span></button></td><td className="p-3 wrap-anywhere text-ink sm:p-4">{info[0][1] || '—'}</td><td className="hidden p-4 wrap-anywhere text-muted sm:table-cell">{info[1][1] || '—'}</td><td className="p-2 wrap-anywhere sm:p-4"><Badge value={area === 'Pharmacy' ? pharmacyStatus(row) : row.data.status} /></td></tr>
    })}</tbody>
  </table>
}

function Reports({ db }: { db: Store }) {
  const stats = summary(db)
  const occupancy = stats.beds ? Math.round(stats.occupied / stats.beds * 100) : 0
  const statsCards = [['Collected revenue', money(stats.revenue)], ['Outstanding balance', money(stats.outstanding)], ['Bed occupancy', `${occupancy}%`]]
  const breakdown = ['Cash', 'Card', 'UPI'].map((method) => ({ method, total: stats.payments.filter((row) => row.data.method === method).reduce((sum, row) => sum + Number(row.data.amount), 0) }))
  return <div className="grid gap-5">
    <div className="grid gap-3 sm:grid-cols-3">{statsCards.map(([label, value]) => <div key={label} className={`${panel} p-5`}><p className="text-sm font-medium text-muted">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight">{value}</p></div>)}</div>
    <div className="grid gap-5 xl:grid-cols-2">
      <article className={`${panel} p-5 sm:p-6`}><h2 className="font-semibold">Revenue by payment method</h2><p className="mt-1 text-sm text-muted">Totals from receipts recorded in this demo.</p><div className="mt-6 grid gap-4">{breakdown.map(({ method, total }) => <div key={method}><div className="mb-2 flex justify-between gap-3 text-sm"><span>{method}</span><strong>{money(total)}</strong></div><div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#edf2f7]"><div className="h-full rounded-full bg-primary" style={{ width: `${stats.revenue ? 100 * total / stats.revenue : 0}%` }} /></div></div>)}</div></article>
      <article className={`${panel} p-5 sm:p-6`}><h2 className="font-semibold">Bed occupancy by ward</h2><p className="mt-1 text-sm text-muted">{stats.occupied} occupied · {stats.vacant} available</p><div className="mt-6 grid gap-4">{[...new Set(db.Admissions.filter((row) => row.data.kind === 'Bed').map((row) => row.data.ward))].map((ward) => { const beds = db.Admissions.filter((row) => row.data.ward === ward); const occupied = beds.filter((row) => row.data.status === 'Occupied').length; return <div key={ward}><div className="mb-2 flex justify-between gap-3 text-sm"><span>{ward}</span><strong>{occupied} of {beds.length}</strong></div><div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#edf2f7]"><div className="h-full rounded-full bg-secondary" style={{ width: `${100 * occupied / beds.length}%` }} /></div></div> })}</div></article>
    </div>
  </div>
}

function WorkflowForm({ action, row, db, role, onClose, onSave }: { action: Action; row?: Entry; db: Store; role: Role; onClose: () => void; onSave: (db: Store) => void }) {
  const [error, setError] = useState('')
  const fields = fieldsFor(action, db, role, row)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as RecordData
    const result = applyAction(db, role, action, values, row?.id)
    if (!result.ok) return setError(result.error)
    onSave(result.store)
  }
  const title = action === 'userStatus' && row ? (row.data.status === 'Active' ? 'Lock account' : 'Unlock account') : actions[action]
  return <Dialog title={title} onClose={onClose}>
    {row && <p className="mb-4 text-sm text-muted">{row.name} · {row.id}{action === 'payment' ? ` · ${money(due(row))} due` : ''}</p>}
    {action === 'appointment' && <p className="mb-4 text-sm text-muted">Visits are 30 minutes. The time you select is the start of the visit.</p>}
    {!fields.length && <p className="mb-5 text-sm leading-6 text-muted">Confirm this change to the sample record. It only affects this demo session.</p>}
    <form onSubmit={submit} className="grid gap-4">
      {fields.map(({ key, label, type, options, optional, initial, min, max, step }) => <label key={key} className="grid gap-1.5 text-sm font-semibold">{label}{optional && <span className="sr-only"> (optional)</span>}{type === 'select' ? <select className={inputClass} name={key} required={!optional} defaultValue={initial ?? ''}><option value="">{options?.length ? 'Select an option' : 'No options available'}</option>{options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : type === 'textarea' ? <textarea name={key} required={!optional} maxLength={2000} rows={3} className={inputClass} defaultValue={initial} /> : <input name={key} type={type} required={!optional} min={min} max={max} step={step} maxLength={180} className={inputClass} defaultValue={initial} />}</label>)}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-[#B91C1C]">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 pt-1"><button type="button" className={secondary} onClick={onClose}>{fields.length ? 'Cancel' : 'Go back'}</button><button type="submit" className={`${primary} w-auto`}>{title}</button></div>
    </form>
  </Dialog>
}

function RecordDetails({ area, row, role, db, onClose, onAction, onDownload }: { area: Area; row: Entry; role: Role; db: Store; onClose: () => void; onAction: (action: Action) => void; onDownload: (filename: string, rows: string[][]) => void }) {
  const info = describe(db, area, row)
  const historyAreas: Area[] = ['Appointments', 'Consultations', 'Nursing', 'Lab', 'Admissions', 'Billing']
  const history = area === 'Patients' ? historyAreas.flatMap((item) => visibleRows(db, item, role).filter((record) => record.data.patient === row.id).map((record) => ({ id: record.id, name: record.name, type: item, date: record.data.date }))).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')) : []
  const receiptRows = area === 'Billing' && row.data.kind === 'Bill' ? visibleRows(db, 'Billing', role).filter((item) => item.data.bill === row.id) : []
  const receipt = (item: Entry) => onDownload(`${item.id}-receipt.csv`, [['Receipt', item.id], ...describe(db, 'Billing', item)])
  return <Dialog title={row.name} onClose={onClose}>
    <div className="mb-5 flex items-center justify-between gap-3"><span className="text-sm text-muted">{row.id}</span><Badge value={area === 'Pharmacy' ? pharmacyStatus(row) : row.data.status} /></div>
    <dl className="grid gap-3 text-sm">{info.filter(([, value]) => value).map(([label, value]) => <div key={label} className="border-b border-line pb-2"><dt className="font-semibold">{label}</dt><dd className="mt-1 whitespace-pre-wrap wrap-anywhere text-muted">{value}</dd></div>)}</dl>
    {area === 'Patients' && <div className="mt-5"><h3 className="font-semibold">Patient history</h3>{history.length ? <ul className="mt-2 grid gap-2">{history.map((item) => <li key={item.id} className="rounded-lg bg-canvas p-3 text-sm"><strong>{item.name}</strong><span className="mt-1 block text-muted">{item.type}{item.date ? ` · ${dateLabel(item.date)}` : ''}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted">No history is visible for this patient in your role.</p>}</div>}
    {receiptRows.length > 0 && <div className="mt-5"><h3 className="font-semibold">Payment receipts</h3><div className="mt-2 grid gap-2">{receiptRows.map((item) => <button type="button" key={item.id} className={`${secondary} justify-between`} onClick={() => receipt(item)}><span>{item.id} · {item.data.method}</span><span>{money(Number(item.data.amount))}</span></button>)}</div></div>}
    <div className="mt-5 flex flex-wrap gap-2">
      {rowActions(area, row).filter((action) => canAct(role, action)).map((action) => <button type="button" key={action} className={secondary} onClick={() => onAction(action)}>{action === 'userStatus' ? row.data.status === 'Active' ? 'Lock account' : 'Unlock account' : actions[action]}</button>)}
      {area === 'Billing' && row.data.kind === 'Receipt' && <button type="button" className={secondary} onClick={() => receipt(row)}>Download receipt</button>}
      {area === 'Lab' && row.data.status === 'Published' && <button type="button" className={secondary} onClick={() => onDownload(`${row.id}-report.csv`, [['Test', row.name], ...info])}>Download report</button>}
    </div>
  </Dialog>
}

function Workspace({ role, db, onChange, onExit }: { role: Role; db: Store; onChange: (db: Store) => void; onExit: () => void }) {
  const [page, setPage] = useState<Page>('Overview')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [segment, setSegment] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  const [form, setForm] = useState<{ action: Action; row?: Entry } | null>(null)
  const [toast, setToast] = useState('')
  const patient = role === 'Patient'
  const permitted = (item: Page) => item === 'Overview' || role === 'Admin' || roles[item].includes(role)
  const label = (item: Page) => patient ? patientLabels[item] ?? item : item
  const area = page === 'Reports' ? undefined : page === 'Overview' ? (['Appointments', 'Patients', 'Lab', 'Pharmacy', 'Billing', 'Consultations', 'Nursing'] as Area[]).find(permitted) : page
  const kinds = area ? segments[area] : undefined
  const currentKind = segment || kinds?.[0]
  const action = page === 'Overview' && patient ? 'appointment' : page === 'Overview' || page === 'Reports' ? undefined : mainAction[page]
  const rows = area ? visibleRows(db, area, role).filter((row) => !currentKind || row.data.kind === currentKind) : []
  const statusFor = (row: Entry) => area === 'Pharmacy' ? pharmacyStatus(row) : row.data.status
  const statuses = [...new Set(rows.map(statusFor))]
  const filtered = rows.filter((row) => (!filter || statusFor(row) === filter) && [row.id, row.name, statusFor(row), ...describe(db, area!, row).map(([, value]) => value)].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const detailRow = rows.find((row) => row.id === detail)
  const cards = (patient ? ['Appointments', 'Lab', 'Billing'] : ['Patients', 'Appointments', 'Admissions', 'Billing', 'Lab', 'Pharmacy', 'Nursing']).filter((item) => permitted(item as Area)).slice(0, 4) as Area[]
  const stats = summary(db)
  const expiryAlerts = page === 'Pharmacy' ? db.Pharmacy.filter((row) => row.data.kind === 'Stock' && ['Expiring', 'Expired'].includes(pharmacyStatus(row))).length : 0

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4500)
    return () => clearTimeout(timer)
  }, [toast])

  function select(next: Page) {
    if (!permitted(next)) return
    setPage(next); setFilter(''); setSegment(''); setQuery(''); setNavOpen(false); setDetail(null)
  }
  function download(filename: string, report: string[][]) { downloadCsv(filename, report); setToast('CSV downloaded.') }
  function exportReports() {
    const beds = db.Admissions.filter((row) => row.data.kind === 'Bed')
    download('carepoint-operational-report.csv', [['Metric', 'Value'], ['Collected revenue (INR)', (stats.revenue / 100).toFixed(2)], ['Outstanding balance (INR)', (stats.outstanding / 100).toFixed(2)], ['Occupied beds', String(stats.occupied)], ['Available beds', String(stats.vacant)], [], ['Bed', 'Ward', 'Status'], ...beds.map((row) => [row.name, row.data.ward, row.data.status])])
  }
  return <main className="min-h-dvh bg-canvas text-ink lg:grid lg:grid-cols-[248px_1fr]">
    <aside className="hidden flex-col gap-6 border-r border-line bg-white p-5 lg:flex">
      <Brand />
      <nav aria-label="Workspace" className="grid gap-4">
        {navGroups.map((group) => { const items = group.items.filter(permitted); return items.length ? <div key={group.label} className="grid gap-1"><p className="px-3 text-xs font-semibold tracking-wider text-muted uppercase">{group.label}</p>{items.map((item) => <button key={item} type="button" onClick={() => select(item)} aria-current={page === item ? 'page' : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm font-medium ${page === item ? 'bg-[#eaf4fc] font-semibold text-[#105e9e]' : 'text-muted hover:bg-canvas'}`}><Icon name={pages[item].icon} size={18} />{label(item)}</button>)}</div> : null })}
      </nav>
    </aside>
    <div className="min-w-0">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-7">
        <button type="button" aria-label="Toggle workspace navigation" aria-controls="workspace-nav" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)} className="grid size-11 place-items-center rounded-lg border border-line lg:hidden"><Icon name="menu" /></button>
        {page !== 'Reports' && <label className="order-last flex min-h-11 w-full max-w-md items-center gap-2 rounded-lg border border-line px-3 text-muted sm:order-none"><Icon name="search" size={18} /><span className="sr-only">Search visible records</span><input className="w-full min-w-0 rounded bg-transparent py-2 text-sm text-ink" value={query} placeholder="Search visible records…" onChange={(event) => setQuery(event.target.value)} /></label>}
        <div className="ml-auto flex items-center gap-3"><span className="rounded-full bg-[#e6f4f2] px-3 py-1 text-sm font-medium text-secondary">{role} preview</span><button type="button" className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-canvas" onClick={onExit}><Icon name="exit" size={18} /> Sign out</button></div>
        <nav id="workspace-nav" aria-label="Mobile workspace" className={`${navOpen ? 'grid' : 'hidden'} order-last w-full grid-cols-2 gap-1 border-t border-line pt-2 lg:hidden`}>{navGroups.flatMap((group) => group.items).filter(permitted).map((item) => <button key={item} type="button" onClick={() => select(item)} aria-current={page === item ? 'page' : undefined} className={`min-h-11 rounded-lg px-2 text-left text-sm font-medium ${page === item ? 'bg-[#eaf4fc] text-primary' : 'text-muted hover:bg-canvas'}`}>{label(item)}</button>)}</nav>
      </header>
      <section className="mx-auto max-w-[1340px] p-4 sm:p-7 lg:p-9">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><p className="mb-2 text-xs font-semibold tracking-widest text-primary uppercase">{patient ? 'Patient workspace' : 'CarePoint demo workspace'}</p><h1 className="text-3xl font-bold tracking-tight">{page === 'Overview' && !patient ? 'Workspace overview' : label(page)}</h1><p className="mt-2 text-sm text-muted">{page === 'Overview' && patient ? 'View your appointments, published lab reports, and bills in one place.' : pages[page].description}</p></div>
          {action && canAct(role, action) && <button type="button" className={`${primary} w-auto`} onClick={() => setForm({ action })}><span aria-hidden="true" className="text-lg leading-none">+</span>{actions[action]}</button>}
          {page === 'Reports' && <button type="button" className={`${primary} w-auto`} onClick={exportReports}>Export CSV</button>}
        </div>
        {page === 'Overview' && <>
          <div className="relative isolate mb-5 overflow-hidden rounded-xl bg-[#0b3457] px-5 py-6 text-white sm:px-7 sm:py-7"><svg aria-hidden="true" viewBox="0 0 270 100" className="absolute inset-y-0 right-3 -z-10 hidden h-full w-[45%] text-[#236489] sm:block"><path d="M0 66h78l13-18 15 36 23-68 22 61 12-11h107" fill="none" stroke="currentColor" strokeWidth="2" /></svg><p className="mb-2 text-xs font-semibold tracking-widest text-[#95e7d7] uppercase">Workspace at a glance</p><h2 className="text-2xl font-semibold tracking-tight">{patient ? 'Welcome, Maya Chen' : 'Hospital operations'}</h2><p className="mt-2 text-sm text-[#e1ebf5]">{new Intl.DateTimeFormat('en', { dateStyle: 'full' }).format(new Date())}</p></div>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map((item) => { const all = visibleRows(db, item, role); const value = item === 'Admissions' ? `${stats.occupied} / ${stats.beds}` : item === 'Billing' && !patient ? money(stats.revenue) : all.filter((row) => row.data.kind !== 'Receipt').length; return <button type="button" key={item} onClick={() => select(item)} className={`${panel} p-4 text-left hover:border-primary`}><span className="mb-3 grid size-10 place-items-center rounded-lg bg-[#eaf4fc] text-primary"><Icon name={pages[item].icon} size={19} /></span><span className="block text-2xl font-bold tracking-tight">{value}</span><span className="text-sm text-muted">{item === 'Admissions' ? 'Occupied beds' : item === 'Billing' && !patient ? 'Collected revenue' : label(item)}</span></button> })}</div>
        </>}
        {toast && <div role="status" className="fixed right-4 bottom-4 z-10 flex w-[min(26rem,calc(100%-2rem))] items-center justify-between gap-2 rounded-xl border border-[#b8ddc7] bg-[#e8f5ed] px-4 py-1 text-sm font-medium text-[#166534] shadow-lg"><span>{toast}</span><button type="button" className="grid size-11 shrink-0 place-items-center rounded-lg" aria-label="Dismiss notification" onClick={() => setToast('')}><Icon name="close" size={17} /></button></div>}
        {page === 'Reports' && <Reports db={db} />}
        {expiryAlerts > 0 && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-[#92400e]"><strong>{expiryAlerts} stock {expiryAlerts === 1 ? 'batch needs' : 'batches need'} attention.</strong> Expired batches can’t be dispensed. Filter Inventory by status to review them.</p>}
        {area && <div className={panel}>
          {kinds && <div className="flex flex-wrap gap-1 border-b border-line px-3 py-2" aria-label="Record view">{kinds.map((kind) => <button key={kind} type="button" aria-pressed={currentKind === kind} className={`min-h-11 rounded-lg px-3 text-sm font-semibold ${currentKind === kind ? 'bg-[#eaf4fc] text-primary' : 'text-muted hover:bg-canvas'}`} onClick={() => { setSegment(kind); setFilter('') }}>{segmentLabels[kind]}</button>)}</div>}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div><h2 className="font-semibold">{page === 'Overview' && area === 'Appointments' ? 'Appointment activity' : pages[area].noun}</h2><p className="mt-1 text-sm text-muted">{filtered.length} of {rows.length} records</p></div><select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)} className={`${inputClass} w-auto`}><option value="">All statuses</option>{statuses.map((status) => <option key={status}>{status}</option>)}</select></div>
          <RecordTable db={db} area={area} rows={filtered} onOpen={setDetail} />
        </div>}
        <p className="mt-5 text-sm text-muted">Demo workspace · Fictional data only. Changes reset when you reload.</p>
      </section>
    </div>
    {!form && area && detailRow && <RecordDetails area={area} row={detailRow} role={role} db={db} onClose={() => setDetail(null)} onAction={(next) => setForm({ action: next, row: detailRow })} onDownload={download} />}
    {form && <WorkflowForm action={form.action} row={form.row} db={db} role={role} onClose={() => setForm(null)} onSave={(next) => { onChange(next); setToast(success[form.action]); setFilter(''); setQuery(''); setForm(null) }} />}
  </main>
}

export default function App() {
  const [activeRole, setActiveRole] = useState<Role | null>(null)
  const [db, setDb] = useState(seedDemo)
  const [attempts, setAttempts] = useState<Record<string, number>>({})
  function changeRole(role: Role | null) { setActiveRole(role); window.scrollTo(0, 0) }
  return activeRole ? <Workspace role={activeRole} db={db} onChange={setDb} onExit={() => changeRole(null)} /> : <Login onEnter={changeRole} attempts={attempts} setAttempts={setAttempts} />
}
