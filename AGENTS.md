# Repository guidelines

Treat every commit as suitable for public review, including commits made while the repository is private.

- Review the staged diff before committing and the outgoing commits before pushing. Check both file contents and commit metadata for private information.
- Use synthetic chat titles, identifiers, routes, and host names in tests. Keep credentials, real pin lists, app profiles, screenshots from live sessions, and diagnostic captures outside the repository.
- Keep changes focused. Use names that describe behavior, make control flow easy to follow, and test the contract a caller depends on. Run the relevant tests before pushing.
- At each milestone, revisit which part belongs to the host, Mod Manager and the individual mod. Verify the required host capability on the intended launch path before extending a development-only implementation.
- When reporting a desktop change, say which profile received it and whether that user needs to restart ChatGPT to see it. Keep the everyday app open for the user.
- Say "leave the Mod Manager page" for navigating elsewhere, "quit ChatGPT" for exiting the desktop app, and "stop the plugin backend" for terminating its process. Avoid "close the manager."
