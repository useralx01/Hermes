import type { HermesPlugin } from '@hermes/plugin-sdk'

import { SYSTEMS_LOCALES } from './i18n'
import { SystemsPane } from './systems-pane'

const plugin: HermesPlugin = {
  id: 'systems',
  name: 'Systems',
  description: 'One in-app control surface for Hermes tools, memory, agents, automation, communication and health.',
  defaultEnabled: true,
  register(ctx) {
    ctx.i18n.register(SYSTEMS_LOCALES)
    ctx.register({
      id: 'systems-pane',
      area: 'panes',
      title: ctx.i18n.t('title'),
      data: {
        placement: 'left',
        width: '290px',
        collapsible: true,
        showCloseButton: false,
        hideOnly: true,
        dock: { pane: 'sessions', pos: 'center', enforce: true }
      },
      render: () => <SystemsPane />
    })
  }
}

export default plugin
