# Repo Release Spotter _(repo-release-spotter)_

![Repo Release Spotter: new releases of your GitHub repos in one place](docs/banner.png)

Self-hosted web app that shows new releases of the GitHub repos on your list.

![Start page with one tile per repo, new releases first](docs/screenshots/tiles.png)

## 📚 Table of Contents

- [What it does](#-what-it-does)
- [Requirements](#-requirements)
- [Install](#-install)
- [Usage](#-usage)
- [Configuration](#️-configuration)
- [Troubleshooting](#️-troubleshooting)
- [Your data](#-your-data)
- [More documentation](#-more-documentation)
- [Contributing](#-contributing)
- [License](#-license)

## 🎯 What it does

- Watches the GitHub repos you choose, from every 30 minutes to once a day, and marks those with a new release until you have seen it
- Shows the release notes right in the app, as tiles or as a list
- Tells stable releases, pre-releases and nightlies apart; you choose which ones count, for all repos or for a single one
- Sorts repos into groups, with filters, sorting and search
- Sends one message per check through [ntfy](https://ntfy.sh), if you want
- Protects everything with a login, and gives other programs access with [API keys](docs/api.md)
- Speaks English and German, light and dark
- Has its own layout for phones; add it to the home screen to open it like an app

![List with one row per repo](docs/screenshots/list.png)

## 🧰 Requirements

- Docker with Docker Compose, on amd64 or arm64
- An address with HTTPS, usually from a reverse proxy such as Nginx Proxy Manager, Caddy or Traefik. Without HTTPS, browsers do not keep the login. Only `http://localhost` works without, for trying the app out, but not in Safari.

## 📥 Install

1. Save [docker-compose.example.yml](docker-compose.example.yml) as `docker-compose.yml` in a folder of its own.
2. Create a file `.env` next to it with your password, at least 15 characters:

   ```sh
   SPOTTER_PASSWORD=choose-a-long-password
   ```

3. Start the app:

   ```sh
   docker compose up -d
   ```

4. Point your reverse proxy to port 3000 and open the app at its HTTPS address.

To update, set the new version in `docker-compose.yml` and run `docker compose up -d` again. The app shows when there is a newer version, at the top left or, on a phone, in the settings.

If you use a folder instead of the volume for `/data`, it must belong to the user with the ID 1000: `sudo chown 1000:1000 <folder>`.

## ✨ Usage

1. Log in and select "Add repos".
2. Paste GitHub links, one per line, or choose a JSON file. The preview shows what is new, and you can set groups right there.
3. The app checks the repos at once. From then on, each new release marks its repo as "New" and moves it to the top.
4. Read the release notes with "Show more" and select "Seen" when you are done.

The gear of a repo sets its groups and which kinds of releases it shows, and removes it from the list.

### A list as JSON file

Each entry is a link, or an object with groups and kinds (`stable`, `prerelease`, `nightly`). Repos already on the list stay as they are. "Export list" in the settings writes the same format.

```json
[
  "https://github.com/go-gitea/gitea",
  {
    "url": "https://github.com/home-assistant/core",
    "groups": ["Smart Home"],
    "kinds": ["stable", "prerelease"]
  }
]
```

### Notifications with ntfy

Turn them on in the settings and enter the address with your topic, e.g. `https://ntfy.example.com/releases`. "Send test message" shows whether it works. If ntfy needs a token, set it as `NTFY_TOKEN`.

## ⚙️ Configuration

These environment variables are read at the start; everything else is set in the app.

| Variable | Meaning |
|---|---|
| `SPOTTER_USER` | username, needed for the first start |
| `SPOTTER_PASSWORD` | password with at least 15 characters, needed for the first start |
| `GITHUB_TOKEN` | optional token for GitHub, see below |
| `NTFY_TOKEN` | optional access token for ntfy |
| `SPOTTER_PORT` | port inside the container, 3000 if not set |

You can change the password in the app. It then stays valid until `SPOTTER_PASSWORD` is set to a new value.

**GitHub token:** Without one, GitHub allows 60 requests an hour, one per repo and check. With more repos or shorter intervals, create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) with access to public repositories only and no further permissions. That allows 5000 requests an hour.

## 🛠️ Troubleshooting

- **The login page says that logging in needs HTTPS:** You opened the app over `http://`. Use the HTTPS address of your reverse proxy.
- **"The browser sent this from another address":** The reverse proxy must pass on the original host name. In Nginx: `proxy_set_header Host $host;`.
- **Password forgotten:** Set a new one as `SPOTTER_PASSWORD` and restart the container.
- **Too many wrong attempts:** After 5 wrong passwords in a row, logging in is locked for 15 minutes. Browsers already logged in keep working.
- **"Check paused":** GitHub's limit is reached. The app goes on by itself at the time shown; a GitHub token raises the limit.
- **The container does not start:** `docker compose logs` names the reason, e.g. a password that is too short.

## 💾 Your data

Everything is in one SQLite database in `/data`: your list, the last 30 releases per repo, settings, and only hashes of password, logins and API keys. For a backup, stop the container and copy all files of the folder. Language, appearance, filters and sorting are kept in each browser.

The app connects to `api.github.com` for the releases, to `github.com` once a day to look for its own new version, and to your ntfy server if you turn that on. The tokens never reach the browser.

## 📖 More documentation

- [API and tile for Homepage](docs/api.md)

## 🤝 Contributing

Ideas and bug reports are welcome as an [issue](https://github.com/Mariator-pro/repo-release-spotter/issues).

For development you need Node.js 24.7 or newer. `npm install`, then `npm run dev` starts the app with a login `admin` and `development-only`. `npm test`, `npm run typecheck` and `npm run lint` check your changes.

## 📄 License

[MIT](LICENSE) © Mariator-pro. The app contains open source packages under their own licenses, listed in its settings.
