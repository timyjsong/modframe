# Repository guidelines

Treat every commit as suitable for public review, including commits made while the repository is private.

- Review the staged diff before committing and the outgoing commits before pushing. Check both file contents and commit metadata for private information.
- Use synthetic chat titles, identifiers, routes, and host names in tests. Keep credentials, real pin lists, app profiles, screenshots from live sessions, and diagnostic captures outside the repository.
- Keep changes focused. Use names that describe behavior, make control flow easy to follow, and test the contract a caller depends on. Run the relevant tests before pushing.
