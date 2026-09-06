import {
  Button,
  cn,
  Codicon,
  type ComputerUseStatus,
  host,
  type PocketLMStatus,
  type SystemRepairStatus,
  useValue
} from '@hermes/plugin-sdk'
import { useCallback, useEffect, useState } from 'react'

import { SYSTEM_DESTINATIONS } from './destinations'
import { useSystems } from './i18n'

type SystemAction = {
  disabled?: boolean
  help: string
  icon: string
  label: string
  run: () => void
}

export function skillListContains(value: unknown, name: string): boolean {
  if (!value || typeof value !== 'object') {return false}
  const skills = (value as { skills?: unknown }).skills

  if (!skills || typeof skills !== 'object') {return false}

  return Object.values(skills as Record<string, unknown>).some(group =>
    Array.isArray(group) && group.some(skill => String(skill) === name)
  )
}

function SystemRow({ action }: { action: SystemAction }) {
  return (
    <Button
      className="h-auto w-full justify-start gap-2 px-2 py-2 text-left"
      disabled={action.disabled}
      onClick={action.run}
      variant="ghost"
    >
      <Codicon className="shrink-0 text-(--ui-text-tertiary)" name={action.icon} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs text-(--ui-text-primary)">{action.label}</span>
        <span className="block truncate text-[0.6875rem] font-normal text-(--ui-text-tertiary)">{action.help}</span>
      </span>
      <Codicon className="shrink-0 text-(--ui-text-quaternary)" name="chevron-right" />
    </Button>
  )
}

export function SystemsPane() {
  const s = useSystems()
  const gateway = useValue(host.state.gateway)
  const model = useValue(host.state.model)
  const profile = useValue(host.state.profile)
  const online = gateway === 'open'
  const [computer, setComputer] = useState<ComputerUseStatus | null>(null)
  const [pocketlm, setPocketlm] = useState<PocketLMStatus | null>(null)
  const [repair, setRepair] = useState<SystemRepairStatus | null>(null)
  const [walletGuideInstalled, setWalletGuideInstalled] = useState<boolean | null>(null)
  const [platform, setPlatform] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [changingRuntime, setChangingRuntime] = useState(false)
  const [installingWallet, setInstallingWallet] = useState(false)
  const navigate = (path: string) => () => host.navigate(path)

  const checkSystems = useCallback(async () => {
    setChecking(true)

    const [nextComputer, nextPocketLM, nextRepair, nextSkills] = await Promise.allSettled([
      host.computerUseStatus(),
      host.pocketLM.status(),
      host.repair.status(),
      host.request('skills.manage', { action: 'list', profile })
    ])

    setComputer(nextComputer.status === 'fulfilled' ? nextComputer.value : null)
    setPocketlm(nextPocketLM.status === 'fulfilled' ? nextPocketLM.value : null)
    setRepair(nextRepair.status === 'fulfilled' ? nextRepair.value : null)
    setWalletGuideInstalled(nextSkills.status === 'fulfilled' ? skillListContains(nextSkills.value, 'mpp-agent') : null)
    setPlatform(nextComputer.status === 'fulfilled' ? nextComputer.value.platform : null)
    setChecking(false)
  }, [profile])

  useEffect(() => {
    void checkSystems()
  }, [checkSystems])

  const togglePocketLM = async () => {
    setChangingRuntime(true)

    try {
      setPocketlm(await host.pocketLM.control(pocketlm?.running ? 'stop' : 'start'))
    } finally {
      setChangingRuntime(false)
    }
  }

  const fixProblems = async () => {
    setFixing(true)

    try {
      const result = await host.repair.run()
      setRepair(result)

      if (result.restart_required) {
        await host.restartGateway()
      }

      host.notify({ kind: 'success', message: result.changed?.length ? result.changed.join(' · ') : s.healthy })
    } catch (error) {
      host.notifyError(error, s.fixProblems)
    } finally {
      setFixing(false)
    }
  }

  const openOrInstallWalletGuide = async () => {
    if (walletGuideInstalled) {
      host.navigate(SYSTEM_DESTINATIONS.wallet)

      return
    }

    setInstallingWallet(true)

    try {
      await host.request('skills.manage', {
        action: 'install',
        profile,
        query: 'official/payments/mpp-agent'
      })
      const readback = await host.request('skills.manage', { action: 'list', profile })

      if (!skillListContains(readback, 'mpp-agent')) {
        throw new Error(s.walletInstallUnverified)
      }

      setWalletGuideInstalled(true)
      host.notify({ kind: 'success', message: s.walletGuideInstalled })
      host.navigate(SYSTEM_DESTINATIONS.wallet)
    } catch (error) {
      host.notifyError(error, s.walletInstallFailed)
    } finally {
      setInstallingWallet(false)
    }
  }

  const statusLabel = (ready?: boolean | null, running?: boolean) =>
    ready ? s.ready : running ? s.starting : s.stopped

  const walletSupported = platform !== 'win32'

  const actions: SystemAction[] = [
    { help: s.browserHelp, icon: 'globe', label: s.browser, run: host.openBrowser },
    { help: s.toolsHelp, icon: 'tools', label: s.tools, run: navigate(SYSTEM_DESTINATIONS.tools) },
    { help: s.memoryHelp, icon: 'type-hierarchy', label: s.memory, run: navigate(SYSTEM_DESTINATIONS.memory) },
    { help: s.agentsHelp, icon: 'organization', label: s.agents, run: navigate(SYSTEM_DESTINATIONS.agents) },
    { help: s.automationHelp, icon: 'calendar', label: s.automation, run: navigate(SYSTEM_DESTINATIONS.automation) },
    {
      help: s.messagingHelp,
      icon: 'comment-discussion',
      label: s.messaging,
      run: navigate(SYSTEM_DESTINATIONS.messaging)
    },
    {
      disabled: installingWallet || !walletSupported,
      help: !walletSupported ? s.walletUnsupportedHelp : walletGuideInstalled ? s.walletHelp : s.walletSetupHelp,
      icon: 'credit-card',
      label: !walletSupported
        ? s.walletUnsupported
        : installingWallet
          ? s.walletInstalling
          : walletGuideInstalled
            ? s.wallet
            : s.walletSetup,
      run: () => void openOrInstallWalletGuide()
    },
    { help: s.connectionsHelp, icon: 'plug', label: s.connections, run: navigate(SYSTEM_DESTINATIONS.connections) },
    { help: s.healthHelp, icon: 'pulse', label: s.health, run: navigate(SYSTEM_DESTINATIONS.health) }
  ]

  return (
    <section aria-label={s.title} className="flex h-full min-h-0 flex-col bg-(--ui-bg-primary)">
      <header className="shrink-0 px-3 py-2">
        <div className="flex items-center gap-2">
          <Codicon className="text-(--ui-text-tertiary)" name="server-process" />
          <span className="text-xs font-semibold text-(--ui-text-primary)">{s.title}</span>
          <span className={cn('ml-auto text-[0.6875rem]', online ? 'text-(--ui-success)' : 'text-(--ui-warning)')}>
            {online ? s.online : s.offline}
          </span>
        </div>
        <div className="mt-1 truncate text-[0.6875rem] text-(--ui-text-tertiary)">
          {s.profile}: {profile || 'default'} · {s.model}: {model || '—'}
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
        <div className="mb-2 rounded-md border border-(--ui-border) bg-(--ui-bg-secondary) p-2">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="text-[0.6875rem] font-semibold uppercase tracking-wide text-(--ui-text-tertiary)">
              {s.runtime}
            </span>
            <Button
              className="ml-auto h-6 px-2 text-[0.6875rem]"
              disabled={checking}
              onClick={() => void checkSystems()}
              variant="ghost"
            >
              {s.refresh}
            </Button>
          </div>
          <Button
            className="mb-2 h-8 w-full text-xs font-semibold"
            disabled={fixing}
            onClick={() => void fixProblems()}
            variant={repair?.ready ? 'secondary' : 'default'}
          >
            <Codicon className="mr-1.5" name={repair?.ready ? 'pass-filled' : 'wrench'} />
            {fixing ? s.fixing : repair?.ready ? s.healthy : s.fixProblems}
          </Button>
          {repair && repair.issues.length > 0 && (
            <div className="mb-2 space-y-1 rounded border border-(--ui-warning) p-1.5 text-[0.6875rem] text-(--ui-warning)">
              {repair.issues.map(issue => <div key={issue.code}>{issue.label}: {issue.detail}</div>)}
            </div>
          )}
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <Codicon name="globe" />
              <span className="flex-1">{s.browser}</span>
              <span className={repair?.browser.ready ? 'text-(--ui-success)' : 'text-(--ui-warning)'}>
                {repair ? statusLabel(repair.browser.ready) : s.unavailable}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Codicon name="cloud" />
              <span className="flex-1">{s.openrouter}</span>
              <span className={repair?.openrouter.ready ? 'text-(--ui-success)' : 'text-(--ui-warning)'}>
                {repair ? statusLabel(repair.openrouter.ready) : s.unavailable}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Codicon name="device-desktop" />
              <span className="flex-1">{s.computer}</span>
              <span className={computer?.ready ? 'text-(--ui-success)' : 'text-(--ui-warning)'}>
                {computer ? statusLabel(computer.ready, computer.installed) : s.unavailable}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Codicon name="server-process" />
              <span className="min-w-0 flex-1 truncate">{s.pocketlm}</span>
              <span className={pocketlm?.ready ? 'text-(--ui-success)' : 'text-(--ui-warning)'}>
                {pocketlm ? statusLabel(pocketlm.ready, pocketlm.running) : s.unavailable}
              </span>
              <Button
                className="h-6 px-2 text-[0.6875rem]"
                disabled={!pocketlm?.installed || changingRuntime}
                onClick={() => void togglePocketLM()}
                variant="secondary"
              >
                {pocketlm?.running ? s.unload : s.load}
              </Button>
            </div>
            {pocketlm ? (
              <div className="ml-6 truncate text-[0.6875rem] text-(--ui-fg-muted)" title={pocketlm.source_path ?? undefined}>
                {pocketlm.backend ?? 'unknown backend'} · {pocketlm.format ?? 'unknown format'} · v
                {pocketlm.runtime_version ?? 'unknown'} · {pocketlm.source_commit?.slice(0, 8) ?? 'unversioned'}
                {pocketlm.source_dirty ? '+local changes' : ''}
              </div>
            ) : null}
          </div>
        </div>
        {actions.map(action => (
          <SystemRow action={action} key={action.label} />
        ))}
      </div>
    </section>
  )
}
