# Security Policy

## Supported Versions

Security fixes are applied to the latest minor release series of **CD Git**:

| Version | Supported |
| ------- | --------- |
| `1.2.x` | Yes |
| `1.1.x` | Security fixes only until `1.2.0` is released |
| `< 1.1.0` | No |

## Reporting a Vulnerability

If you discover a security vulnerability in **CD Git**, please report it responsibly instead of opening a public issue:

1. **Preferred channel:** Submit a private report via [GitHub Security Advisories](https://github.com/formatocd/cd-git/security/advisories/new).
2. **What to include:**
   - A clear description of the vulnerability and its potential impact.
   - Steps to reproduce or a minimal proof-of-concept.
   - Affected version(s) and operating system (Windows, macOS, or Linux).
3. **Response expectations:**
   - CD Git is an open-source project maintained on a **best-effort basis** with no guaranteed SLA.
   - Valid reports will be reviewed and addressed as soon as reasonably possible, with coordinated disclosure once a fix is available.

## Security & Privacy Practices

CD Git is designed as a **local-first** desktop Git client with minimal attack surface:

- **No telemetry or analytics:** CD Git does not collect usage analytics, crash reports, or repository data.
- **Single optional outbound request:** On startup, CD Git checks `https://api.github.com/repos/formatocd/cd-git/releases/latest` to notify you of new versions. This can be disabled permanently in **App Settings → Updates & Privacy → Check for updates on startup** (recommended for air-gapped or restricted corporate networks). All other network traffic is initiated explicitly by your Git remote operations (`fetch`, `pull`, `push`, `clone`, `ls-remote`).
- **Strict WebView CSP:** The Tauri WebView enforces a restrictive Content Security Policy (`default-src 'self'`).
- **Safe Git & external tool execution:**
  - Git arguments (branch names, tags, remotes, hashes, URLs) are validated to reject leading `-` flags and NUL bytes, and `--` separators are used where applicable to prevent argument injection.
  - Repository file operations validate paths against repository containment to prevent path traversal.
  - Opening remote URLs, file managers, external system terminals, and external merge tools avoids shell interpolation (`cmd.exe` / `sh -c`).
  - The **Terminal** action launches your operating system's external terminal emulator rather than an embedded shell.
- **Release integrity:** Release builds generate a `SHA256SUMS.txt` file containing SHA-256 checksums for all published installers and packages so downloads can be verified before installation.
