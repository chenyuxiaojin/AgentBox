import { existsSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { state, root } from './config.mjs'
import { run, windows } from './system.mjs'

// The shortcut re-enters start, so it also works after a Docker or machine restart.
export async function shortcut() {
  const marker = join(state, 'shortcut-created')
  if (existsSync(marker)) return
  if (process.platform === 'darwin') {
    const app = join(homedir(), 'Desktop', 'AgentBox Student.app')
    if (existsSync(app)) return
    const command = 'do shell script "cd " & quoted form of ' + JSON.stringify(root) +
      ' & " && " & quoted form of ' + JSON.stringify(process.execPath) + ' & " agentbox.mjs start"'
    await run('osacompile', ['-o', app, '-e', command], { timeout: 15000 })
  } else if (windows) {
    await run('powershell.exe', ['-NoProfile','-NonInteractive','-Command', String.raw`
      $ErrorActionPreference = 'Stop'
      $link = Join-Path ([Environment]::GetFolderPath('Desktop')) 'AgentBox Claude.lnk'
      if (Test-Path -LiteralPath (Join-Path ([Environment]::GetFolderPath('Desktop')) 'AgentBox Student.lnk')) { exit 0 }
      if (Test-Path -LiteralPath $link) { exit 0 }
      $s = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
      $s.TargetPath = $env:AGENTBOX_ENTRY
      $s.WorkingDirectory = $env:AGENTBOX_ROOT
      $s.WindowStyle = 7
      $s.Save()
    `], { vars: { AGENTBOX_ENTRY: join(root, 'windows', 'start.bat'), AGENTBOX_ROOT: root } })
  } else return
  writeFileSync(marker, '1\n')
}
