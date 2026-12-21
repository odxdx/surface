# Security policy

Thanks for helping keep Surface and the people who use it safe.

## Supported versions

Fixes go to the `main` branch and to the hosted version at surface-checker.vercel.app. Older commits are not patched.

## Reporting a vulnerability

Please report security issues privately, not in a public issue or pull request.

- Use GitHub's private reporting: open the repository's **Security** tab and choose **Report a vulnerability**.
- If that button isn't available, open an issue that only asks for a private way to get in touch, with no details of the problem.

A useful report says which file or endpoint is affected, how to reproduce the problem, and what someone could do with it.

## What to expect

- An acknowledgement of your report, and a fix or an explanation of why no change is needed.
- Credit in the list below once the fix is out, under the name you choose, if you want it.
- Surface is a small open-source project and has no bug bounty or paid rewards.

## Good-faith research

Research on the public source code is welcome. Please don't test against the hosted version in ways that could affect it, and don't access other people's data. To check a fix, run Surface locally with `npm run dev`.

## Security acknowledgements

Thank you to the people who reported issues responsibly:

- **Rein**: reported the IPv6 address classification and DNS rebinding gaps in the `/api/inspect` SSRF guard (December 2026).
