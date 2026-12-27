# Design notes

## Revoking has to work

A common way to share a private file is a signed storage URL. Once issued, it keeps working until it expires, so revoking a link would not stop someone who already holds the URL.

Here the file is never given an address of its own. Opening a link creates a view session with a random key, and every request made with that key checks the link again: the file download, each part of a download in progress, and each progress report. A reader with the document already on screen loses it at the next report, within about ten seconds.

The limit is that bytes already sent to a browser cannot be recalled. A reader can keep a copy or take a screenshot. Hiding the download button makes copying less convenient and does not prevent it.

## Opening is a deliberate step

Mail scanners and chat apps fetch links to check or preview them. If loading the page counted as a view, the sender would see readers who do not exist. The page shows what will be recorded and waits for a button press, which sends a `POST`. The tab keeps the visit's key, so a reload carries on the same visit instead of counting a new one.

## Measuring reading time

The browser counts one second a second for the page covering most of the window. It stops while the tab is hidden or after three minutes without input. It reports running totals rather than increments, and the server keeps the larger value, so a lost or repeated report does no harm. The server also refuses to credit a page with more time than the session has been open.

These numbers come from the reader's browser. Someone who wants to fake them can. They are a guide to interest, not proof.

## What is kept about readers

Time opened, time last seen, seconds per page, and "computer" or "phone or tablet". No IP address, user agent string, name or cookie. The sender tells readers apart by making one link per recipient.

## Files live in Postgres

Documents are capped at 15 MB and accounts at 50 MB. At that size, keeping bytes in the database means one service to run, deletion in the same transaction as the records, and no storage bucket that could be left public. Files are written and read in 2 MB parts, which also keeps each upload request under the body limit of serverless hosts.

The cost is that database storage and transfer are the first free limits this would reach. All file access is in `packages/engine/src/storage.ts`, the one module to change for object storage.

## Uploads

Only PDFs that parse, have at most 200 pages, unpack to a bounded size, and contain no scripts, embedded files or launch actions are accepted. The document is locked while it is inspected, so a part cannot be swapped underneath the check. This is a structural filter, not a virus scanner.

Sign-up needs an invite code. A site where anyone can upload a file and get a public link will be used to spread harmful ones.

## Accounts and tokens

Passwords and passcodes are hashed with scrypt. Session tokens and view keys are stored as SHA-256 hashes. Link tokens are stored as they are, so that the sender can copy a link again later; someone who could read the database could already read the files.

Failed attempts are limited per account, per link and per address; successful ones are not counted. The counters are in the database because serverless instances do not share memory. Someone guessing from many addresses can still lock an account or passcode link for fifteen minutes. The per-address limits depend on the host passing the real client address through the web app's rewrite, which should be checked after deploying.

## The boundary between the two apps

The API validates every request and response against schemas, and the OpenAPI spec is generated from those same schemas. The web app's types are generated from the spec. Renaming a field in the API therefore fails the web app's type check instead of failing in someone's browser.

## Before opening sign-up to everyone

- Verify email addresses. Readers see the sender's address, and nothing currently proves it belongs to them.
- Add password reset, which also needs email.
- Scan uploads for malware and add a way to suspend an account.
- Check what `request.ip` is in production before relying on per-address limits.
- Email the sender when a link is opened.
- Move files to object storage.
