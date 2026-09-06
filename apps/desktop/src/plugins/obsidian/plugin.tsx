import {
  type HermesPlugin,
  host,
  PALETTE_AREA,
  type PaletteContribution,
  ROUTES_AREA,
  type RouteContribution
} from '@hermes/plugin-sdk'

import {
  dismissTreePane,
  registerPaneCloser,
  revealTreePane
} from '@/components/pane-shell/tree/store'

import { ObsidianPage, ObsidianPane } from './obsidian'

const OBSIDIAN_PANE_ID = 'obsidian:obsidian-pane'

const plugin: HermesPlugin = {
  id: 'obsidian',
  name: 'Obsidian',
  description: 'Browse, search, edit, preview, and create notes in an Obsidian vault without leaving Hermes.',
  defaultEnabled: true,
  register(ctx) {
    ctx.registerMany([
      {
        id: 'obsidian-pane',
        area: 'panes',
        title: 'Obsidian',
        data: {
          placement: 'left',
          width: '290px',
          collapsible: true,
          showCloseButton: true,
          dock: { pane: 'sessions', pos: 'center', enforce: true }
        },
        render: () => <ObsidianPane />
      },
      {
        id: 'page',
        area: ROUTES_AREA,
        data: { path: '/obsidian' } satisfies RouteContribution,
        render: () => <ObsidianPage />
      },
      {
        id: 'open',
        area: PALETTE_AREA,
        data: {
          id: 'obsidian.open',
          label: 'Obsidian: Open vault',
          keywords: ['obsidian', 'vault', 'notes', 'markdown'],
          run: () => {
            revealTreePane(OBSIDIAN_PANE_ID)
            host.navigate('/obsidian')
          }
        } satisfies PaletteContribution
      }
    ])

    registerPaneCloser(OBSIDIAN_PANE_ID, () => dismissTreePane(OBSIDIAN_PANE_ID))
    // Calling with no closer unregisters this pane id.
    ctx.onDispose(() => registerPaneCloser(OBSIDIAN_PANE_ID))
  }
}

export default plugin
