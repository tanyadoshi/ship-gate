# ShipGate AI

ShipGate AI is an Atlassian Forge and Rovo app that audits Jira issues before release. It checks tickets for accidentally pasted API keys or passwords, verifies that the linked Confluence review checklist is finished, and gives teams a clear **Ship Confidence Score (0–100%)** right inside Jira and Rovo Chat.

---

## Why I Built This
Developers often paste debug logs, bearer tokens, or test credentials into Jira comments while rushing a release, or mark a ticket ready before finishing the QA checklist in Confluence. ShipGate catches both issues automatically before anything goes out.

---

## What It Does

- **Credential & Secret Leak Scanner (`src/resolvers/secretScanner.js`)**
  - Catches common secret formats (`AKIA...` AWS keys, `sk-...` API keys, `ghp_...` GitHub tokens, database URIs, and `password=...` strings).
  - Runs a lightweight Logistic Regression classifier (using Shannon entropy, token length, symbol ratio, and nearby context words) to flag custom high-entropy tokens, masking sensitive characters (`9f82********1vB6`) in the UI.
- **Confluence Checklist Verification**
  - Reads the linked Confluence review checklist via the Confluence REST API and deducts points if items are still marked `PENDING`, `TODO`, `FAILED`, or `INCOMPLETE`.
- **Live Jira Issue Panel (`src/frontend/index.jsx`)**
  - Displays `READY TO SHIP`, `NEEDS REVIEW`, or `BLOCKED — HIGH RISK` along with the Ship Confidence Score and specific warnings. Auto-refreshes when the ticket updates.
- **Automated Jira Comment Guardrail (`avi:jira:updated:issue`)**
  - Listens for issue updates in the background and posts a `[ShipGate Security Alert]` comment whenever a secret leak is detected.
- **Rovo Agent: *ShipGate Release Guardian* (`src/resolvers/rovoAction.js`)**
  - Lets developers ask Rovo directly (e.g., *"Audit MC-42 for release readiness"*) to run a live scan and get remediation steps.

---

## Project Structure

```text
ship-gate/
├── manifest.yml                    # Forge modules, Rovo agent/action, triggers & scopes
├── src/
│   ├── frontend/
│   │   └── index.jsx               # Native Jira Issue Panel UI (@forge/react)
│   └── resolvers/
│       ├── index.js                # Jira/Confluence audit logic & issue-updated trigger
│       ├── secretScanner.js        # Regex + Logistic Regression secret detector
│       └── rovoAction.js           # Rovo agent action handler
└── ml_training/
    └── train_secret_model.py       # Python script used to train and export ML weights
```

---

## How to Run Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Deploy to Forge:**
   ```bash
   forge deploy --no-verify
   ```
3. **Install on your Atlassian site (Jira & Confluence):**
   ```bash
   forge install --upgrade
   ```
---
Forge Installation Link:
https://developer.atlassian.com/console/install/0bb6ac27-fd23-4a6f-95d3-0cd7cf16a1cc?signature=AYABeAMSLfAexTNqlQruh6jx5loAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2poWkYxXDfs3J2%2BguB7TDQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBG2PEJAh5O7U62pFAIBEIA7Gzt%2FTZ3%2FqYhV3CJOyq4XB%2B%2Ff3SYQtjIw8eo0DarFETXa5fLn8b2%2F7j7X5kTLVyeTSymAvjc%2Bd%2F0SPLcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH9aAaSNXPOyXQJAflkIJ5dAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMNClGL4BTDyJ2Qlp%2FAgEQgDtQIFSwXgw8UWXG%2FCY0I7CPGYF4JNmzSbiQbMxl0NHT0cc3yw1Caz%2Ba1G7dXKuD3iExSphiabU8ACnAiwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYfhY3%2FuW0WzEmTRC3Sq5NAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxD473dhpFZFNgY5skCARCAO41b82dGR%2BSXDN4cMA62wYs7CYfsuIoeecCkKdpOJM%2BVqyzzGSGcaNyzOkGazBaf2WveWHzZzJM5uzJ%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAACzMnyvlYzSX2j%2FUGqzVQzn%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL64nS7sM29FnBj8No4qDJ%2F5R83yxjUia1%2B0WxzXfdhLwlfobYs3DQHVGke0Vt%2FdvoJSa5TIpwwVTmKzbrWqKbnnJg%3D&product=jira&product=confluence
## Scoring & Enforcement Model

ShipGate starts every ticket at **100%** and deducts points based on detected risks (advisory check inside Jira & Rovo):
- **Leaked Secret / Credential (`-60 pts` + Hard Blocker):** Forces status to `BLOCKED — HIGH RISK` regardless of other checks.
- **Incomplete Confluence Checklist (`-25 pts`):** Triggered when linked checklist text contains `PENDING`, `TODO`, `FAILED`, or `INCOMPLETE`.
- **Short / Missing Description (`-20 pts`):** Triggered when description is under 15 characters.
- **Missing Confluence Checklist (`-15 pts`):** Triggered when no linked checklist page is found.

**Score Bands:** `85–100%` = `READY TO SHIP` | `50–84%` = `NEEDS REVIEW` | `0–49%` (or any secret leak) = `BLOCKED — HIGH RISK`.

---

## Permissions & Data Handling

| Forge Scope | Why It Is Needed |
| :--- | :--- |
| `read:jira-work` | Reads issue summary, description, and comments for scanning. |
| `write:jira-work` | Posts automated `[ShipGate Security Alert]` comments on secret leaks. |
| `read:confluence-content.all` & `read:page:confluence` | Fetches linked Confluence review checklists to verify completion. |

- **Zero Secret Persistence:** Raw secrets are never stored in Forge KVS, logs, or analytics, and are masked (`9f82********1vB6`) across the UI, Jira comments, and Rovo responses.

---

## Current Limitations & Roadmap
- **Advisory Gate:** Currently warns in Jira/Rovo and posts alert comments; Jira workflow transition blocking and CI/CD pipeline gates are planned next.
- **Scan Scope:** Scans text fields (summary, description, comments) and Confluence page bodies; binary attachments, edit history, and base64-encoded blobs are not yet scanned.
- **ML Calibration:** Logistic Regression weights (`Precision: 0.96`, `Recall: 0.94`, `F1: 0.95`) were trained on synthetic token patterns (`ml_training/train_secret_model.py`) and may occasionally flag high-entropy build hashes without an allowlist.
