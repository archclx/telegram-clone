<p align="center"><img src="docs/banner.png" alt="Telegram Clone" width="100%"></p>

Telegram Clone lets channel admins copy messages and media between Telegram channels and keep new posts in sync from a local web panel or terminal.

[![MIT](https://img.shields.io/badge/license-MIT-215bef)](LICENSE)
[![CI](https://github.com/archclx/telegram-clone/actions/workflows/ci.yml/badge.svg)](https://github.com/archclx/telegram-clone/actions/workflows/ci.yml)
[![Docker](https://github.com/archclx/telegram-clone/actions/workflows/docker.yml/badge.svg)](https://github.com/archclx/telegram-clone/actions/workflows/docker.yml)

<p align="center"><img src="docs/demo.gif" alt="Choosing two channels, estimating media size, copying history and stopping live sync" width="900"></p>
<p align="center"><a href="docs/demo.mp4">Watch the captioned walkthrough (MP4)</a> · <a href="docs/screenshots/mobile.png">Mobile view</a></p>

If Telegram Clone is useful to you, [star it on GitHub](https://github.com/archclx/telegram-clone) so more people find it.

## Features

- Search channels by title, username or ID.
- Estimate how much media a channel contains before you start.
- Copy the oldest posts first or prioritize large files.
- Follow uploads, downloads, skipped messages and retries as they happen.
- Resume a transfer using the saved record of copied messages.

## Quick start

Install [Git](https://git-scm.com/downloads) and [uv](https://docs.astral.sh/uv/getting-started/installation/), then run these commands.

```sh
git clone https://github.com/archclx/telegram-clone.git
cd telegram-clone
uv sync --frozen
uv run src/telegram_clone/main.py
```

Open [the local panel](http://127.0.0.1:5000). Keep the terminal open while the transfer runs.

**Try it offline** by running `uv run src/telegram_clone/demo.py` and opening [the demo](http://127.0.0.1:5050). Choose **Sign in as Alex** to explore fictional channels. The demo keeps its state in memory and never connects to Telegram.

### Windows installer

Download and review [install.ps1](install.ps1). From the folder where you saved it, run `.\install.ps1` in PowerShell. It checks for Git, Python and uv, downloads missing tools, and launches the panel from `$HOME\telegram-clone`.

## Copy a channel

1. Choose **Connect Telegram**. Enter your API ID and hash from [my.telegram.org](https://my.telegram.org), then your phone number with country code.
2. Select **Save and connect**. Enter the code Telegram sends you and your two-step verification password if prompted.
3. Select a source you have permission to copy and a destination you can post to. **Estimate size** scans the source and shows a [breakdown by media type](docs/screenshots/estimate.png).
4. Check the direction and select **Start clone**. After processing the history, the app watches for new messages until you choose **Stop clone**.

![Transfer progress, file speed and recent activity](docs/screenshots/transfer.png)

The tracker identifies each message by its **source channel and message ID**. Changing only the destination will still skip messages copied earlier. Use a separate tracker, such as a new SQLite database, to copy the same history to a second destination.

## Settings and data

Open **Settings → Storage and notifications** while the transfer is stopped. You can change parallel transfers, choose a tracker and send completion or error notices to Telegram Saved Messages.

| Tracker | Where it stores progress |
| --- | --- |
| JSON (default) | `clone_tracker.json` |
| SQLite | `clone_tracker.db` or the database path you choose |
| Supabase | Your project, using the [table definitions](src/telegram_clone/tracker_supabase.py), URL and key |

The default data directory is `src/telegram_clone/`. Keep `settings.json`, Telegram session files, tracker data and `downloads/` private. Settings include credentials in plain text. The panel has no separate access password. Keep it on localhost. No `.env` file is required.

## Terminal and Docker

After configuring Telegram in the panel, stop the web server before using the same session in the terminal. The CLI also lets you skip history and listen only for new messages.

```sh
uv run src/telegram_clone/main.py --cli
```

To run the panel in Docker, build the image and publish its port on localhost. The named volume keeps your settings and session between runs.

```sh
docker build -t telegram-clone .
docker run --rm -it -p 127.0.0.1:5000:5000 -v telegram-clone-data:/app/src/telegram_clone telegram-clone
```

For the CLI, reuse that volume after stopping the web container.

```sh
docker run --rm -it -v telegram-clone-data:/app/src/telegram_clone telegram-clone uv run src/telegram_clone/main.py --cli
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the test commands and how to report a problem without sharing account details.

## License

[MIT](LICENSE). The bundled Geist fonts use the [SIL Open Font License](assets/fonts/OFL.txt).
