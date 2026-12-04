import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  History,
  Menu,
  Moon,
  Palette,
  PlayCircle,
  Search,
  Sun,
  Timer,
  Trophy,
  Upload,
  UserRound,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { StatCard } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';

type PreviewTheme = 'light' | 'dark';

function PhoneFrame({ children, theme, title }: { children: React.ReactNode; theme: PreviewTheme; title: string }) {
  return (
    <div className={cn('overflow-hidden rounded-[24px] border shadow-sm', theme)}>
      <div className="border-b bg-card/80 px-3 py-2 text-[11px] text-muted-foreground">{title} · {theme}</div>
      <div className="min-h-[560px] bg-background text-foreground">{children}</div>
    </div>
  );
}

function DesktopFrame({ children, theme, title }: { children: React.ReactNode; theme: PreviewTheme; title: string }) {
  return (
    <div className={cn('overflow-hidden rounded-2xl border shadow-sm', theme)}>
      <div className="flex items-center justify-between border-b bg-card/80 px-4 py-2 text-xs text-muted-foreground">
        <span>{title}</span>
        <span className="capitalize">{theme} mode</span>
      </div>
      <div className="bg-background text-foreground">{children}</div>
    </div>
  );
}

function MockNav({ active }: { active: string }) {
  const items = ['Dashboard', 'Test library', 'History', 'Analytics', 'Settings'];
  return (
    <div className="hidden w-52 shrink-0 border-r bg-card/70 p-4 lg:block">
      <div className="mb-6 flex items-center gap-2 px-1">
        <div className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm"><BookOpenCheck className="size-4" /></div>
        <div><div className="text-sm font-semibold">ExamForge</div><div className="text-[11px] text-muted-foreground">Calm Focus</div></div>
      </div>
      <div className="space-y-1">
        {items.map((item) => (
          <div key={item} className={cn('rounded-lg px-3 py-2 text-sm', item === active ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground')}>{item}</div>
        ))}
      </div>
    </div>
  );
}

function MockTopBar({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b bg-background/90 px-4 py-3">
      <div className="flex items-center gap-2">
        <div className="grid size-8 place-items-center rounded-lg border lg:hidden"><Menu className="size-4" /></div>
        <div><div className="text-sm font-semibold">ExamForge</div><div className="text-[11px] text-muted-foreground lg:hidden">{label}</div></div>
      </div>
      <div className="flex items-center gap-2"><Badge variant="secondary">Local</Badge><div className="grid size-8 place-items-center rounded-lg border"><Sun className="size-4" /></div></div>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="flex min-h-full">
      <MockNav active="Dashboard" />
      <div className="min-w-0 flex-1">
        <MockTopBar label="Dashboard" />
        <div className="space-y-4 p-4 sm:p-5">
          <div className="rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Ready to practice</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">Welcome back, Rajan</h2>
            <p className="mt-1 text-sm text-muted-foreground">Local progress, resume points, and clear next actions.</p>
            <div className="mt-4 flex gap-2"><Button size="sm"><PlayCircle /> Resume</Button><Button size="sm" variant="outline"><Upload /> Import</Button></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Available tests" value={12} hint="Active library" icon={BookOpenCheck} />
            <StatCard label="Average score" value="78%" hint="+6 pts" icon={BarChart3} />
            <StatCard label="Best score" value="96%" hint="Personal best" icon={Trophy} />
            <StatCard label="In progress" value={1} hint="Resume ready" icon={Clock} />
          </div>
          <Card><CardHeader><CardTitle className="text-base">Recent activity</CardTitle></CardHeader><CardContent className="space-y-2">
            {[['General Knowledge', 'Passed · 100%', 'Today'], ['Computer Science', 'Passed · 90%', '2 days ago']].map(([n,s,w]) => (
              <div key={n} className="flex items-center justify-between rounded-xl border p-3 text-sm"><div><div className="font-medium">{n}</div><div className="text-xs text-muted-foreground">{w}</div></div><div className="font-medium text-primary">{s}</div></div>
            ))}
          </CardContent></Card>
        </div>
      </div>
    </div>
  );
}

function LibraryPreview() {
  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div className="flex items-end justify-between gap-3"><div><h2 className="text-2xl font-semibold tracking-tight">Test library</h2><p className="text-sm text-muted-foreground">Your imports and the shared device library.</p></div><Button size="sm"><Upload className="size-4" /> Import</Button></div>
      <div className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-3"><div className="md:col-span-1"><div className="mb-1 text-xs text-muted-foreground">Search</div><div className="relative"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" defaultValue="physics" /></div></div><div><div className="mb-1 text-xs text-muted-foreground">Subject</div><Select defaultValue="all"><option>All subjects</option></Select></div><div><div className="mb-1 text-xs text-muted-foreground">Difficulty</div><Select defaultValue="all"><option>All levels</option></Select></div></div>
      <section className="space-y-2"><div className="flex items-center justify-between"><h3 className="flex items-center gap-2 font-semibold"><UserRound className="size-4 text-primary" />Your Tests</h3><Badge variant="secondary">2</Badge></div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card><CardHeader className="pb-3"><div className="flex justify-between gap-2"><CardTitle className="text-base">Physics Mechanics</CardTitle><Badge variant="outline">v1</Badge></div><CardDescription>Imported by this profile</CardDescription><div className="flex gap-1.5 pt-1"><Badge variant="secondary">Imported by you</Badge><Badge variant="outline">Medium</Badge></div></CardHeader><CardContent className="flex justify-between items-center"><span className="text-xs text-muted-foreground">Not attempted</span><Button size="sm"><Timer className="size-4" /> Start</Button></CardContent></Card>
          <Card><CardHeader className="pb-3"><div className="flex justify-between gap-2"><CardTitle className="text-base">General Knowledge</CardTitle><Badge variant="outline">v2</Badge></div><CardDescription>Imported by this profile</CardDescription><div className="flex gap-1.5 pt-1"><Badge variant="secondary">Imported by you</Badge><Badge variant="outline">Easy</Badge></div></CardHeader><CardContent className="flex justify-between items-center"><span className="text-xs text-muted-foreground">Best 78%</span><Button size="sm"><Timer className="size-4" /> Start</Button></CardContent></Card>
        </div>
      </section>
      <section className="space-y-2"><div className="flex items-center justify-between"><h3 className="flex items-center gap-2 font-semibold"><BookOpenCheck className="size-4 text-primary" />Global Library</h3><Badge variant="secondary">6</Badge></div>
        <Card><CardHeader className="pb-3"><div className="flex justify-between gap-2"><CardTitle className="text-base">Computer Science Basics</CardTitle><Badge variant="outline">v1</Badge></div><CardDescription>Available on this device (shared library).</CardDescription><div className="flex gap-1.5 pt-1"><Badge variant="outline">Shared device</Badge><Badge variant="outline">Easy</Badge></div></CardHeader><CardContent className="flex justify-between items-center"><span className="text-xs text-muted-foreground">Best 92%</span><Button size="sm"><Timer className="size-4" /> Start</Button></CardContent></Card>
      </section>
    </div>
  );
}

function ExamPreview() {
  return (
    <div className="min-h-full bg-muted/30">
      <div className="border-b bg-background/95 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-sm font-semibold">General Knowledge Sampler</div><div className="text-xs text-muted-foreground">Question 4 of 8</div></div><div className="flex gap-2"><Badge variant="warning">14:32 left</Badge><Button size="sm">Submit</Button></div></div></div>
      <div className="grid gap-4 p-4 lg:grid-cols-[1fr_260px]">
        <Card><CardHeader><div className="flex flex-wrap gap-2"><Badge variant="default">Single choice</Badge><Badge variant="outline">2 marks</Badge><Badge variant="success">Saved</Badge></div><CardTitle className="text-base leading-relaxed">Which layer should validate imported test JSON before DB write?</CardTitle></CardHeader>
          <CardContent className="space-y-2">{['UI component only','Domain/service validation before transaction','SQLite triggers only','Main process only'].map((opt,i)=>(<label key={opt} className={cn('flex gap-3 rounded-xl border p-3 text-sm', i===1?'border-primary/40 bg-primary/5':'bg-card')}><span className={cn('mt-0.5 size-4 rounded-full border', i===1?'border-primary bg-primary':'border-input')} /> <span>{opt}</span></label>))}<div className="flex justify-between pt-2"><Button variant="outline" size="sm">Mark review</Button><Button size="sm">Save & next</Button></div></CardContent></Card>
        <Card><CardHeader className="pb-3"><CardTitle className="text-base">Palette</CardTitle></CardHeader><CardContent><div className="grid grid-cols-5 gap-2">{['A','A','M','C','N','V','N','N'].map((s,i)=>(<div key={i} className={cn('grid aspect-square place-items-center rounded-lg border text-xs font-semibold', s==='A'&&'border-success/30 bg-success/10 text-success', s==='M'&&'border-warning/30 bg-warning/10 text-warning', s==='C'&&'border-primary bg-primary/10 text-primary ring-2 ring-primary/20', s==='V'&&'bg-muted text-muted-foreground', s==='N'&&'text-muted-foreground')}>{i+1}</div>))}</div></CardContent></Card>
      </div>
    </div>
  );
}

function ResultsPreview() {
  return (
    <div className="space-y-4 p-4 sm:p-5">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Attempt result</p><h2 className="mt-2 text-2xl font-semibold tracking-tight">General Knowledge Sampler</h2><p className="text-sm text-muted-foreground">Summary first, details below.</p></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Score" value="16 / 16" hint="100%" icon={Trophy} /><StatCard label="Accuracy" value="100%" hint="8/8 answered" icon={CheckCircle2} /><StatCard label="Time" value="09:41" hint="of 12:00" icon={Clock} /><StatCard label="Result" value="Passed" hint="Passing 50%" icon={CheckCircle2} /></div>
      <Card><CardHeader><CardTitle className="text-base">Section performance</CardTitle></CardHeader><CardContent className="space-y-3">{[['General',100],['Logic',100]].map(([n,v])=>(<div key={String(n)}><div className="mb-1 flex justify-between text-sm"><span>{n}</span><span className="font-medium text-primary">{v}%</span></div><div className="h-2.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:`${v}%`}} /></div></div>))}</CardContent></Card>
      <div className="flex flex-wrap gap-2"><Button><History className="size-4" /> Review answers</Button><Button variant="outline"><PlayCircle className="size-4" /> Reattempt</Button><Button variant="ghost"><ArrowRight className="size-4" /> Back to library</Button></div>
    </div>
  );
}

function MobilePreview({ theme }: { theme: PreviewTheme }) {
  return (
    <PhoneFrame theme={theme} title="Android / small phone">
      <div className="border-b bg-background/95 px-4 pb-2 pt-[calc(0.5rem+20px)]">
        <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2"><div className="grid size-8 place-items-center rounded-lg border"><Menu className="size-4" /></div><span className="text-sm font-semibold">ExamForge</span></div><div className="grid size-8 place-items-center rounded-lg border">{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}</div></div>
      </div>
      <div className="space-y-3 p-4 pb-8">
        <div className="rounded-2xl border bg-primary/5 p-4"><div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Mobile-safe layout</div><div className="mt-1 text-lg font-semibold">No cramped header</div><p className="mt-1 text-sm text-muted-foreground">Top inset handles status bar/cutout. Content stays readable.</p></div>
        <Card><CardHeader className="pb-3"><CardTitle className="text-base">Help &amp; formats</CardTitle><CardDescription>TOC collapses on phones.</CardDescription></CardHeader><CardContent><details className="rounded-xl border bg-muted/30 p-3"><summary className="cursor-pointer text-sm font-medium">On this page</summary><div className="mt-2 space-y-1 text-sm text-muted-foreground"><div>Local profiles</div><div>Importing tests</div><div>JSON format</div><div>Backup & restore</div></div></details></CardContent></Card>
        <Card><CardContent className="p-4"><div className="text-sm font-medium">Tables / scrollbar</div><p className="mt-1 text-sm text-muted-foreground">Tables scroll inside cards; page scrollbar hidden but scrolling still works.</p></CardContent></Card>
      </div>
    </PhoneFrame>
  );
}

function Section({ id, title, desc, children }: { id: string; title: string; desc: string; children: (t: PreviewTheme) => React.ReactNode }) {
  return (
    <section id={id} className="space-y-3 scroll-mt-24">
      <div><h2 className="text-lg font-semibold tracking-tight">{title}</h2><p className="text-sm text-muted-foreground">{desc}</p></div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-2"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Light mode</div>{children('light')}</div>
        <div className="space-y-2"><div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dark mode</div>{children('dark')}</div>
      </div>
    </section>
  );
}

export function DesignPreviewPage() {
  const [tab, setTab] = useState<'all' | 'dashboard' | 'library' | 'exam' | 'results' | 'mobile'>('all');
  const show = (id: typeof tab) => tab === 'all' || tab === id;
  return (
    <div className="space-y-8">
      <div className="rounded-2xl border bg-card p-5">
        <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary"><Palette className="size-3.5" /> In-app theme preview</div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">Calm Focus — page & section preview</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">This uses the app's real components and theme tokens. Each section is shown in <span className="font-medium text-foreground">light</span> and <span className="font-medium text-foreground">dark</span> mode so you can judge the actual UI. Open real pages from the sidebar to compare live.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(['all','dashboard','library','exam','results','mobile'] as const).map((id) => (
            <Button key={id} size="sm" variant={tab===id?'secondary':'ghost'} onClick={()=>setTab(id)}>{id === 'all' ? 'All' : id[0]!.toUpperCase()+id.slice(1)}</Button>
          ))}
          <Button size="sm" variant="outline" asChild><Link to="/">Open real app</Link></Button>
        </div>
      </div>

      {show('dashboard') && <Section id="dashboard" title="Dashboard" desc="Hero, stat cards, recent activity. Calm hierarchy, teal actions, warm surfaces.">
        {(t) => <DesktopFrame theme={t} title="Dashboard">{<DashboardPreview />}</DesktopFrame>}
      </Section>}

      {show('library') && <Section id="library" title="Test Library" desc="Your Tests / Global Library sections, filters, card actions, ownership badge.">
        {(t) => <DesktopFrame theme={t} title="Test library">{<LibraryPreview />}</DesktopFrame>}
      </Section>}

      {show('exam') && <Section id="exam" title="Exam Screen" desc="Focused header/timer, clear option states, palette, no distracting motion.">
        {(t) => <DesktopFrame theme={t} title="Exam">{<ExamPreview />}</DesktopFrame>}
      </Section>}

      {show('results') && <Section id="results" title="Results" desc="Summary stats, section performance, clear next actions.">
        {(t) => <DesktopFrame theme={t} title="Results">{<ResultsPreview />}</DesktopFrame>}
      </Section>}

      {show('mobile') && <Section id="mobile" title="Mobile / Android" desc="Safe-area header, collapsible Help TOC, no cramped navbar on full-screen phones.">
        {(t) => <div className="mx-auto max-w-[390px]"><MobilePreview theme={t} /></div>}
      </Section>}

      <Card>
        <CardHeader><CardTitle className="text-base">How to use this preview</CardTitle><CardDescription>Compare with the real app.</CardDescription></CardHeader>
        <CardContent className="grid gap-3 text-sm text-muted-foreground md:grid-cols-2">
          <div className="rounded-xl border p-3"><div className="font-medium text-foreground">Light/Dark</div>Use the app theme toggle in the sidebar/header or Settings to switch the real app. This preview shows both modes side-by-side.</div>
          <div className="rounded-xl border p-3"><div className="font-medium text-foreground">What changed</div>Theme tokens now use a warm “Calm Focus” palette (teal primary, warm paper light mode, navy-slate dark mode), softer radius, and reduced-motion support.</div>
        </CardContent>
      </Card>
    </div>
  );
}

