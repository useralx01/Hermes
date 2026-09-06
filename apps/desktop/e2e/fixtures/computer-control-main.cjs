const path = require('node:path')
const { app, BrowserWindow } = require('electron')

if (process.env.HERMES_E2E_COMPUTER_USER_DATA) {
  app.setPath('userData', process.env.HERMES_E2E_COMPUTER_USER_DATA)
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 520,
    height: 320,
    show: true,
    title: 'Hermes Computer Control Fixture',
    webPreferences: { contextIsolation: true, sandbox: true },
  })
  await window.loadFile(path.join(__dirname, 'browser-control.html'))
  window.setTitle('Hermes Computer Control Fixture')
  console.log(`HERMES_COMPUTER_FIXTURE_READY pid=${process.pid}`)
})
