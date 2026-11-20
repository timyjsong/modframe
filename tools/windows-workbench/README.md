# Windows Workbench

Workbench runs repeatable tests in a dedicated standard Windows account while another user works at the console. Its first desktop test uses the native ChatGPT sidebar plugin. Each request selects a built-in test and produces a separate result.

## Routine checks after a reboot

From your usual Windows login, run `npm run test:workbench` to build the sidebar plugin and verify the native backend serves it. Run `npm run test:native:signed-in` to test mod toggles in the saved development profile headlessly. These checks run on demand. Only the second needs a ChatGPT sign-in in that profile. See the [project verification instructions](../../README.md#verification) for first-time setup.

## Set up the dedicated desktop for Start-entry checks

The publishing user builds the sample with `npm ci` and `npm run build` in `experiments/native-rail`, then runs `tools/windows-workbench/stage.ps1`. This publishes the fixed host, worker, and initial browser resource under `%ProgramData%\WindowsWorkbench`. The inbox and builds are writable by the publisher and readable by the test user.

Create a standard local Windows user named **Workbench**. Sign into Windows as that user and run **C:\ProgramData\WindowsWorkbench\WindowsWorkbench.exe** once. When a rail job is queued, the worker registers the existing ChatGPT package for this user if needed, installs the sample plugin, and opens the app through its registered Windows entry if it is closed. Sign in with the usual ChatGPT account. Switch users and leave Workbench signed in. The checks read the rail and leave native pin preferences alone.

The runner adds a shortcut to Workbench's own Startup folder and permits one worker per session. Closing its console stops it. After signing out or rebooting, sign into the Workbench Windows account again to resume. ChatGPT may independently request authentication again. An inactive desktop or an unavailable accessibility tree can make a visual observation inconclusive.

## Submit tests from the publishing account

Run these from the repository root, using Node.js and the dependencies installed above.

```powershell
node tools/windows-workbench/submit.mjs status
npm --prefix experiments/native-rail run build
node tools/windows-workbench/submit.mjs rail
node tools/windows-workbench/submit.mjs cold-rail
```

- **status** reports the worker environment.
- **rail** publishes the new browser-side plugin build. The worker checks its SHA-256, serves it through the installed local plugin, reads the page back through a fresh vendor backend, and compares the served script with the submitted build. Separately, it looks for a visible **Desktop Mods** button in the native app. A visible button on a warm launch does not prove the open page refreshed.
- **cold-rail** adds a graceful close request for ChatGPT in the Workbench session before activating the registered Start entry. A refusal to exit or a missing rail produces an incomplete result. The worker never force-quits ChatGPT.

Each submission prints the job ID, build hash when applicable, and result path. Results and a timestamped heartbeat are in `%ProgramData%\WindowsWorkbenchResults`. A missing result is pending. A stale heartbeat means the worker may be offline. Pending jobs survive a worker restart. Completed job IDs are skipped. Submitting again creates a new run.

This version accepts browser builds for the native sidebar sample. The installed server and manifests are checked against the staged host. The job format takes no shell commands, executable paths or credentials. Other Windows checks can be added as named jobs. A test which actually updates the Windows app package still needs a separate Windows installation.
