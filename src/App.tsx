import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { demoPassword, demoEmail, demoRoles, signIn, type Role } from './demo-auth'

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

function Login({ onEnter }: { onEnter: (role: Role) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [attempts, setAttempts] = useState<Record<string, number>>({})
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

type PreviewModule = { title: string; icon: IconName; roles: Role[]; description: string; rows: [string, string, string][] }
const modules: PreviewModule[] = [
  { title: 'Users', icon: 'people', roles: ['Admin'], description: 'Staff users and workspace roles.', rows: [['Avery Morgan', 'Reception', 'Active'], ['Jordan Patel', 'Doctor', 'Active'], ['Lena Ortiz', 'Nurse', 'Active']] },
  { title: 'Patients', icon: 'people', roles: ['Reception', 'Doctor', 'Nurse'], description: 'Sample patient directory and registration records.', rows: [['Maya Chen', 'PT-1042 · Outpatient', 'Active'], ['Daniel Brooks', 'PT-1043 · General medicine', 'Active'], ['Nina Shah', 'PT-1044 · Inpatient', 'Admitted']] },
  { title: 'Doctors', icon: 'people', roles: ['Reception', 'Doctor', 'Nurse'], description: 'Clinician profiles and schedule previews.', rows: [['Dr. Jordan Patel', 'General medicine · Mon–Fri', 'Available'], ['Dr. Ellis Brown', 'Cardiology · Tue–Sat', 'Available']] },
  { title: 'Appointments', icon: 'calendar', roles: ['Reception', 'Doctor', 'Nurse', 'Patient'], description: 'Review scheduled visits and their status.', rows: [['Maya Chen', '09:00 · General medicine', 'Confirmed'], ['Daniel Brooks', '10:30 · Cardiology', 'Pending'], ['Nina Shah', '13:15 · General medicine', 'Cancelled']] },
  { title: 'Consultations', icon: 'file', roles: ['Doctor'], description: 'Preview consultations, prescriptions, and lab orders.', rows: [['Consultation CS-202', 'Maya Chen · Follow-up', 'Complete'], ['Consultation CS-203', 'Daniel Brooks · Initial visit', 'Pending']] },
  { title: 'Nursing', icon: 'pulse', roles: ['Nurse', 'Doctor'], description: 'Review sample vitals entries.', rows: [['Vitals VT-031', 'Nina Shah · Ward A', 'Complete'], ['Vitals VT-032', 'Maya Chen · Outpatient', 'Pending']] },
  { title: 'Lab', icon: 'file', roles: ['Lab', 'Doctor', 'Patient'], description: 'Review sample lab orders and reports.', rows: [['Complete blood count', 'Maya Chen · LAB-301', 'Complete'], ['Lipid panel', 'Daniel Brooks · LAB-302', 'Pending']] },
  { title: 'Pharmacy', icon: 'file', roles: ['Pharmacy'], description: 'Preview dispensing, stock, and expiry alerts.', rows: [['Stock line RX-101', '84 units · Shelf A1', 'Available'], ['Stock line RX-102', '12 units · Shelf B1', 'Expiring'], ['Prescription RX-348', 'Maya Chen · Outpatient', 'Dispensed']] },
  { title: 'Admissions', icon: 'bed', roles: ['Nurse', 'Reception', 'Doctor'], description: 'Preview bed allocation, transfers, and discharge status.', rows: [['Bed A-01', 'Nina Shah · Ward A', 'Occupied'], ['Bed A-02', 'Ward A', 'Available'], ['Bed B-01', 'Ward B', 'Available']] },
  { title: 'Billing', icon: 'file', roles: ['Cashier', 'Patient'], description: 'Review sample bills, payments, and receipts.', rows: [['Invoice INV-108', 'Maya Chen · Card', 'Paid'], ['Invoice INV-109', 'Daniel Brooks · UPI part payment', 'Part paid'], ['Invoice INV-110', 'Nina Shah · Cash', 'Pending']] },
  { title: 'Reports', icon: 'grid', roles: ['Cashier'], description: 'Preview hospital revenue and occupancy summaries.', rows: [['Revenue summary', 'Example period · ₹24,500', 'Complete'], ['Bed occupancy', 'Example ward · 1 of 3 beds', 'Complete']] },
]

function Workspace({ role, onExit }: { role: Role; onExit: () => void }) {
  const patient = role === 'Patient'
  const allowed = modules.filter((module) => role === 'Admin' || module.roles.includes(role))
  const [selected, setSelected] = useState('Overview')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const [navOpen, setNavOpen] = useState(false)
  const [detail, setDetail] = useState<[string, string, string] | null>(null)
  const [toast, setToast] = useState('')
  const active = allowed.find((module) => module.title === selected)
  const rows = (active ?? allowed.find((module) => module.title === 'Appointments') ?? allowed[0]).rows.filter((row) => !patient || row[0] === 'Maya Chen' || row[1].startsWith('Maya Chen'))
  const filtered = rows.filter((row) => (!filter || row[2] === filter) && row.join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  function select(title: string) { setSelected(title); setFilter(''); setQuery(''); setToast(''); setNavOpen(false) }
  function exportReport() {
    const csv = [['Record', 'Details', 'Status'], ...filtered].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'carepoint-sample-report.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setToast('Sample CSV downloaded.')
  }
  return <main className="min-h-dvh bg-canvas text-ink lg:grid lg:grid-cols-[248px_1fr]">
    <aside id="workspace-nav" className={`${navOpen ? 'flex' : 'hidden'} flex-col gap-6 border-r border-line bg-white p-5 lg:flex`}>
      <Brand />
      <nav aria-label="Workspace" className="grid gap-1">
        {[{ title: 'Overview', icon: 'grid' as const }, ...allowed].map(({ title, icon }) => <button key={title} type="button" onClick={() => select(title)} aria-current={selected === title ? 'page' : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm font-medium ${selected === title ? 'bg-[#eaf4fc] text-[#105e9e]' : 'text-muted hover:bg-canvas'}`}><Icon name={icon} size={18} />{title}</button>)}
      </nav>
    </aside>
    <div className="min-w-0">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-7">
        <button type="button" aria-label="Toggle workspace navigation" aria-controls="workspace-nav" aria-expanded={navOpen} onClick={() => setNavOpen(!navOpen)} className="grid size-11 place-items-center rounded-lg border border-line lg:hidden"><Icon name="menu" /></button>
        <label className="order-last flex min-h-11 w-full max-w-md items-center gap-2 rounded-lg border border-line px-3 text-muted sm:order-none"><Icon name="search" size={18} /><span className="sr-only">Search visible records</span><input className="w-full min-w-0 bg-transparent py-2 text-sm text-ink" value={query} placeholder="Search visible records…" onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="ml-auto flex items-center gap-3"><span className="rounded-full bg-[#e6f4f2] px-3 py-1 text-sm font-medium text-secondary">{role} preview</span><button type="button" className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-canvas" onClick={onExit}><Icon name="exit" size={18} /> Sign out</button></div>
      </header>
      <section className="mx-auto max-w-[1340px] p-4 sm:p-7 lg:p-9">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><div><p className="mb-2 text-xs font-semibold tracking-widest text-primary uppercase">CarePoint demo workspace</p><h1 className="text-3xl font-bold tracking-tight">{active?.title ?? (patient ? 'Patient portal' : 'Workspace overview')}</h1><p className="mt-2 text-sm text-muted">{active?.description ?? 'Explore your role’s workspace using fictional sample records.'}</p></div>{active?.title === 'Reports' && <button type="button" className={`${primary} w-auto`} onClick={exportReport}>Export CSV</button>}</div>
        {!active && <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{allowed.slice(0, 3).map((module) => <button type="button" key={module.title} onClick={() => select(module.title)} className="rounded-xl border border-line bg-white p-5 text-left hover:border-primary"><span className="mb-3 grid size-10 place-items-center rounded-lg bg-[#eaf4fc] text-primary"><Icon name={module.icon} /></span><span className="block text-2xl font-bold">{module.rows.filter((row) => !patient || row[0] === 'Maya Chen' || row[1].startsWith('Maya Chen')).length}</span><span className="text-sm text-muted">{module.title}</span></button>)}</div>}
        {toast && <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-[#15803D]">{toast}</p>}
        <div className="rounded-xl border border-line bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><h2 className="font-semibold">{active ? 'Sample records' : 'Recent activity'}</h2><select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value)} className="min-h-11 rounded-lg border border-line bg-white px-3 text-sm"><option value="">All statuses</option>{[...new Set(rows.map((row) => row[2]))].map((status) => <option key={status}>{status}</option>)}</select></div>
          <table className="w-full table-fixed text-left text-sm"><thead className="bg-canvas text-muted"><tr><th scope="col" className="w-[37%] p-3 font-medium sm:p-4">Record</th><th scope="col" className="w-[36%] p-3 font-medium sm:p-4">Details</th><th scope="col" className="p-3 font-medium sm:p-4">Status</th></tr></thead><tbody>{filtered.map((row) => <tr key={row[0]} className="border-t border-line"><td className="px-3 wrap-anywhere sm:px-4"><button type="button" onClick={() => setDetail(row)} className="min-h-11 rounded py-2 text-left font-semibold text-primary hover:underline">{row[0]}</button></td><td className="p-3 wrap-anywhere text-muted sm:p-4">{row[1]}</td><td className="p-2 sm:p-4"><span className={`inline-block rounded-full px-2 py-1 text-xs font-semibold ${['Pending', 'Expiring', 'Part paid'].includes(row[2]) ? 'bg-amber-50 text-[#92400e]' : row[2] === 'Cancelled' ? 'bg-red-50 text-[#B91C1C]' : 'bg-green-50 text-[#15803D]'}`}>{row[2]}</span></td></tr>)}</tbody></table>
          {!filtered.length && <p className="p-5 text-sm text-muted">No records match your search and filters.</p>}
        </div>
        <p className="mt-5 text-sm text-muted">UI preview only · No patient information is stored.</p>
      </section>
    </div>
    {detail && <Dialog title={detail[0]} onClose={() => setDetail(null)}><dl className="space-y-4 text-sm"><div><dt className="font-semibold">Details</dt><dd className="mt-1 text-muted">{detail[1]}</dd></div><div><dt className="font-semibold">Status</dt><dd className="mt-1 text-muted">{detail[2]}</dd></div></dl><button type="button" className={`${primary} mt-5`} onClick={() => setDetail(null)}>Done</button></Dialog>}
  </main>
}

export default function App() {
  const [activeRole, setActiveRole] = useState<Role | null>(null)
  function changeRole(role: Role | null) { setActiveRole(role); window.scrollTo(0, 0) }
  return activeRole ? <Workspace role={activeRole} onExit={() => changeRole(null)} /> : <Login onEnter={changeRole} />
}
