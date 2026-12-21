# Contributing to Telegram Clone

Read the [code of conduct](CODE_OF_CONDUCT.md) and check the [open issues](https://github.com/archclx/telegram-clone/issues) before opening a new one.

For a bug, include your operating system, Python version, tracker, steps to reproduce, and the expected and actual results. Use the offline demo for screenshots. Remove phone numbers, API keys, login codes, channel names and message content from logs. Never share a Telegram session file.

## Local development

Use Python 3.12 or later and [uv](https://docs.astral.sh/uv/getting-started/installation/). Run these commands from your checkout.

```sh
uv sync --frozen
uv run python -m unittest discover -s tests
uv run src/telegram_clone/demo.py
```

Open [the demo](http://127.0.0.1:5050) and sign in as Alex. Restart the demo process to reset the fictional account. The demo and real panel share the HTML, CSS and JavaScript. The demo has its own routes and never needs credentials.

For recordings, start a fresh process with `uv run src/telegram_clone/demo.py --record`. It opens directly in the workspace. Keep the viewport fixed for the entire walkthrough.

## Pull requests

- Branch from the latest `main` and keep the change focused. Use short imperative commit messages.
- Add a regression test for a bug fix and run the tests above.
- For interface changes, check keyboard navigation and a phone-sized viewport. Follow the [demo flow](docs/demo-flow.json) and attach screenshots from the demo.
- Explain what changed, why, and how you checked it. Link the relevant issue when there is one.
